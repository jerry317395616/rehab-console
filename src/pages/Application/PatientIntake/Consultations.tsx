import { ReloadOutlined, SwapOutlined } from '@ant-design/icons';
import {
  ModalForm,
  type ProColumns,
  ProFormDateTimePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Drawer,
  Empty,
  Grid,
  Select,
  Space,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { post } from '../ChargeCatalog/service';
import type { Choice, Row } from '../PatientVisits/service';
import { ClinicalTitle } from './ClinicalSection';
import css from './ClinicBoard.module.css';
import DirectorySearch from './DirectorySearch';
import IntakePanel from './IntakePanel';
import ui from './intake.module.css';
import { PatientIdentity } from './PatientIdentity';

const labels: Record<string, string> = {
  Submitted: '待接收',
  Returned: '已退回',
  Accepted: '会诊中',
  Feedback: '已反馈',
};
const tones: Record<string, string> = {
  Submitted: 'gold',
  Returned: 'orange',
  Accepted: 'blue',
  Feedback: 'cyan',
};
const verbs: Record<string, string> = {
  Submitted: '提交会诊',
  accept: '接收会诊',
  transfer: '会诊改派',
  return: '退回申请',
  feedback: '提交意见',
  correct_feedback: '更正意见',
  resubmit: '重新申请',
};
const outcomes: Record<string, string> = {
  Suitable: '适宜康复',
  Deferred: '暂缓康复',
  'Not Suitable': '不适宜康复',
};
type RequestData = {
  reason: string;
  clinical_question: string;
  contact: string;
  expected_at: string;
};
type Feedback = {
  outcome: string;
  assessment: string;
  plan: string;
  reason: string;
  reassessment: string;
};
type Case = {
  name: string;
  modified: string;
  patient?: string;
  patient_name?: string;
  kind: 'inpatient' | 'outpatient';
  key?: string;
  status: string;
  company: string;
  source_department: string;
  target_department: string;
  recipient: string;
  requester?: string;
  expected_at: string;
  created: string;
  application?: RequestData;
  feedback?: Feedback;
  events?: { action: string; at: string; actor: string; reason?: string }[];
};
const api = <T,>(method: string, data: object) =>
  post<T>('consult_console', method, data);
const required = [{ required: true, whitespace: true }];
const options = (map: Record<string, string>) =>
  Object.entries(map).map(([value, label]) => ({ value, label }));

function ApplicationFields() {
  return (
    <>
      <ProFormTextArea
        name="reason"
        label="会诊原因"
        rules={required}
        fieldProps={{ maxLength: 4000, rows: 2 }}
      />
      <ProFormTextArea
        name="clinical_question"
        label="待解决的临床问题"
        rules={required}
        fieldProps={{ maxLength: 4000, rows: 3 }}
      />
      <ProFormText
        name="contact"
        label="申请科室联系人"
        rules={required}
        fieldProps={{ maxLength: 500 }}
      />
      <ProFormDateTimePicker
        name="expected_at"
        label="期望会诊时间（医院当地时间）"
        rules={[{ required: true }]}
        fieldProps={{ format: 'YYYY-MM-DD HH:mm:ss' }}
      />
    </>
  );
}
export function ConsultRequest({
  row,
  close,
}: {
  row: Row;
  close: (saved: boolean) => void;
}) {
  const { message } = App.useApp();
  const [department, choose] = useState('');
  const [error, fail] = useState('');
  const [request] = useState(() => crypto.randomUUID());
  const [info, setInfo] = useState<{ departments: Choice[]; source: string }>();
  const [doctors, setDoctors] = useState<Choice[]>();
  const writing = useRef(false);
  const { key, patient } = row;
  useEffect(() => {
    let live = true;
    api<{ departments: Choice[]; source: string }>('directory', {
      key,
      patient,
    })
      .then((result) => {
        if (live) setInfo(result);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [key, patient]);
  useEffect(() => {
    if (!department) return;
    let live = true;
    api<{ doctors: Choice[] }>('directory', { key, patient, department })
      .then((r) => {
        if (live) setDoctors(r.doctors);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [key, patient, department]);
  return (
    <ModalForm<RequestData & { doctor: string; department: string }>
      title={
        <ClinicalTitle icon={<SwapOutlined />}> 申请康复会诊</ClinicalTitle>
      }
      open
      width={630}
      modalProps={{ destroyOnHidden: true, mask: { closable: false } }}
      onOpenChange={(open) => {
        if (!open && !writing.current) close(false);
      }}
      submitter={{
        searchConfig: { submitText: '提交会诊' },
        submitButtonProps: { disabled: !doctors?.length },
      }}
      onValuesChange={(change, values) => {
        if ('department' in change) {
          choose(values.department || '');
          setDoctors(undefined);
          fail('');
        }
      }}
      onFinish={async (values) => {
        if (writing.current || !doctors?.some((d) => d.value === values.doctor))
          return false;
        writing.current = true;
        try {
          const { department, doctor, ...content } = values;
          await api('submit', {
            key,
            patient,
            modified: row.modified,
            department,
            doctor,
            content,
            request,
          });
          message.success('已提交，请在康复会诊的「我申请的」查看进展');
          close(true);
          return true;
        } catch (e) {
          fail(errorMessage(e));
          return false;
        } finally {
          writing.current = false;
        }
      }}
    >
      <PatientIdentity
        name={row.patient_name}
        patient={patient}
        kind={row.kind}
        visit={row.name}
        spaced
      />
      <Alert
        type="info"
        showIcon
        title={[row.company, info?.source || row.department]
          .filter(Boolean)
          .join(' · ')}
        description="接收医生可查看本次申请内容。请仅填写会诊所需信息，原就诊的访问权限保持不变。"
        style={{ marginBottom: 12 }}
      />
      {error && (
        <Alert
          showIcon
          type="error"
          title={error}
          description="请核对接诊医生、就诊状态和接收科室。重新提交前请先确认原申请结果。"
        />
      )}
      <ProFormSelect
        name="department"
        label="接收科室"
        options={info?.departments || []}
        showSearch
        rules={[{ required: true }]}
        fieldProps={{ loading: !info && !error }}
      />
      <ProFormSelect
        key={department}
        name="doctor"
        label="会诊医生"
        options={doctors || []}
        showSearch
        disabled={!department}
        rules={[{ required: true }]}
        fieldProps={{ loading: !!department && !doctors && !error }}
        formItemProps={{ preserve: false }}
        extra={
          doctors?.length === 0
            ? '本科室暂无符合条件的其他会诊医生，请核对人员、机构和授权。'
            : undefined
        }
      />
      <ApplicationFields />
    </ModalForm>
  );
}

type Box = 'sent' | 'received' | 'department';
function decisions(r: Case, box: Box) {
  if (box === 'department')
    return ['Submitted', 'Accepted'].includes(r.status) ? ['transfer'] : [];
  if (box === 'sent') return r.status === 'Returned' ? ['resubmit'] : [];
  if (r.status === 'Submitted') return ['accept', 'return', 'transfer'];
  if (r.status === 'Accepted') return ['feedback', 'transfer'];
  return r.status === 'Feedback' ? ['correct_feedback'] : [];
}

function Process({
  row,
  box,
  action,
  close,
}: {
  row: Case;
  box: Box;
  action: string;
  close: (saved: boolean) => void;
}) {
  const feedback = action === 'feedback' || action === 'correct_feedback';
  const [outcome, select] = useState(row.feedback?.outcome);
  const [error, fail] = useState('');
  const writing = useRef(false);
  const { message } = App.useApp();
  const base = { name: row.name, box };
  return (
    <ModalForm
      title={
        <ClinicalTitle icon={<SwapOutlined />}> {verbs[action]}</ClinicalTitle>
      }
      width={580}
      open
      onOpenChange={(v) => {
        if (!v && !writing.current) close(false);
      }}
      initialValues={
        action === 'resubmit'
          ? row.application
          : feedback
            ? row.feedback
            : undefined
      }
      modalProps={{ mask: { closable: false }, destroyOnHidden: true }}
      submitter={{ searchConfig: { submitText: verbs[action] } }}
      onFinish={async (values) => {
        if (writing.current) return false;
        writing.current = true;
        const { explanation, doctor, ...body } = values;
        const content = feedback
          ? {
              outcome: body.outcome,
              assessment: body.assessment || '',
              plan: body.plan || '',
              reason: body.outcome === 'Suitable' ? '' : body.reason || '',
              reassessment:
                body.outcome === 'Suitable' ? '' : body.reassessment || '',
            }
          : action === 'resubmit'
            ? body
            : undefined;
        try {
          await api('process', {
            ...base,
            modified: row.modified,
            action,
            reason: explanation || '',
            doctor,
            content,
          });
          message.success('会诊记录已更新');
          close(true);
          return true;
        } catch (e) {
          fail(errorMessage(e));
          return false;
        } finally {
          writing.current = false;
        }
      }}
    >
      <Alert
        type="info"
        title={[row.patient_name, row.name, row.target_department]
          .filter(Boolean)
          .join(' · ')}
        style={{ marginBottom: 14 }}
        description={
          action === 'accept'
            ? '确认由本人接收此会诊并填写会诊意见。'
            : action === 'transfer'
              ? '改派后由新医生重新接收，原办理记录保留。'
              : undefined
        }
      />
      {action === 'transfer' && (
        <ProFormSelect
          name="doctor"
          label="本科室其他会诊医生"
          showSearch
          rules={[{ required: true }]}
          request={async () => {
            const list = await api<{ doctors: Choice[] }>('directory', base);
            return list.doctors;
          }}
          fieldProps={{ notFoundContent: '没有符合条件的其他医生' }}
        />
      )}
      {action === 'resubmit' && <ApplicationFields />}
      {feedback && (
        <>
          <ProFormSelect
            name="outcome"
            label="会诊结论"
            rules={[{ required: true }]}
            options={options(outcomes)}
            fieldProps={{ onChange: (v) => select(v as string) }}
          />
          <ProFormTextArea
            name="assessment"
            label="评估意见"
            rules={outcome === 'Suitable' ? required : []}
            fieldProps={{ 'aria-label': '评估意见', maxLength: 8000 }}
          />
          <ProFormTextArea
            name="plan"
            label="后续康复建议"
            rules={outcome === 'Suitable' ? required : []}
            fieldProps={{ 'aria-label': '后续康复建议', maxLength: 8000 }}
          />
          {outcome && outcome !== 'Suitable' && (
            <>
              <ProFormTextArea
                name="reason"
                label="暂缓或不适宜的原因"
                rules={required}
                formItemProps={{ preserve: false }}
              />
              <ProFormTextArea
                name="reassessment"
                label="重新评估条件"
                rules={required}
                formItemProps={{ preserve: false }}
              />
            </>
          )}
        </>
      )}
      {['transfer', 'return', 'correct_feedback'].includes(action) && (
        <ProFormTextArea
          name="explanation"
          label="办理原因"
          rules={required}
          fieldProps={{ maxLength: 500, showCount: true }}
        />
      )}
      {error && (
        <Alert
          showIcon
          type="error"
          title={error}
          description="请刷新会诊记录后核对状态。"
        />
      )}
    </ModalForm>
  );
}

export default function Consultations({
  routing = false,
  host,
  onOpen,
}: {
  routing?: boolean;
  host?: HTMLDivElement | null;
  onOpen?: (key: string) => void;
}) {
  const [filters, set] = useState({
    box: (routing ? 'department' : 'received') as Box,
    page: 1,
    status: '',
    keyword: '',
  });
  const change = (p: Partial<typeof filters>) =>
    set((prev) => ({ ...prev, page: 1, ...p }));
  const [revision, bump] = useState(0);
  const [list, put] = useState<{ rows: Case[]; total: number }>();
  const [loading, spin] = useState(false);
  const [error, fail] = useState('');
  const [selected, show] = useState<Case>();
  const [action, act] = useState('');
  const version = useRef(0);
  const wide = Grid.useBreakpoint().lg;
  const refresh = () => bump((n) => n + 1);
  useEffect(() => {
    let live = true;
    spin(true);
    fail('');
    put(undefined);
    api<{ rows: Case[]; total: number }>('inbox', filters)
      .then((result) => {
        if (live) put(result);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      })
      .finally(() => {
        if (live) spin(false);
      });
    return () => {
      live = false;
      version.current++;
    };
  }, [filters, revision]);
  async function open(row: Case) {
    const id = ++version.current;
    fail('');
    try {
      const entry = await api<Case>('detail', {
        name: row.name,
        box: filters.box,
      });
      if (id !== version.current) return;
      if (
        entry.name !== row.name ||
        entry.key !== row.key ||
        entry.patient !== row.patient
      )
        throw Error('会诊来源已变化');
      show(entry);
    } catch (e) {
      if (id === version.current) fail(errorMessage(e));
    }
  }
  const columns: ProColumns<Case>[] = [
    {
      title: routing ? '会诊编号' : '患者 / 就诊',
      render: (_, r) => (
        <div className={ui.patientInfo}>
          <strong>{routing ? r.name : r.patient_name}</strong>
          <small className={ui.meta}>
            {routing ? r.company : [r.patient, r.key?.slice(3)].join(' · ')}
          </small>
          {!wide && (
            <>
              <span>
                {r.source_department} → {r.target_department} · {r.recipient}
              </span>
              <small>{r.expected_at?.slice(0, 16)}</small>
            </>
          )}
        </div>
      ),
    },
    {
      title: '申请科室 / 接收科室',
      hideInTable: !wide,
      render: (_, r) => (
        <div className={ui.patientInfo}>
          {r.source_department} → {r.target_department}
          <small className={ui.meta}>
            {r.kind === 'inpatient' ? '住院' : '门诊'} · {r.company}
          </small>
        </div>
      ),
    },
    { title: '会诊医生', dataIndex: 'recipient', hideInTable: !wide },
    {
      title: '期望会诊时间',
      hideInTable: !wide,
      render: (_, r) => r.expected_at?.slice(0, 16),
    },
    {
      title: '状态',
      width: 91,
      render: (_, r) => <Tag color={tones[r.status]}>{labels[r.status]}</Tag>,
    },
    {
      title: '操作',
      width: 91,
      render: (_, r) => (
        <Button size="small" type="link" onClick={() => open(r)}>
          {decisions(r, filters.box).length ? '办理' : '查看'}
        </Button>
      ),
    },
  ];
  const { application, feedback } = selected || {};
  return (
    <IntakePanel
      title={routing ? '科室会诊分派' : '康复会诊'}
      icon={<SwapOutlined />}
      actionHost={host}
      action={
        <Button icon={<ReloadOutlined />} onClick={refresh}>
          刷新
        </Button>
      }
    >
      <div className={ui.toolbar}>
        {!routing && (
          <Select
            aria-label="会诊范围"
            value={filters.box}
            options={[
              { label: '我接收的', value: 'received' },
              { label: '我申请的', value: 'sent' },
            ]}
            onChange={(box) => change({ box })}
          />
        )}
        <Select
          aria-label="会诊状态"
          placeholder="全部状态"
          style={{ minWidth: 128 }}
          allowClear
          value={filters.status || undefined}
          options={options(labels)}
          onChange={(status) => change({ status: status || '' })}
        />
        <DirectorySearch
          label="查找会诊"
          placeholder={routing ? '编号、医生或科室' : '患者、编号、医生或科室'}
          active={!!(filters.keyword || filters.status)}
          onSearch={(keyword) => change({ keyword })}
          onReset={() => change({ keyword: '', status: '' })}
        />
        <Typography.Text className={ui.toolbarHint} type="secondary">
          {routing
            ? '仅展示本科室分派信息'
            : '从就诊登记的详情或住院康复申请会诊'}
        </Typography.Text>
      </div>
      {error && <Alert type="error" title={error} showIcon />}
      <ProTable<Case>
        rowKey="name"
        size="small"
        search={false}
        toolBarRender={false}
        scroll={{ y: host !== undefined ? '100%' : 420 }}
        columns={columns}
        loading={loading}
        dataSource={list?.rows || []}
        cardProps={{ styles: { body: { padding: 0 } } }}
        pagination={{
          current: filters.page,
          pageSize: 20,
          total: list?.total || 0,
          size: 'small',
          showSizeChanger: false,
          onChange: (page) => change({ page }),
        }}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="暂无符合条件的会诊"
            />
          ),
        }}
      />
      <Drawer
        title={<ClinicalTitle icon={<SwapOutlined />}> 康复会诊</ClinicalTitle>}
        size={wide ? 680 : '100%'}
        open={!!selected}
        onClose={() => show(undefined)}
        destroyOnHidden
        footer={
          selected && (
            <Space wrap>
              {decisions(selected, filters.box).map((cmd, i) => (
                <Button
                  key={cmd}
                  type={i === 0 ? 'primary' : 'default'}
                  onClick={() => act(cmd)}
                >
                  {verbs[cmd]}
                </Button>
              ))}
              {filters.box === 'sent' && onOpen && selected.key && (
                <Button onClick={() => onOpen(selected.key as string)}>
                  返回原就诊
                </Button>
              )}
            </Space>
          )
        }
      >
        {selected && (
          <div className={css.details}>
            {!routing && (
              <PatientIdentity
                name={selected.patient_name}
                patient={selected.patient}
                kind={selected.kind}
                visit={selected.key?.slice(3)}
                spaced
              />
            )}
            <Tag color={tones[selected.status]}>{labels[selected.status]}</Tag>
            {selected.name}
            <Typography.Title level={5}>
              {selected.source_department} → {selected.target_department}
            </Typography.Title>
            <p>
              {selected.company} · {selected.recipient} · 期望时间{' '}
              {selected.expected_at}
            </p>
            {application && (
              <>
                <Typography.Title level={5}>
                  申请内容 · {selected.requester}
                </Typography.Title>
                <p>{application.reason}</p>
                <p>{application.clinical_question}</p>
                <p>联系人 {application.contact}</p>
              </>
            )}
            {feedback && (
              <>
                <Typography.Title level={5}>
                  会诊意见 · {outcomes[feedback.outcome]}
                </Typography.Title>
                <p>{feedback.assessment}</p>
                <p>{feedback.plan}</p>
                <p>{feedback.reason}</p>
                <p>{feedback.reassessment}</p>
                <Alert
                  type="info"
                  title="会诊意见供原科室核对，治疗请由有权限的医师另行下达。"
                />
              </>
            )}
            <Typography.Title level={5}>办理记录</Typography.Title>
            <Timeline
              items={selected.events?.map((e) => ({
                content: (
                  <>
                    <b>{verbs[e.action] || e.action}</b> · {e.actor} ·{' '}
                    {e.at.slice(0, 16)}
                    <div>{e.reason}</div>
                  </>
                ),
              }))}
            />
            {action && (
              <Process
                action={action}
                row={selected}
                box={filters.box}
                close={(saved) => {
                  act('');
                  if (saved) {
                    show(undefined);
                    refresh();
                  }
                }}
              />
            )}
          </div>
        )}
      </Drawer>
    </IntakePanel>
  );
}
