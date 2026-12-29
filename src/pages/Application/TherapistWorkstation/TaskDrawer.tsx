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
  Flex,
  Form,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import {
  ClinicalFormGroup,
  ClinicalSection,
  ClinicalTitle,
} from '../PatientIntake/ClinicalSection';
import styles from '../PatientIntake/clinical.module.css';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import { readFailureMessage, retryReadOnce } from '../retryReadOnce';
import {
  arrivalActions,
  call,
  command,
  type EndDraft,
  load,
  type TaskDetail,
} from './service';
import { ProgressStrip, Receipt, RunningTime } from './TaskProgress';
import { useInterruptionReceivers } from './useInterruptionReceivers';
import ui from './Workstation.module.css';

const titles = {
  ...arrivalActions,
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
  checkin_call: '已登记叫号',
  checkin_present: '已确认患者到场',
  checkin_miss: '已登记过号，患者返回后可重新排队',
  checkin_requeue: '已重新排队，保留原候诊号',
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
  const receivedAt = useRef(0);
  const [arrivalAt, setArrivalAt] = useState<string>();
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
    retryReadOnce(
      () => load<TaskDetail>('detail', { name, episode }),
      () => active,
    )
      .then((value) => {
        if (!active) return;
        if (value?.task?.name !== name) {
          setError('返回的任务与所选任务不一致，请刷新任务。');
          return;
        }
        receivedAt.current = performance.now();
        setContent(value);
      })
      .catch((reason) => {
        if (active)
          setError(
            `${readFailureMessage(reason, errorMessage(reason)).replace(/。$/, '')}。请刷新任务，无需重复提交已成功的操作。`,
          );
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
    // Time spent in a form or a background tab still counts toward the server window.
    const due = receivedAt.current + refreshAfter + 100;
    let timer: number;
    let requested = false;
    const check = () => {
      window.clearTimeout(timer);
      if (requested || writing.current) return;
      const remaining = due - performance.now();
      if (remaining > 0) {
        timer = window.setTimeout(check, Math.min(remaining, 2_147_000_000));
        return;
      }
      requested = true;
      setVersion((value) => value + 1);
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [content, mode, busy]);

  async function perform(operation: string, payload: Record<string, unknown>) {
    const key = JSON.stringify([operation, payload]);
    if (lastRequest.current?.key !== key)
      lastRequest.current = { key, id: crypto.randomUUID() };
    const result = await command(operation, lastRequest.current.id, payload);
    lastRequest.current = undefined;
    return result;
  }

  async function submit(values: Record<string, unknown>, saveOnly = false) {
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
        case 'checkin_call':
        case 'checkin_present':
        case 'checkin_miss':
        case 'checkin_requeue':
          if (!content.checkin_actions?.includes(mode) || !content.own || run)
            return false;
          await perform(mode, {
            name: task.name,
            task_version: task.modified,
            expected_modified: content.arrival.modified || '',
            reason: values.reason || '',
          });
          break;
        case 'arrival':
          await perform('checkin_arrive', {
            ...base,
            actual_at: values.actual_at,
            patient_id: values.patient_id,
            patient_name: values.patient_name,
            method: values.method,
            reason: values.reason,
            identity_confirmed: values.identity_confirmed,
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
          if (saveOnly) {
            if (!content.run.can_save_draft || !run || !content.run.can_record)
              return false;
            const body = {
              name: task.name,
              expected_modified: run.modified,
              form_kind: 'End',
              content_json: JSON.stringify({
                amount: String(values.amount ?? ''),
                unit: values.unit || '',
                result: values.result || '',
                reaction: values.reaction || '',
                time_mode: 'Now',
              }),
              draft_revision: content.run.draft?.name || '',
            };
            const key = JSON.stringify(['save_draft', body]);
            if (lastRequest.current?.key !== key)
              lastRequest.current = { key, id: crypto.randomUUID() };
            const receipt = await call<{
              draft: EndDraft;
              is_current: boolean;
              execution_status: string;
            }>('execution_draft_api', 'save_draft', {
              ...body,
              request_id: lastRequest.current.id,
            });
            if (
              !receipt?.is_current ||
              receipt.execution_status !== 'Running' ||
              receipt.draft?.execution !== run.name ||
              receipt.draft?.status !== 'Saved'
            ) {
              setError(
                '草稿版本或执行状态已变化，本页输入已保留。请核对后刷新任务。',
              );
              return false;
            }
            lastRequest.current = undefined;
            break;
          }
          await perform('execution_finish', {
            ...base,
            result: values.result,
            reaction: values.reaction,
            unit: values.unit,
            expected_modified: run?.modified,
            amount: String(values.amount),
            ...(values.recordEnd === true
              ? {
                  time_mode: 'Recorded',
                  actual_end: String(values.actual_end || '').trim(),
                  entry_reason: String(values.entry_reason || '').trim(),
                }
              : { time_mode: 'Now' }),
            draft_revision: content.run.draft?.name || '',
          });
          break;
        case 'interrupt':
          await perform('interrupt_submit', {
            ...base,
            receiver: values.receiver,
            ...(content.run.draft?.name
              ? { end_draft_revision: content.run.draft.name }
              : {}),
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
          : {
              type: 'success',
              title: saveOnly
                ? '本人草稿已保存，治疗仍在执行。'
                : receipts[mode],
            },
      );
      setMode(undefined);
      reload();
      return true;
    } catch (reason) {
      setError(
        saveOnly
          ? `草稿保存未确认，输入仍保留在本页。${errorMessage(reason)}`
          : errorMessage(reason),
      );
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
        if (key === 'arrival' && content) {
          // Use the site's wall clock, including time spent reading this drawer.
          setArrivalAt(
            dayjs(content.now)
              .add(performance.now() - receivedAt.current, 'millisecond')
              .format('YYYY-MM-DD HH:mm:ss'),
          );
        }
        setMode(key);
        setError(undefined);
        setNotice(undefined);
      }}
    >
      {key === 'arrival' && content?.arrival.status === 'Stale'
        ? '重新登记到诊'
        : titles[key]}
    </Button>
  );

  return (
    <Drawer
      title={
        <ClinicalTitle icon={<MedicineBoxOutlined />}>治疗任务</ClinicalTitle>
      }
      open
      size="min(920px, 100vw)"
      extra={
        content &&
        !mode &&
        !error && (
          <Button
            icon={<ReloadOutlined />}
            disabled={busy}
            size="small"
            onClick={reload}
          >
            刷新任务
          </Button>
        )
      }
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
            <ProgressStrip content={content} arrived={atClinic} />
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
                      [
                        content.arrival.label,
                        content.arrival.status === 'Stale'
                          ? null
                          : content.arrival.actual_at,
                      ]
                        .filter(Boolean)
                        .join(' · '),
                  },
                  { title: '医院时区', render: () => content.timezone },
                  ...(content.arrival.queue_number &&
                  content.arrival.status !== 'Stale'
                    ? [
                        {
                          title: '候诊号',
                          render: () =>
                            [
                              content.arrival.queue_number,
                              content.arrival.calls
                                ? `已叫号 ${content.arrival.calls} 次`
                                : '',
                              content.arrival.last_called_at?.slice(11, 16),
                            ]
                              .filter(Boolean)
                              .join(' · '),
                        },
                      ]
                    : []),
                ]}
              />
            </ClinicalSection>
            <Receipt content={content} />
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
            {content.arrival.status === 'Stale' && content.can_arrive && (
              <Alert
                showIcon
                type="info"
                title="改约前的签到已失效"
                description="请按新预约重新核对患者身份和实际到达时间，登记后将分配新的候诊号。"
              />
            )}
            {content.arrival_blocker && (
              <Alert
                type="warning"
                showIcon
                title={
                  content.arrival.queue_number &&
                  content.arrival.status !== 'Stale'
                    ? '暂不可办理候诊'
                    : '暂不可登记到诊'
                }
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
                <RunningTime content={content} />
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
              <Alert
                type="warning"
                showIcon
                // Old receipts joined complete sentences with an extra separator.
                title={run.clinical_notice.replaceAll('。；', '。')}
              />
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
            {content.run.can_record &&
              content.run.draft?.status === 'Saved' && (
                <Alert
                  type="info"
                  showIcon
                  title={`本人草稿 · 第 ${content.run.draft.revision} 版 · ${content.run.draft.recorded_at.slice(0, 16)}`}
                  description={
                    content.run.draft.based_on !== run?.modified
                      ? '草稿保存后执行记录已更新，请重新核对最新观察。'
                      : '草稿未提交，未结束治疗或生成收费单。'
                  }
                />
              )}
            {content.run.can_record &&
              content.run.draft?.status === 'Prepared' && (
                <Alert
                  type="warning"
                  showIcon
                  title="已有待提交版本，请在原登记入口核对提交结果。"
                />
              )}
            {!mode && (
              <Space wrap>
                {content.can_arrive && button('arrival', true)}
                {!run &&
                  content.own &&
                  content.checkin_actions?.map((key) => (
                    <span key={key}>
                      {button(key, key === 'checkin_requeue')}
                    </span>
                  ))}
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
                    {content.run.draft?.status !== 'Prepared' && (
                      <>
                        {canEditEnd(content) ? (
                          button('finish', true)
                        ) : (
                          <Typography.Text type="warning">
                            请在原登记入口核对补录、模板或中断草稿。
                          </Typography.Text>
                        )}
                        {button('interrupt')}
                      </>
                    )}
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
                content={
                  mode === 'arrival' && arrivalAt
                    ? { ...content, now: arrivalAt }
                    : content
                }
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

function canEditEnd(content: TaskDetail) {
  const draft = content.run.draft;
  return (
    !draft ||
    draft.status === 'Discarded' ||
    (draft.status === 'Saved' &&
      draft.form_kind === 'End' &&
      draft.execution === content.run.execution?.name &&
      !draft.content?.medical_template &&
      draft.content?.time_mode !== 'Recorded')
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
  submit: (
    value: Record<string, unknown>,
    saveOnly?: boolean,
  ) => Promise<boolean>;
  onEdited: () => void;
  close: () => void;
}) {
  const entry = useRef<HTMLDivElement>(null);
  const [form] = Form.useForm<Record<string, unknown>>();
  const interrupt = mode === 'interrupt';
  const recorded = Form.useWatch('recordEnd', form) === true;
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
          ...(mode === 'finish' && content.run.draft?.status === 'Saved'
            ? content.run.draft.content
            : undefined),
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
                    : mode === 'finish'
                      ? '确认结束治疗'
                      : Object.hasOwn(arrivalActions, mode)
                        ? titles[mode]
                        : '确认保存',
          },
          submitButtonProps: { loading: busy, disabled: busy || blocked },
          resetButtonProps: false,
          render: (_, buttons) => (
            <Space wrap>
              <Button onClick={close} disabled={busy}>
                返回
              </Button>
              {mode === 'finish' && content.run.can_save_draft && !recorded && (
                <Button
                  disabled={busy}
                  onClick={() => void submit(form.getFieldsValue(), true)}
                >
                  保存草稿
                </Button>
              )}
              {buttons}
            </Space>
          ),
        }}
      >
        {Object.hasOwn(arrivalActions, mode) && (
          <Col span={24}>
            <Alert
              showIcon
              type={mode === 'checkin_miss' ? 'warning' : 'info'}
              title={`候诊号 ${content.arrival.queue_number} · ${content.arrival.label}`}
              description={
                mode === 'checkin_call'
                  ? '请在现场叫号后确认，系统仅记录叫号，不发送外部消息。'
                  : mode === 'checkin_miss'
                    ? '过号后不能接单或开始治疗。患者返回后可重新排队。'
                    : mode === 'checkin_requeue'
                      ? '保留原候诊号，按重新排队时间排队。'
                      : '请现场确认患者已到场。开始前仍须核对身份及风险。'
              }
            />
            {(mode === 'checkin_miss' || mode === 'checkin_requeue') && (
              <ProFormTextArea
                name="reason"
                label="办理原因"
                rules={[{ required: true, whitespace: true }]}
                fieldProps={{ maxLength: 2000 }}
              />
            )}
          </Col>
        )}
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
              extra={`请核对实际到达时间，医院时区 ${content.timezone}`}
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
                description={
                  <Flex vertical gap={4} className={ui.details}>
                    {risks.precautions && (
                      <div>
                        <Typography.Text strong>注意事项</Typography.Text>{' '}
                        {risks.precautions}
                      </div>
                    )}
                    {risks.allergies && (
                      <div>
                        <Typography.Text strong>过敏信息</Typography.Text>{' '}
                        {risks.allergies}
                      </div>
                    )}
                  </Flex>
                }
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
            {content.run.draft?.status === 'Saved' && (
              <Col span={24}>
                <Alert
                  type="warning"
                  showIcon
                  title="已有本人草稿，请以实际中断情况重新填写"
                  description="原草稿保留在版本记录中。本次只提交下方核对的中断事实与交接信息。"
                />
              </Col>
            )}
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
            {!interrupt && (
              <Col span={24}>
                <Typography.Paragraph type="secondary">
                  默认以确认时的医院时间登记结束。已按计时完成且稍后登记时，请填写实际结束时间和依据。
                </Typography.Paragraph>
                <ProFormCheckbox name="recordEnd">
                  补录已发生的实际结束时间
                </ProFormCheckbox>
                {recorded && (
                  <>
                    <ProFormText
                      name="actual_end"
                      label="实际结束时间（医院时间）"
                      placeholder="YYYY-MM-DD HH:mm:ss.ffffff"
                      extra={`实际开始 ${content.run.execution?.actual_start}，可精确至微秒，结束不得晚于当前时间。`}
                      rules={[
                        ...required,
                        {
                          pattern:
                            /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/,
                          message: '请填写完整日期和时间',
                        },
                      ]}
                    />
                    <ProFormTextArea
                      name="entry_reason"
                      label="补录说明"
                      rules={[{ required: true, whitespace: true }]}
                      fieldProps={{ maxLength: 4000 }}
                    />
                  </>
                )}
              </Col>
            )}
            <ProFormDigit
              colProps={{ xs: 24, md: 12 }}
              name="amount"
              label="实际执行量"
              min={0}
              rules={[
                ...required,
                {
                  validator: (_: unknown, value: unknown) =>
                    !interrupt && value != null && Number(value) <= 0
                      ? Promise.reject(
                          new Error('正常结束时实际执行量须大于零'),
                        )
                      : Promise.resolve(),
                },
              ]}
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
              fieldProps={{
                maxLength: 4000,
                autoSize: { minRows: 2, maxRows: 6 },
              }}
              rules={[{ required: true, whitespace: true }]}
            />
            <ProFormTextArea
              name="reaction"
              label="患者反应"
              fieldProps={{
                maxLength: 4000,
                autoSize: { minRows: 2, maxRows: 6 },
              }}
              rules={[{ required: true, whitespace: true }]}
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
