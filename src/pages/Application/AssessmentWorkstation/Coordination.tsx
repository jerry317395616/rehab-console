import { AuditOutlined, SwapOutlined, TeamOutlined } from '@ant-design/icons';
import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Spin,
  Tag,
  Timeline,
} from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import type { ReportState, Result } from '../DoctorWorkstation/initial';
import ui from '../Evaluation.module.css';
import { stages, statuses } from './service';

const api = 'assessment_coordination';
const actions = {
  offer: '发起改派',
  cancel: '撤回改派',
  accept: '确认接收',
  decline: '退回改派',
  issue: '登记异常',
  resolve: '解除异常',
  invite: '征集专业意见',
  reply: '回复专业意见',
  withdraw: '撤回征集',
};
type Action = keyof typeof actions;
type Event = {
  id: string;
  action: Action;
  at: string;
  actor: string;
  note: string;
  recipient?: string;
  reason?: string;
  plan?: string;
  discipline?: string;
};
export type Team = {
  events: Event[];
  issue?: Event;
  invite?: Event;
  version: string;
  transfer?: string;
};
type Pending = {
  name: string;
  status?: string;
  template: string;
  patient: string;
  issue?: string | boolean;
  consult?: boolean;
  due_date: string;
};
type Transfer = Pending & {
  task: string;
  reason: string;
  sender: string;
  version: string;
};
type Row = Pending & {
  encounter: string;
  worker: string;
  status: string;
  stage: string;
  transfer?: string;
  version: string;
};
type Queue = {
  unassigned: number;
  late: number;
  rows: Row[];
  company: string;
  department: string;
  date: string;
};
type Inbox = { pending: Pending[]; transfers: Transfer[] };
type Choice = { value: string; label: string };
type Operation = {
  name: string;
  version: string;
  action: Action;
  title: string;
  patient?: string;
  key?: string;
  details?: string;
};
const required = [
  { required: true, whitespace: true, message: '请填写或选择此项' },
];
const reasons = [
  '患者暂不能配合',
  '患者拒绝',
  '病情变化',
  '人员或设备不可用',
  '其他',
];
function useLoad<T>(method: string, name = '') {
  const [data, set] = useState<T>();
  const [error, fail] = useState('');
  const [tick, next] = useState(0);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail('');
    get<T>(api, method, name ? { name } : {}).then(
      (value) => {
        if (live) set(value);
      },
      (e) => {
        if (live) fail(errorMessage(e));
      },
    );
    return () => {
      live = false;
    };
  }, [method, name, tick]);
  return { data, reload: () => next((n) => n + 1), error };
}
function OperationModal({
  op,
  close,
  done,
}: {
  op: Operation;
  close: () => void;
  done: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [busy, set] = useState(false);
  const [error, fail] = useState('');
  const { action, name, version, key, patient } = op;
  const transfer = ['offer', 'cancel', 'accept', 'decline'].includes(action);
  const save = async (values: Record<string, string>) => {
    if (busy) return;
    set(true);
    fail('');
    try {
      await post(api, transfer ? 'transfer' : 'record', {
        name,
        version,
        action,
        ...(key ? { key, patient } : {}),
        ...values,
        request_id: crypto.randomUUID(),
      });
      message.success(actions[action] + '成功');
      done();
    } catch (e) {
      fail(errorMessage(e));
      set(false);
    }
  };
  return (
    <Modal
      open
      title={actions[action]}
      width={540}
      cancelText="取消"
      okText={
        (
          {
            reply: '发送回复',
            issue: '保存异常',
            resolve: '确认解除',
            invite: '发送邀请',
            withdraw: '确认撤回',
          } as Partial<Record<Action, string>>
        )[action] || actions[action]
      }
      onCancel={close}
      onOk={() => form.submit()}
      confirmLoading={busy}
      cancelButtonProps={{ disabled: busy }}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: false }}
    >
      <Form layout="vertical" form={form} onFinish={save} disabled={busy}>
        <Alert
          showIcon
          type={action === 'issue' ? 'warning' : 'info'}
          title={op.title}
          description={op.details}
          style={{ marginBottom: 16 }}
        />
        {action === 'offer' && <Recipients name={name} />}
        {action === 'issue' && (
          <Form.Item name="reason" label="异常类型" rules={required}>
            <Select
              aria-label="异常类型"
              options={reasons.map((value) => ({ value, label: value }))}
            />
          </Form.Item>
        )}
        {action === 'invite' && (
          <Form.Item name="discipline" label="会评专业" rules={required}>
            <Input placeholder="填写受邀人员参与的专业" maxLength={60} />
          </Form.Item>
        )}
        {action !== 'accept' && (
          <Form.Item
            name="note"
            label={
              (
                {
                  offer: '改派原因',
                  resolve: '处理结果',
                  invite: '需要协助评估的问题',
                  reply: '专业意见与建议',
                  issue: '现场情况',
                } as Partial<Record<Action, string>>
              )[action] || '办理说明'
            }
            rules={required}
          >
            <Input.TextArea rows={3} maxLength={1500} showCount />
          </Form.Item>
        )}
        {action === 'issue' && (
          <Form.Item name="plan" label="后续安排" rules={required}>
            <Input.TextArea rows={2} maxLength={1500} showCount />
          </Form.Item>
        )}
        {error && <Alert type="error" showIcon title={error} />}
      </Form>
    </Modal>
  );
}
function Recipients({ name }: { name: string }) {
  const { data, error } = useLoad<Choice[]>('candidates', name);
  return (
    <Form.Item
      label="接收治疗师"
      name="receiver"
      rules={required}
      extra={
        error ||
        (data?.length === 0
          ? '暂无同科室且具备本次评估权限的其他治疗师。'
          : '接收前暂停填写。接收后保留已保存评分和异常记录。')
      }
    >
      <Select
        showSearch={{ optionFilterProp: 'label' }}
        options={data}
        loading={!data && !error}
        aria-label="接收治疗师"
        placeholder="选择接收治疗师"
      />
    </Form.Item>
  );
}
function Trace({ team }: { team: Team }) {
  return (
    <Timeline
      items={team.events.map((e) => ({
        content: (
          <div style={{ overflowWrap: 'anywhere' }}>
            <b>
              {actions[e.action]}　{e.discipline || e.reason}
            </b>
            　{e.actor} {e.recipient && '→ ' + e.recipient}　{e.at.slice(0, 16)}
            <div>{e.note}</div>
            {e.plan && <div>后续安排　{e.plan}</div>}
          </div>
        ),
      }))}
    />
  );
}
export function Opinions({ team }: { team?: Team }) {
  return (
    <>
      {team?.events
        .filter((e) => e.action === 'reply')
        .map((e) => (
          <div
            key={e.id}
            style={{ breakInside: 'avoid', overflowWrap: 'anywhere' }}
          >
            <b>
              {e.discipline} · {e.actor}
            </b>
            　{e.at.slice(0, 16)}
            <div>{e.note}</div>
          </div>
        ))}
    </>
  );
}
export function Invite({
  row,
  data,
  disabled,
  refresh,
}: {
  row: Result;
  data: ReportState;
  disabled: boolean;
  refresh: () => void;
}) {
  const [op, open] = useState<Operation>();
  const t = row.team;
  if (!t) return null;
  const pending = t.invite;
  return (
    <>
      <div className={ui.row}>
        <small>
          {row.worker} {row.due_date && ' · 截止 ' + row.due_date}{' '}
          {row.scale_version && ' · 量表指纹 ' + row.scale_version.slice(0, 10)}
        </small>
        {!data.confirmed && row.worker && row.worker !== data.author && (
          <Button
            type="link"
            size="small"
            disabled={disabled || !!t.transfer}
            title={disabled ? '请先保存评定草稿或核对就诊状态' : undefined}
            onClick={() =>
              open({
                action: pending ? 'withdraw' : 'invite',
                title: row.title + ' · ' + row.worker,
                details:
                  pending?.note ||
                  '请该项评估的执行人反馈专业意见，收到回复或撤回征集后才能确认综合评定。',
                name: row.name,
                version: t.version,
                key: data.key,
                patient: data.patient,
              })
            }
          >
            {pending ? '撤回征集' : '征集专业意见'}
          </Button>
        )}
      </div>
      {pending && <Tag color="processing">待反馈 · {pending.discipline}</Tag>}
      {t.issue && (
        <Alert
          type="warning"
          title={t.issue.reason}
          description={t.issue.note + ' · 后续安排　' + t.issue.plan}
        />
      )}
      <Opinions team={t} />
      {!!t.events.length && (
        <details>
          <summary>协作记录 · {t.events.length}</summary>
          <Trace team={t} />
        </details>
      )}
      {op && (
        <OperationModal
          op={op}
          close={() => open(undefined)}
          done={() => {
            open(undefined);
            refresh();
          }}
        />
      )}
    </>
  );
}
function Status({
  error,
  loading,
  reload,
}: {
  error: string;
  loading: boolean;
  reload: () => void;
}) {
  if (error)
    return (
      <Alert
        type="error"
        title={error}
        action={<Button onClick={reload}>重试</Button>}
      />
    );
  return loading ? <Spin /> : null;
}
export function TaskActions({
  name,
  title,
  disabled,
  completed,
  refresh,
}: {
  name: string;
  title: string;
  disabled?: boolean;
  completed?: boolean;
  refresh?: () => void;
}) {
  const [open, show] = useState(false);
  return (
    <>
      <Button
        size="small"
        disabled={disabled}
        title={disabled ? '请先保存评分草稿' : undefined}
        onClick={() => show(true)}
        icon={<TeamOutlined aria-hidden />}
      >
        协作与异常
      </Button>
      {open && (
        <TaskTeam
          name={name}
          title={title}
          completed={completed}
          close={() => show(false)}
          changed={refresh}
        />
      )}
    </>
  );
}
function TaskTeam({
  name,
  title,
  completed,
  close,
  changed,
}: {
  name: string;
  title: string;
  completed?: boolean;
  close: () => void;
  changed?: () => void;
}) {
  const { data, error, reload } = useLoad<Team>('task_state', name);
  const [op, open] = useState<Operation>();
  const start = (action: Action) => {
    if (data)
      open({
        name,
        title,
        action,
        version: data.version,
        details: action === 'reply' ? data.invite?.note : data.issue?.note,
      });
  };
  return (
    <Drawer open title="评估协作与异常" size={520} onClose={close}>
      <ProCard title={title} headerBordered>
        <small>{name}</small>
        <Status error={error} loading={!data} reload={reload} />
        {data && (
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            {data.transfer && (
              <Alert
                type="warning"
                title="正在改派，请等待交接完成后再填写。"
              />
            )}
            {data.invite && (
              <Alert
                type="info"
                title={data.invite.discipline + ' · ' + data.invite.actor}
                description={data.invite.note}
              />
            )}
            {data.issue && (
              <Alert
                type="warning"
                title={data.issue.reason + ' · 暂停提交'}
                description={
                  data.issue.note + ' · 后续安排　' + data.issue.plan
                }
              />
            )}
            <Space wrap>
              {data.invite && (
                <Button
                  type="primary"
                  disabled={!!data.transfer}
                  onClick={() => start('reply')}
                >
                  回复专业意见
                </Button>
              )}
              {!completed && (
                <Button
                  disabled={!!data.transfer}
                  onClick={() => start(data.issue ? 'resolve' : 'issue')}
                >
                  {data.issue ? '解除异常' : '登记异常'}
                </Button>
              )}
              <Button onClick={reload}>刷新</Button>
            </Space>
            {data.events.length ? (
              <Trace team={data} />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="暂无协作记录"
              />
            )}
          </Space>
        )}
      </ProCard>
      {op && (
        <OperationModal
          op={op}
          close={() => open(undefined)}
          done={() => {
            open(undefined);
            reload();
            changed?.();
          }}
        />
      )}
    </Drawer>
  );
}
export function TeamInbox({
  refresh,
  disabled,
}: {
  refresh: () => void;
  disabled?: boolean;
}) {
  const [open, show] = useState(false);
  return (
    <>
      <Button
        icon={<TeamOutlined aria-hidden />}
        onClick={() => show(true)}
        disabled={disabled}
      >
        协作待办
      </Button>
      {open && <InboxDrawer close={() => show(false)} refresh={refresh} />}
    </>
  );
}
function InboxDrawer({
  close,
  refresh,
}: {
  close: () => void;
  refresh: () => void;
}) {
  const { data, error, reload } = useLoad<Inbox>('inbox');
  const [op, open] = useState<Operation>();
  return (
    <Drawer
      open
      title="我的评估协作"
      onClose={close}
      size={620}
      extra={<Button onClick={reload}>刷新</Button>}
    >
      <Status error={error} loading={!data} reload={reload} />
      {data && !data.pending.length && !data.transfers.length && (
        <Empty description="暂无需要处理的协作事项" />
      )}
      {data?.transfers.map((t) => {
        const start = (action: Action) =>
          open({
            action,
            name: t.name,
            version: t.version,
            title: t.patient + ' · ' + t.template,
            details: t.reason + ' · 接收后由您负责本次评估',
          });
        return (
          <ProCard
            key={t.name}
            title={t.patient + ' · ' + t.template}
            headerBordered
          >
            <Tag color="processing">待接收</Tag>
            {t.task}　{t.sender}　截止 {t.due_date}
            <p>{t.reason}</p>
            <Space>
              <Button type="primary" onClick={() => start('accept')}>
                接收
              </Button>
              <Button onClick={() => start('decline')}>退回</Button>
            </Space>
          </ProCard>
        );
      })}
      {data?.pending.map((t) => (
        <ProCard
          key={t.name}
          title={t.patient + ' · ' + t.template}
          headerBordered
          extra={
            <TaskActions
              name={t.name}
              title={t.template + ' · ' + t.patient}
              completed={t.status === 'Completed'}
              refresh={() => {
                reload();
                refresh();
              }}
            />
          }
        >
          {t.issue && <Tag color="warning">异常待处理</Tag>}
          {t.consult && <Tag color="processing">待专业意见</Tag>}
          {t.name}　截止 {t.due_date}
        </ProCard>
      ))}
      {op && (
        <OperationModal
          op={op}
          close={() => open(undefined)}
          done={() => {
            open(undefined);
            reload();
            refresh();
          }}
        />
      )}
    </Drawer>
  );
}
export function DepartmentQuality() {
  const [open, show] = useState(false);
  return (
    <>
      <Button onClick={() => show(true)} icon={<AuditOutlined aria-hidden />}>
        评估质控
      </Button>
      {open && <QualityDrawer close={() => show(false)} />}
    </>
  );
}
function QualityDrawer({ close }: { close: () => void }) {
  const { data, error, reload } = useLoad<Queue>('department');
  const [op, open] = useState<Operation>();
  const [filter, choose] = useState('全部');
  const [query, search] = useState('');
  const flags = (r: Row) =>
    [
      r.due_date && r.due_date < (data?.date || '') ? '已逾期' : '',
      r.issue ? '异常' : '',
      r.transfer ? '改派中' : '',
      r.consult ? '待反馈' : '',
    ].filter(Boolean);
  const rows = (data?.rows || []).filter((r) =>
    [r.name, r.patient, r.worker, r.encounter, r.template]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <Drawer
      open
      title="科室评估质控"
      size="min(1180px,100vw)"
      onClose={close}
      extra={<Button onClick={reload}>刷新</Button>}
    >
      <Status error={error} loading={!data} reload={reload} />
      {data && (
        <ProCard
          title={data.company + ' · ' + data.department}
          subTitle={'执行中任务 · ' + data.date}
          headerBordered
          extra={
            <Input.Search
              value={query}
              placeholder="患者编号、量表或执行人"
              allowClear
              onChange={(e) => search(e.target.value)}
            />
          }
        >
          {data.unassigned > 0 && (
            <Alert
              style={{ marginBottom: 12 }}
              showIcon
              type={data.late ? 'warning' : 'info'}
              title={
                '待分派 ' +
                data.unassigned +
                ' 项，其中逾期 ' +
                data.late +
                ' 项。请在「评估分派」办理。'
              }
            />
          )}
          <Space wrap>
            {['全部', '已逾期', '异常', '改派中', '待反馈'].map((label) => (
              <Button
                key={label}
                type={filter === label ? 'primary' : 'default'}
                onClick={() => choose(label)}
              >
                {label}{' '}
                {
                  rows.filter(
                    (r) => label === '全部' || flags(r).includes(label),
                  ).length
                }
              </Button>
            ))}
          </Space>
          <ProTable<Row>
            rowKey="name"
            cardBordered={false}
            search={false}
            options={false}
            pagination={{ pageSize: 15, showSizeChanger: false }}
            scroll={{ x: 850 }}
            dataSource={rows.filter(
              (r) => filter === '全部' || flags(r).includes(filter),
            )}
            columns={[
              {
                title: '患者编号 / 就诊',
                render: (_, r) => (
                  <>
                    {r.patient}
                    <div>{r.encounter}</div>
                  </>
                ),
              },
              {
                title: '量表与阶段',
                render: (_, r) => (
                  <>
                    {r.template}
                    <div>
                      {stages[r.stage] || r.stage} ·{' '}
                      {statuses[r.status] || r.status}
                    </div>
                  </>
                ),
              },
              { title: '执行人', dataIndex: 'worker' },
              { title: '截止日期', dataIndex: 'due_date', width: 125 },
              {
                title: '待关注',
                render: (_, r) =>
                  flags(r).length
                    ? flags(r).map((v) => (
                        <Tag
                          key={v}
                          color={
                            v === '已逾期' || v === '异常'
                              ? 'warning'
                              : 'processing'
                          }
                        >
                          {v === '异常' ? r.issue : v}
                        </Tag>
                      ))
                    : '—',
              },
              {
                title: '操作',
                width: 120,
                fixed: 'right',
                render: (_, r) => (
                  <Button
                    type="link"
                    icon={<SwapOutlined aria-hidden />}
                    onClick={() =>
                      open({
                        name: r.name,
                        version: r.version,
                        title: r.patient + ' · ' + r.template,
                        details: r.worker + ' · ' + r.name,
                        action: r.transfer ? 'cancel' : 'offer',
                      })
                    }
                  >
                    {r.transfer ? '撤回改派' : '改派'}
                  </Button>
                ),
              },
            ]}
          />
        </ProCard>
      )}
      {op && (
        <OperationModal
          op={op}
          close={() => open(undefined)}
          done={() => {
            open(undefined);
            reload();
          }}
        />
      )}
    </Drawer>
  );
}
