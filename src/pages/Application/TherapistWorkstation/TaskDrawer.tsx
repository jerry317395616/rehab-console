import {
  FieldTimeOutlined,
  FormOutlined,
  MedicineBoxOutlined,
  ReloadOutlined,
  SolutionOutlined,
} from '@ant-design/icons';
import {
  ProDescriptions,
  ProForm,
  ProFormCheckbox,
  ProFormDateTimePicker,
  ProFormDigit,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Col,
  Drawer,
  Form,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { chargeProgressText } from '../ChargeCatalog/executionChargeService';
import { errorMessage } from '../ChargeCatalog/feedback';
import {
  ClinicalFormGroup,
  ClinicalSection,
  ClinicalTitle,
} from '../PatientIntake/ClinicalSection';
import styles from '../PatientIntake/clinical.module.css';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import { call, command, load, type TaskDetail } from './service';
import { useInterruptionReceivers } from './useInterruptionReceivers';

const titles = {
  arrival: '登记到诊',
  claim: '确认接单',
  identity: '核对患者身份',
  risk: '核对治疗风险',
  start: '开始治疗',
  observe: '记录过程观察',
  finish: '结束治疗',
  interrupt: '登记中断并交接',
  unfinished: '登记未完成',
  finalize: '提交治疗记录并完成任务',
} as const;
type Mode = keyof typeof titles;
const receipts: Record<Mode, string> = {
  arrival: '已登记到诊',
  claim: '已接单',
  identity: '患者身份核对通过',
  risk: '已保存风险核对结果',
  start: '已开始治疗',
  observe: '已保存过程观察',
  finish: '已结束治疗，请核对后提交治疗记录。',
  interrupt: '已登记治疗中断及交接事项',
  unfinished: '已登记未完成原因',
  finalize: '治疗记录已提交，任务已完成。',
};
const required = [{ required: true }];
const acknowledged = [
  {
    validator: (_: unknown, value: unknown) =>
      value === true
        ? Promise.resolve()
        : Promise.reject(new Error('请核对后勾选确认')),
  },
];
const arrived = new Set(['Arrived', 'Waiting', 'Called', 'Present']);

export default function TaskDrawer({
  name,
  onClose,
  onChanged,
}: {
  name: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [version, setVersion] = useState(0);
  const [episode, setEpisode] = useState('');
  const [content, setContent] = useState<TaskDetail>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [mode, setMode] = useState<Mode>();
  const [notice, setNotice] = useState<{
    type: 'success' | 'warning';
    title: string;
  }>();
  const lastRequest = useRef<{ key: string; id: string }>(undefined);
  const writing = useRef(false);
  const dirty = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const { modal } = App.useApp();
  useEffect(() => {
    if (error || notice) {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [error, notice]);
  useEffect(() => {
    let active = true;
    setContent(undefined);
    setError(undefined);
    load<TaskDetail>('detail', { name, episode })
      .then((value) => {
        if (!active) return;
        if (value?.task?.name !== name) {
          setError('返回的任务与所选任务不一致，请刷新任务。');
          return;
        }
        setContent(value);
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [episode, name, version]);

  const reload = () => {
    setVersion((value) => value + 1);
    onChanged();
  };

  const leave = (next: () => void) => {
    if (writing.current) return;
    if (!mode || !dirty.current) {
      next();
      return;
    }
    modal.confirm({
      title: '放弃尚未保存的治疗信息？',
      content: '离开后，本次填写的内容将丢失。',
      okText: '放弃填写',
      cancelText: '继续填写',
      onOk: () => {
        dirty.current = false;
        next();
      },
    });
  };

  const run = content?.run.execution;
  const task = content?.task;
  const onsite = content?.onsite;
  const effectiveEpisode = episode || content?.episode;
  const clinicalReady = Boolean(
    content?.own && onsite?.can_verify && onsite.clinical_ready,
  );
  const atClinic = Boolean(
    content &&
      (arrived.has(content.arrival.status) ||
        content.identity.care_setting === 'Bedside'),
  );
  const startBlocker = content?.start_window?.reason;

  useEffect(() => {
    const refreshAfter = content?.start_window?.refresh_after_ms;
    if (!refreshAfter || mode || busy) return;
    const timer = window.setTimeout(
      () => setVersion((value) => value + 1),
      Math.min(refreshAfter + 100, 2_147_000_000),
    );
    return () => window.clearTimeout(timer);
  }, [content, mode, busy]);

  async function perform(operation: string, payload: Record<string, unknown>) {
    const key = JSON.stringify([operation, payload]);
    if (lastRequest.current?.key !== key)
      lastRequest.current = { key, id: crypto.randomUUID() };
    const result = await command(operation, lastRequest.current.id, payload);
    lastRequest.current = undefined;
    return result;
  }

  async function submit(values: Record<string, unknown>) {
    if (!content || !task || !mode || writing.current) return false;
    writing.current = true;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    const base = { name: task.name, expected_modified: task.modified };
    const procedure = {
      ...base,
      episode: effectiveEpisode,
      patient: task.patient,
      encounter_key: content.visit.key,
    };
    let identityMismatch = false;
    try {
      switch (mode) {
        case 'arrival':
          await perform('checkin_arrive', {
            ...base,
            ...values,
            actual_at: values.actual_at,
          });
          break;
        case 'claim':
          await perform('execution_claim', {
            ...procedure,
            note: values.note || '',
          });
          break;
        case 'identity': {
          const result = await perform('execution_identity', {
            ...procedure,
            ...values,
            method: 'Manual',
            face_confirmed: values.face_confirmed ? 1 : 0,
            encounter: content.visit.key,
            episode_id: effectiveEpisode,
            task_id: task.name,
          });
          identityMismatch = result.matched !== true;
          break;
        }
        case 'risk':
          await perform('execution_risk', {
            ...procedure,
            identity_check: onsite?.identity?.name,
            keys: values.keys || [],
            onsite_clear: values.onsite_clear ? 1 : 0,
          });
          break;
        case 'start':
          await perform('execution_start', {
            ...procedure,
            ...values,
            location_confirmed: values.location_confirmed ? 1 : 0,
            identity_check: onsite?.identity?.name,
            risk_check: onsite?.risk_check?.name,
          });
          break;
        case 'observe':
          await perform('execution_observe', {
            ...base,
            expected_modified: run?.modified,
            content: values.content,
          });
          break;
        case 'finish':
          await perform('execution_finish', {
            ...base,
            ...values,
            expected_modified: run?.modified,
            amount: String(values.amount),
            time_mode: 'Now',
            draft_revision: content.run.draft?.name || '',
          });
          break;
        case 'interrupt':
          await perform('interrupt_submit', {
            ...base,
            receiver: values.receiver,
            reason: values.reason,
            handling: values.handling,
            result: values.result,
            reaction: values.reaction,
            unit: values.unit,
            expected_modified: run?.modified,
            amount: String(values.amount),
            time_mode: 'Now',
          });
          break;
        case 'unfinished':
          await perform('treatment_not_completed', {
            ...base,
            reason: values.reason,
          });
          break;
        case 'finalize':
          await call('execution_document_api', 'register_native', {
            ...base,
            therapy_plan: values.therapy_plan,
            expected_execution_modified: run?.modified,
            confirmed: values.confirmed,
          });
          break;
      }
      dirty.current = false;
      setNotice(
        identityMismatch
          ? {
              type: 'warning',
              title: '现场身份核对未通过，请重新核实患者身份和本次安排。',
            }
          : { type: 'success', title: receipts[mode] },
      );
      setMode(undefined);
      reload();
      return true;
    } catch (reason) {
      setError(errorMessage(reason));
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const button = (key: Mode, primary = false) => (
    <Button
      type={primary ? 'primary' : 'default'}
      disabled={busy}
      onClick={() => {
        dirty.current = false;
        setMode(key);
        setError(undefined);
        setNotice(undefined);
      }}
    >
      {titles[key]}
    </Button>
  );

  return (
    <Drawer
      title={
        <ClinicalTitle icon={<MedicineBoxOutlined />}>治疗任务</ClinicalTitle>
      }
      open
      size="min(920px, 100vw)"
      onClose={() => leave(onClose)}
    >
      <div className={styles.workspace}>
        {(notice || error) && (
          <div ref={feedback} tabIndex={-1} className={styles.reviewPanel}>
            {notice && <Alert showIcon {...notice} />}
            {error && (
              <Alert
                type="error"
                showIcon
                title={
                  !content && notice
                    ? '最新任务详情加载失败，请刷新任务。'
                    : error
                }
                description={!content && notice ? error : undefined}
                action={
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() =>
                      leave(() => {
                        setMode(undefined);
                        reload();
                      })
                    }
                  >
                    刷新任务
                  </Button>
                }
              />
            )}
          </div>
        )}
        {!content && !error && <Spin />}
        {content && task && (
          <>
            <ClinicalSection
              icon={<SolutionOutlined />}
              title={content.identity.patient_name}
              extra={<Tag>{content.arrival.label}</Tag>}
            >
              <ProDescriptions
                column={{ xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 }}
                size="small"
                dataSource={task}
                columns={[
                  {
                    title: '本次就诊',
                    render: () => content.visit.name || '—',
                  },
                  { title: '治疗项目', dataIndex: 'therapy_type' },
                  { title: '康复医嘱', dataIndex: 'rehab_order' },
                  {
                    title: '责任治疗师',
                    render: () => content.responsible_name,
                  },
                  {
                    title: '预约时段',
                    render: () => `${task.starts_at} 至 ${task.ends_at}`,
                  },
                  { title: '治疗场地', dataIndex: 'room_label' },
                  { title: '治疗设备', dataIndex: 'equipment_label' },
                  {
                    title: '到诊状态',
                    render: () =>
                      [content.arrival.label, content.arrival.actual_at]
                        .filter(Boolean)
                        .join(' · '),
                  },
                  { title: '医院时区', render: () => content.timezone },
                  ...(content.billing
                    ? [
                        {
                          title: '收费进度',
                          render: () =>
                            content.billing &&
                            chargeProgressText(content.billing),
                        },
                      ]
                    : []),
                ]}
              />
            </ClinicalSection>
            {task.clinical_notes_snapshot && (
              <Alert
                type="info"
                showIcon
                title="医嘱注意事项"
                description={task.clinical_notes_snapshot}
              />
            )}
            {task.execution.order_ready === false && !run && (
              <Alert
                type="warning"
                showIcon
                title={task.execution.label}
                description={task.execution.reason}
              />
            )}
            {content.arrival.reason && (
              <Alert type="warning" showIcon title={content.arrival.reason} />
            )}
            {content.arrival_blocker && (
              <Alert
                type="warning"
                showIcon
                title="暂不可登记到诊"
                description={content.arrival_blocker}
              />
            )}
            {content.own &&
              task.status === 'Scheduled' &&
              !content.qualification.passed &&
              content.qualification.reason && (
                <Alert
                  type="warning"
                  showIcon
                  title={content.qualification.reason}
                />
              )}
            {task.status === 'Accepted' && !run && content.own && (
              <>
                {content.episodes.length > 0 ? (
                  <Space wrap>
                    <Typography.Text>康复疗程</Typography.Text>
                    <Select
                      aria-label="康复疗程"
                      disabled={!!mode || busy}
                      value={effectiveEpisode}
                      onChange={(value) => {
                        setMode(undefined);
                        setNotice(undefined);
                        setEpisode(value);
                      }}
                      options={content.episodes.map((item) => ({
                        value: item.name,
                        label: item.title,
                      }))}
                    />
                  </Space>
                ) : (
                  <Alert
                    type="warning"
                    showIcon
                    title="本医嘱尚无可用的康复疗程关联"
                  />
                )}
                {onsite?.reason && (
                  <Alert type="info" showIcon title={onsite.reason} />
                )}
                {startBlocker && (
                  <Alert type="info" showIcon title={startBlocker} />
                )}
                <Space wrap>
                  {onsite?.identity && <Tag color="success">身份已核对</Tag>}
                  {onsite?.risk_check && <Tag color="success">风险已核对</Tag>}
                </Space>
              </>
            )}
            {run && (
              <ClinicalSection
                title="本次治疗执行"
                icon={<FieldTimeOutlined />}
              >
                <ProDescriptions
                  column={{ xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 }}
                  size="small"
                  dataSource={run}
                  columns={[
                    { title: '实际开始', dataIndex: 'actual_start' },
                    { title: '实际结束', dataIndex: 'actual_end' },
                    { title: '实际地点', dataIndex: 'actual_location' },
                    {
                      title: '执行量',
                      render: () =>
                        run.amount === undefined
                          ? '—'
                          : `${run.amount ?? '—'} ${run.unit || ''}`,
                    },
                    { title: '执行结局', dataIndex: 'result' },
                    { title: '患者反应', dataIndex: 'reaction' },
                  ]}
                />
              </ClinicalSection>
            )}
            {run?.clinical_notice && (
              <Alert type="warning" showIcon title={run.clinical_notice} />
            )}
            {content.run.observations?.length > 0 && (
              <Space orientation="vertical">
                <Typography.Text strong>过程观察</Typography.Text>
                {content.run.observations.map((item) => (
                  <Typography.Text key={item.name}>
                    {item.observed_at} · {item.actor_name} · {item.content}
                  </Typography.Text>
                ))}
              </Space>
            )}
            {!mode && (
              <Space wrap>
                {content.can_arrive && button('arrival', true)}
                {atClinic &&
                  content.capabilities.can_accept &&
                  button('claim', true)}
                {atClinic &&
                  clinicalReady &&
                  !onsite?.identity &&
                  button('identity', true)}
                {atClinic &&
                  clinicalReady &&
                  onsite?.identity &&
                  onsite.risk &&
                  !onsite.risk_check &&
                  button('risk', true)}
                {atClinic &&
                  clinicalReady &&
                  onsite?.identity &&
                  onsite.risk_check &&
                  !startBlocker &&
                  button('start', true)}
                {content.run.can_record && (
                  <>
                    {button('observe')}
                    {button('finish', true)}
                    {button('interrupt')}
                  </>
                )}
                {content.capabilities.can_not_complete &&
                  !run &&
                  button('unfinished')}
                {content.own &&
                  content.can_finalize &&
                  content.plans.length > 0 &&
                  button('finalize', true)}
              </Space>
            )}
            {content.own && content.can_finalize && !content.plans.length && (
              <Alert
                type="warning"
                showIcon
                title="缺少本医嘱可用的原生治疗计划或读取权限"
              />
            )}
            {mode && (
              <ModeForm
                key={JSON.stringify([
                  task.name,
                  run?.name,
                  run?.modified,
                  mode,
                ])}
                mode={mode}
                content={content}
                busy={busy}
                submit={submit}
                onEdited={() => {
                  dirty.current = true;
                }}
                close={() =>
                  leave(() => {
                    setMode(undefined);
                    setError(undefined);
                  })
                }
              />
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}

function ModeForm({
  mode,
  content,
  busy,
  submit,
  onEdited,
  close,
}: {
  mode: Mode;
  content: TaskDetail;
  busy: boolean;
  submit: (value: Record<string, unknown>) => Promise<boolean>;
  onEdited: () => void;
  close: () => void;
}) {
  const entry = useRef<HTMLDivElement>(null);
  const [form] = Form.useForm<Record<string, unknown>>();
  const interrupt = mode === 'interrupt';
  const { result, loading, reload } = useInterruptionReceivers(
    content,
    interrupt,
  );
  const blocked = interrupt && !result?.receivers.length;
  function refreshReceivers() {
    if (busy || loading) return;
    form.resetFields(['receiver', 'interrupt_confirmed']);
    reload();
  }
  useEffect(() => {
    entry.current?.focus({ preventScroll: true });
    entry.current?.scrollIntoView({ block: 'start' });
  }, []);
  const risks = content.onsite?.risk;
  const units = content.run.units.map((unit) => ({ value: unit, label: unit }));
  const plans = content.plans.map((row) => ({
    value: row.name,
    label: row.name,
  }));
  return (
    <ClinicalSection title={titles[mode]} icon={<FormOutlined />}>
      <div ref={entry} tabIndex={-1}>
        <PatientIdentity
          name={content.identity.patient_name}
          visit={content.visit.name}
          spaced
        >
          <span>{content.task.therapy_type}</span>
          <small>任务 {content.task.name}</small>
          {content.task.rehab_order && (
            <small>康复医嘱 {content.task.rehab_order}</small>
          )}
        </PatientIdentity>
      </div>
      <ProForm<Record<string, unknown>>
        form={form}
        name={`therapy-action-${mode}`}
        scrollToFirstError={{ focus: true, block: 'center' }}
        grid
        rowProps={{ gutter: 16 }}
        disabled={busy}
        initialValues={{
          method: '证件与本人核对',
          actual_at: dayjs(content.now),
          ...(mode === 'finish' ? content.run.draft?.content : undefined),
          therapy_plan: plans.length === 1 ? plans[0].value : undefined,
        }}
        onFinish={(values) => {
          if (
            interrupt &&
            (blocked ||
              values.interrupt_confirmed !== true ||
              !result?.receivers.some(({ value }) => value === values.receiver))
          ) {
            form.setFields([
              {
                name: 'receiver',
                errors: ['请重新选择本任务的负责医护并确认交接。'],
              },
            ]);
            return Promise.resolve(false);
          }
          return submit(values);
        }}
        onValuesChange={(fields) => {
          if (interrupt && Object.hasOwn(fields, 'receiver'))
            form.setFieldValue('interrupt_confirmed', false);
          onEdited();
        }}
        submitter={{
          searchConfig: {
            submitText:
              mode === 'finalize'
                ? '确认提交治疗记录'
                : mode === 'start'
                  ? '确认开始治疗'
                  : interrupt
                    ? '确认中断并交接'
                    : '确认保存',
          },
          submitButtonProps: { loading: busy, disabled: busy || blocked },
          resetButtonProps: false,
          render: (_, buttons) => (
            <Space wrap>
              <Button onClick={close} disabled={busy}>
                返回
              </Button>
              {buttons}
            </Space>
          ),
        }}
      >
        {(mode === 'arrival' || mode === 'identity') && (
          <ClinicalFormGroup title="现场身份核对">
            <ProFormText
              colProps={{ xs: 24, md: 12 }}
              name="patient_id"
              label="现场核对的患者编号"
              rules={required}
            />
            <ProFormText
              colProps={{ xs: 24, md: 12 }}
              name="patient_name"
              label="现场核对的患者姓名"
              rules={required}
            />
          </ClinicalFormGroup>
        )}
        {mode === 'arrival' && (
          <>
            <ProFormDateTimePicker
              colProps={{ xs: 24, md: 12 }}
              name="actual_at"
              label="实际到达时间"
              rules={required}
              fieldProps={{ format: 'YYYY-MM-DD HH:mm:ss' }}
              transform={(value) => ({
                actual_at: dayjs(value).format('YYYY-MM-DD HH:mm:ss'),
              })}
            />
            <ProFormSelect
              colProps={{ xs: 24, md: 12 }}
              name="method"
              label="核对方式"
              rules={required}
              options={['证件与本人核对', '腕带与本人核对', '离线补登记']}
            />
            <ProFormTextArea
              name="reason"
              label="到诊登记说明"
              rules={required}
            />
            <ProFormCheckbox name="identity_confirmed" rules={acknowledged}>
              已当面核对患者身份和本次预约
            </ProFormCheckbox>
          </>
        )}
        {mode === 'claim' && (
          <ProFormTextArea name="note" label="接单交接说明" />
        )}
        {mode === 'identity' && (
          <>
            <ProFormTextArea
              name="note"
              label="现场核验依据"
              rules={required}
            />
            <ProFormCheckbox name="face_confirmed" rules={acknowledged}>
              已当面确认患者身份及本次治疗
            </ProFormCheckbox>
          </>
        )}
        {mode === 'risk' && risks && (
          <>
            {(risks.precautions || risks.allergies) && (
              <Alert
                type="info"
                showIcon
                title="注意事项和过敏信息"
                description={[risks.precautions, risks.allergies]
                  .filter(Boolean)
                  .join('；')}
              />
            )}
            <ProFormCheckbox.Group
              name="keys"
              label="逐项核对"
              rules={[
                { type: 'array', min: risks.checks.length, required: true },
              ]}
              options={risks.checks.map((item) => ({
                value: item.key,
                label: [item.label, item.finding].filter(Boolean).join(' · '),
              }))}
            />
            <ProFormCheckbox name="onsite_clear" rules={acknowledged}>
              已核对现场风险，符合本次治疗条件
            </ProFormCheckbox>
          </>
        )}
        {mode === 'start' && (
          <>
            <ProFormText
              name="actual_location"
              label="实际执行地点"
              rules={required}
            />
            <ProFormCheckbox name="location_confirmed" rules={acknowledged}>
              已确认实际执行地点和治疗准备情况
            </ProFormCheckbox>
          </>
        )}
        {mode === 'observe' && (
          <ProFormTextArea name="content" label="过程观察" rules={required} />
        )}
        {interrupt && (
          <ClinicalFormGroup title="中断交接">
            <Col span={24}>
              <Alert
                style={{ marginBottom: 14, padding: '10px 12px' }}
                type={result?.type || 'info'}
                showIcon
                title={result?.title || '正在核对执行记录和负责医护…'}
                description={
                  <div>
                    {result?.description}
                    <div style={{ marginTop: 6 }}>
                      <Button
                        size="small"
                        icon={<ReloadOutlined />}
                        aria-label="重新加载接收人"
                        loading={loading}
                        disabled={busy}
                        onClick={refreshReceivers}
                      >
                        重新加载
                      </Button>
                    </div>
                  </div>
                }
              />
            </Col>
            <ProFormSelect
              name="receiver"
              label="负责医护接收人"
              disabled={blocked || busy}
              rules={required}
              placeholder={
                blocked ? '请先核对上方提示' : '请选择本次交接的负责医护'
              }
              options={result?.receivers || []}
              fieldProps={{
                loading,
                showSearch: { optionFilterProp: 'label' },
              }}
            />
            <ProFormTextArea
              name="reason"
              label="中断原因"
              rules={required}
              colProps={{ xs: 24, md: 12 }}
            />
            <ProFormTextArea
              name="handling"
              label="现场处理及待交接事项"
              rules={required}
              colProps={{ xs: 24, md: 12 }}
            />
          </ClinicalFormGroup>
        )}
        {(mode === 'finish' || interrupt) && (
          <ClinicalFormGroup title="治疗执行记录">
            <ProFormDigit
              colProps={{ xs: 24, md: 12 }}
              name="amount"
              label="实际执行量"
              min={0}
              rules={required}
            />
            <ProFormSelect
              colProps={{ xs: 24, md: 12 }}
              name="unit"
              label="执行量单位"
              options={units}
              rules={required}
            />
            <ProFormTextArea
              name="result"
              label="实际治疗结果"
              rules={required}
            />
            <ProFormTextArea
              name="reaction"
              label="患者反应"
              rules={required}
            />
          </ClinicalFormGroup>
        )}
        {interrupt && (
          <ProFormCheckbox
            name="interrupt_confirmed"
            rules={acknowledged}
            disabled={busy || blocked}
          >
            已核对本次执行记录和负责医护接收人，确认中断并交接
          </ProFormCheckbox>
        )}
        {mode === 'unfinished' && (
          <ProFormTextArea name="reason" label="未完成原因" rules={required} />
        )}
        {mode === 'finalize' && (
          <>
            <ProFormSelect
              name="therapy_plan"
              label="本次医嘱对应的治疗计划"
              options={plans}
              rules={required}
            />
            <ProFormCheckbox name="confirmed" rules={acknowledged}>
              本人已核对并确认本次实际治疗记录
            </ProFormCheckbox>
          </>
        )}
      </ProForm>
    </ClinicalSection>
  );
}
