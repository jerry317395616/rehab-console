import {
  ArrowLeftOutlined,
  PlusOutlined,
  ReloadOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import {
  ProCard,
  ProForm,
  ProFormDateTimePicker,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Empty,
  Form,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import { ClinicalDrawer, confirmProps } from './ClinicalSurface';
import ui from './Collaboration.module.css';
import { planState } from './PlanControl';
import type { Bound, Plan } from './pathway';

type Scope = Bound & { episode: string; plan: string };
type Target = {
  scope: Scope;
  plan: Plan;
  patientName: string;
  canOpen: boolean;
  revise?: (reason: string) => void;
};
type Meeting = Scope & {
  name: string;
  modified: string;
  title: string;
  status: string;
  patient_name: string;
  company: string;
  plan_title: string;
  revision: number;
  host: string;
  own: boolean;
  confirmed: boolean;
  count: number;
  total: number;
  due_at: string;
  overdue: boolean;
};
type Page = { items: Meeting[]; more: boolean };
type Member = { label: string; role: string; value: string };
type Participant = Omit<Member, 'value'> & {
  seat: number;
  discipline: string;
  me: boolean;
  revision?: number;
  opinion?: { opinion: string; disagreement: string; confirmed_at: string };
};
const results = {
  maintain: '维持方案',
  revise: '建议调整方案',
  reassess: '建议重新评估',
  cancel: '已撤销',
};
type Detail = Meeting & {
  participants: Participant[];
  question: string;
  current: boolean;
  writable: boolean;
  plan_status: string;
  starts_on: string;
  ends_on: string;
  goals: string[];
  items: {
    line: number;
    therapy_type: string;
    sessions: number;
    purpose: string;
    frequency: string;
  }[];
  decision?: {
    result: keyof typeof results;
    note: string;
    resolution?: string;
    at: string;
  };
};
const forms = {
  open: '发起会诊',
  opinion: '确认本人意见',
  conclude: '形成会诊结论',
  cancel: '撤销会诊',
};
type Action = keyof typeof forms;
const required = [{ required: true, whitespace: true, message: '请填写此项' }];
const api = 'plan_consult';
function same(a: Scope, b: Scope) {
  return (
    a.patient === b.patient &&
    a.key === b.key &&
    a.episode === b.episode &&
    a.plan === b.plan
  );
}
function state(row: Meeting) {
  if (row.status === 'Completed') return <Tag color="success">已完成</Tag>;
  if (row.status === 'Cancelled') return <Tag>已撤销</Tag>;
  if (!row.confirmed) return <Tag color="orange">待我反馈</Tag>;
  if (row.count === row.total && row.own)
    return <Tag color="blue">待我总结</Tag>;
  return <Tag color="cyan">讨论中</Tag>;
}
function Identity({ row }: { row: Meeting }) {
  return (
    <div className={ui.note}>
      <div className={ui.bar}>
        <Space wrap>
          <strong>{row.patient_name}</strong>
          <span>{row.patient}</span>
          <span>{row.company}</span>
        </Space>
        {state(row)}
      </div>
      <div>
        本次就诊 {row.key}　·　疗程 {row.episode}
      </div>
      <strong>
        {row.plan_title}　V{row.revision}
      </strong>
    </div>
  );
}

function Invitations({ target }: { target: Target }) {
  const [people, setPeople] = useState<Member[]>([]);
  const [options, choices] = useState<Member[]>([]);
  const [query, search] = useState('');
  const [fail, error] = useState('');
  const [busy, loading] = useState(true);
  const [attempt, retry] = useState(0);
  const [now, clock] = useState('');
  const { patient, key, episode, plan } = target.scope;
  const modified = target.plan.modified;
  useEffect(() => {
    let live = true;
    loading(true);
    error('');
    const id = setTimeout(
      () =>
        get<{ items: Member[]; now: string }>(api, 'candidates', {
          patient,
          key,
          episode,
          plan,
          modified,
          keyword: query.trim(),
        })
          .then((res) => {
            if (live) {
              choices(res.items);
              clock(res.now);
            }
          })
          .catch((e) => {
            if (live) {
              choices([]);
              error(errorMessage(e));
            }
          })
          .finally(() => {
            if (live) loading(false);
          }),
      200,
    );
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [patient, key, episode, plan, modified, query, attempt]);
  return (
    <>
      <div className={ui.pair}>
        <ProFormText
          label="会诊主题"
          name="title"
          rules={required}
          fieldProps={{ maxLength: 100 }}
        />
        <ProFormDateTimePicker
          label="反馈期限（医院时间）"
          name="due_at"
          rules={[{ required: true, message: '请选择反馈期限' }]}
          fieldProps={{ style: { width: '100%' } }}
          extra={now && `当前医院时间 ${now.slice(0, 16)}`}
        />
      </div>
      <ProFormTextArea
        name="question"
        label="需要共同讨论的问题"
        rules={required}
        placeholder="说明需核对的目标、治疗安排或复评问题"
        fieldProps={{ maxLength: 2000, rows: 3 }}
      />
      <Form.Item
        name="invited"
        label="邀请医师或治疗师"
        rules={[
          {
            type: 'array',
            required: true,
            min: 1,
            message: '至少邀请一名成员',
          },
        ]}
        extra="仅可邀请已有本次就诊和相关资料权限的成员。本人作为主持人自动加入。"
      >
        <Select
          mode="multiple"
          placeholder="搜索姓名或账号，最多 10 人"
          maxCount={10}
          loading={busy}
          showSearch={{ filterOption: false, onSearch: search }}
          onChange={(values: string[]) => {
            const pool = [...people, ...options];
            setPeople(
              values
                .map((id) => pool.find((m) => m.value === id))
                .filter((m): m is Member => !!m),
            );
            search('');
          }}
          options={options.map((m) => ({
            value: m.value,
            label: `${m.label} · ${m.role}（${m.value}）`,
          }))}
          notFoundContent={
            busy
              ? '正在查询…'
              : '没有匹配的授权人员，请核对姓名、岗位和就诊权限'
          }
        />
      </Form.Item>
      {fail && (
        <Alert
          type="error"
          title={fail}
          action={<Button onClick={() => retry((n) => n + 1)}>重试</Button>}
        />
      )}
      {people.map((p) => (
        <ProFormText
          key={p.value}
          label={`${p.label} · 协作方向`}
          name={['directions', p.value]}
          rules={required}
          placeholder="填写该成员关注的专业问题"
          fieldProps={{ maxLength: 60 }}
        />
      ))}
    </>
  );
}

function Opinions({ row }: { row: Detail }) {
  return (
    <>
      <ProCard
        variant="outlined"
        size="small"
        title={row.title}
        extra={<Tag>{planState(row.plan_status)}</Tag>}
      >
        <p className={ui.text}>{row.question}</p>
        <div className={ui.bar}>
          <small>主持医师　{row.host}</small>
          <small className={row.overdue ? ui.warn : ''}>
            {row.overdue ? '已逾期 · ' : ''}反馈期限 {row.due_at.slice(0, 16)}
          </small>
        </div>
        <div className={ui.note}>
          <strong>
            方案摘要　{row.starts_on} 至 {row.ends_on}
          </strong>
          <div>目标　{row.goals.join('、') || '—'}</div>
          {row.items.map((item) => (
            <div key={item.line}>
              {item.therapy_type} · {item.sessions} 次 · {item.frequency} ·{' '}
              {item.purpose}
            </div>
          ))}
        </div>
      </ProCard>
      <div className={ui.bar}>
        <strong>成员意见</strong>
        <span>
          已确认 {row.count} / {row.total} 人
        </span>
      </div>
      {row.participants.map((p) => (
        <ProCard key={p.seat} size="small" variant="outlined">
          <div className={ui.bar}>
            <Space wrap>
              <strong>
                {p.label}
                {p.me ? '（我）' : ''}
              </strong>
              <Tag>{p.role}</Tag>
              <span>{p.discipline}</span>
            </Space>
            <small>
              {p.opinion
                ? `已确认 V${p.revision} · ${p.opinion.confirmed_at.slice(0, 16)}`
                : row.status === 'In Progress'
                  ? '待反馈'
                  : '未反馈'}
            </small>
          </div>
          {p.opinion && (
            <div className={ui.text}>
              {p.opinion.opinion}
              {p.opinion.disagreement && (
                <div className={ui.warn}>分歧　{p.opinion.disagreement}</div>
              )}
            </div>
          )}
        </ProCard>
      ))}
    </>
  );
}

function Workspace({ target, close }: { target?: Target; close: () => void }) {
  const [list, setList] = useState<Page>();
  const [selected, pick] = useState<Meeting>();
  const [row, read] = useState<Detail>();
  const [offset, turn] = useState(0);
  const [tick, reload] = useState(0);
  const [action, edit] = useState<Action>();
  const [failure, fail] = useState('');
  const [saving, save] = useState(false);
  const busy = useRef(false);
  const retry = useRef<{ body: string; id: string } | undefined>(undefined);
  const { message, modal } = App.useApp();
  const { plan, patient, key, episode } = target?.scope ?? {};
  const canOpen = target?.canOpen;
  const first = useRef(true);
  useEffect(() => {
    let live = true;
    fail('');
    read(undefined);
    setList(undefined);
    const task = selected
      ? get<Detail>(api, 'detail', { name: selected.name }).then((value) => {
          if (!live) return;
          if (
            value.name !== selected.name ||
            !same(selected, value) ||
            !value.participants.some((p) => p.me)
          )
            throw Error();
          read(value);
        })
      : get<Page>(api, 'inbox', { plan, offset }).then((value) => {
          if (!live) return;
          if (
            plan &&
            value.items.some(
              (v) =>
                v.plan !== plan ||
                v.episode !== episode ||
                v.patient !== patient ||
                v.key !== key,
            )
          )
            throw Error();
          setList(value);
          if (first.current && canOpen && !value.items.length && !value.more)
            edit('open');
          first.current = false;
        });
    task.catch((e) => {
      if (live)
        fail(
          errorMessage(e, '当前账号无权查看该会诊，请核对本次就诊与资料权限。'),
        );
    });
    return () => {
      live = false;
    };
  }, [selected, offset, plan, tick, patient, key, episode, canOpen]);
  const back = () => {
    if (busy.current) return;
    edit(undefined);
    fail('');
    retry.current = undefined;
  };
  const stop = (exit: boolean) => {
    if (busy.current) return;
    const leave = () => {
      back();
      if (exit) close();
    };
    if (action)
      modal.confirm({
        ...confirmProps,
        title: '放弃本次尚未提交的内容？',
        okText: '放弃编辑',
        cancelText: '继续填写',
        onOk: leave,
      });
    else leave();
  };
  const send = async (values: Record<string, unknown>) => {
    if (!action || busy.current) return;
    const payload =
      action === 'open' && target
        ? {
            ...target.scope,
            action,
            modified: target.plan.modified,
            title: values.title,
            question: values.question,
            due_at: values.due_at,
            members: (values.invited as string[]).map((user) => ({
              user,
              discipline: (values.directions as Record<string, string>)[user],
            })),
            confirmed: values.confirmed,
          }
        : row
          ? {
              patient: row.patient,
              key: row.key,
              episode: row.episode,
              plan: row.plan,
              name: row.name,
              modified: row.modified,
              action,
              ...values,
            }
          : null;
    if (!payload) return;
    busy.current = true;
    save(true);
    fail('');
    try {
      const body = JSON.stringify(payload);
      if (retry.current?.body !== body)
        retry.current = { body, id: crypto.randomUUID() };
      const result = await post<{ name: string }>(api, 'change', {
        ...payload,
        request: retry.current.id,
      });
      if (!result.name || (row && row.name !== result.name)) throw Error();
      message.success(
        action === 'open'
          ? '已发起会诊，成员可在「我的会诊」中查看。'
          : '本次会诊记录已保存',
      );
      edit(undefined);
      retry.current = undefined;
      if (row) reload((t) => t + 1);
      else {
        turn(0);
        reload((t) => t + 1);
      }
    } catch (e) {
      fail(errorMessage(e, '会诊授权已变化，请核对当前岗位和就诊权限。'));
    } finally {
      busy.current = false;
      save(false);
    }
  };
  const refresh = () => reload((n) => n + 1);
  const mine = row?.participants.find((p) => p.me)?.opinion;
  const disputed = row?.participants.some((p) => p.opinion?.disagreement);
  const active = !!row?.writable && row.current;
  const decision = row?.decision;
  const update = target?.revise;
  const revise =
    decision?.result === 'revise' && row?.current && row.own && update;
  const footer = action ? (
    <Space wrap className={ui.right}>
      <Button disabled={saving} onClick={() => stop(false)}>
        返回
      </Button>
      <Button
        type="primary"
        danger={action === 'cancel'}
        loading={saving}
        htmlType="submit"
        form="plan-consult"
      >
        {forms[action]}
      </Button>
    </Space>
  ) : row ? (
    <div className={ui.bar}>
      <Button
        onClick={() => pick(undefined)}
        icon={<ArrowLeftOutlined aria-hidden />}
      >
        会诊列表
      </Button>
      <Space wrap>
        {row.writable && row.own && (
          <Button danger onClick={() => edit('cancel')}>
            撤销会诊
          </Button>
        )}
        {active && (
          <Button
            type={row.confirmed ? 'default' : 'primary'}
            onClick={() => edit('opinion')}
          >
            {row.confirmed ? '修订本人意见' : '填写本人意见'}
          </Button>
        )}
        {active && row.own && row.total === row.count && (
          <Button type="primary" onClick={() => edit('conclude')}>
            形成结论
          </Button>
        )}
        {revise && (
          <Button
            type="primary"
            onClick={() => {
              close();
              revise(`会诊 ${row.name} · ${decision.note}`.slice(0, 2000));
            }}
          >
            按会诊意见调整
          </Button>
        )}
      </Space>
    </div>
  ) : (
    <Space wrap>
      {selected ? (
        <Button onClick={() => pick(undefined)}>返回列表</Button>
      ) : (
        <>
          {(offset > 0 || list?.more) && (
            <>
              <Button disabled={!offset} onClick={() => turn(offset - 20)}>
                上一页
              </Button>
              <Button disabled={!list?.more} onClick={() => turn(offset + 20)}>
                下一页
              </Button>
            </>
          )}
          {target?.canOpen &&
            list &&
            !list.items.some((r) => r.status === 'In Progress') &&
            offset === 0 && (
              <Button
                type="primary"
                icon={<PlusOutlined aria-hidden />}
                onClick={() => edit('open')}
              >
                发起会诊
              </Button>
            )}
        </>
      )}
    </Space>
  );
  return (
    <ClinicalDrawer
      kind="team"
      title={
        action
          ? forms[action]
          : row
            ? '会诊详情'
            : target
              ? '方案会诊'
              : '我的会诊'
      }
      open
      size="min(810px, 100vw)"
      onClose={() => stop(true)}
      closable={!saving}
      mask={{ closable: false }}
      footer={footer}
      extra={
        !action && (
          <Button
            icon={<ReloadOutlined aria-hidden />}
            type="text"
            onClick={refresh}
          >
            刷新
          </Button>
        )
      }
    >
      <div className={ui.stack}>
        {row ? (
          <Identity row={row} />
        ) : (
          target && (
            <div className={ui.note}>
              <Space wrap>
                <strong>{target.patientName}</strong>
                <span>患者编号 {target.scope.patient}</span>
                <span>本次就诊 {target.scope.key}</span>
              </Space>
              <div>
                {target.plan.title}　V{target.plan.revision}　·　
                {target.scope.episode}
              </div>
            </div>
          )
        )}
        {failure && (
          <Alert
            type="error"
            showIcon
            title={failure}
            description={
              action
                ? '填写内容已保留。若记录已变更，请返回列表重新核对。'
                : undefined
            }
            action={!action && <Button onClick={refresh}>重试</Button>}
          />
        )}
        {!action && !row && !list && !failure && <Spin />}
        {list && !action && (
          <>
            <div className={ui.bar}>
              <b>{target ? '本版会诊记录' : '我主持或参与的会诊'}</b>
              <small>按最近更新排序</small>
            </div>
            {!list.items.length && (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="暂无可查看的会诊"
              />
            )}
            {list.items.map((item) => (
              <ProCard key={item.name} variant="outlined" size="small">
                <div className={ui.bar}>
                  <Space wrap>
                    {state(item)}
                    <strong>{item.title}</strong>
                  </Space>
                  <Button type="link" onClick={() => pick(item)}>
                    查看会诊
                  </Button>
                </div>
                <div>
                  {item.patient_name}　{item.patient}　·　{item.plan_title} V
                  {item.revision}
                </div>
                <div className={ui.bar}>
                  <small>
                    主持 {item.host}　·　已反馈 {item.count}/{item.total}
                  </small>
                  <small className={item.overdue ? ui.warn : ''}>
                    {item.overdue ? '已逾期 · ' : ''}反馈期限{' '}
                    {item.due_at.slice(0, 16)}
                  </small>
                </div>
              </ProCard>
            ))}
          </>
        )}
        {row && !action && (
          <>
            {!row.current && row.status === 'In Progress' && (
              <Alert
                type="warning"
                showIcon
                title="原方案已变更，不能继续提交意见或结论。"
                description="请主持医师撤销本次讨论，按最新方案重新发起。"
              />
            )}
            {!row.writable && row.status === 'In Progress' && (
              <Alert type="info" title="本次就诊或疗程当前只可查阅。" />
            )}
            {decision && (
              <Alert
                type={decision.result === 'cancel' ? 'warning' : 'success'}
                showIcon
                title={results[decision.result]}
                description={
                  <div className={ui.text}>
                    {decision.note}
                    {decision.resolution && (
                      <div>分歧处理　{decision.resolution}</div>
                    )}
                    <small>
                      {decision.at.slice(0, 16)} · 会诊不改变方案、医嘱或预约
                    </small>
                  </div>
                }
              />
            )}
            <Opinions row={row} />
          </>
        )}
        {action && (
          <ProCard variant="outlined" size="small">
            <ProForm
              key={action}
              id="plan-consult"
              submitter={false}
              onFinish={send}
              disabled={saving}
              initialValues={
                action === 'opinion'
                  ? { opinion: mine?.opinion, disagreement: mine?.disagreement }
                  : {}
              }
            >
              {action === 'open' && target && <Invitations target={target} />}
              {row && action === 'opinion' && (
                <>
                  <p className={ui.text}>
                    <strong>{row.title}</strong>　{row.question}
                  </p>
                  <ProFormTextArea
                    label="本人专业意见"
                    name="opinion"
                    rules={required}
                    fieldProps={{ rows: 4, maxLength: 2000 }}
                  />
                  <ProFormTextArea
                    label="分歧与待协调事项"
                    name="disagreement"
                    fieldProps={{ rows: 2, maxLength: 2000 }}
                    placeholder="没有分歧可留空"
                  />
                </>
              )}
              {row && action === 'conclude' && (
                <>
                  {row.participants.map((p) => (
                    <div key={p.seat} className={ui.note}>
                      <strong>
                        {p.label} · {p.discipline}
                      </strong>
                      　{p.opinion?.opinion}
                      {p.opinion?.disagreement && (
                        <div className={ui.warn}>
                          分歧　{p.opinion.disagreement}
                        </div>
                      )}
                    </div>
                  ))}
                  <ProFormSelect
                    label="会诊建议"
                    name="result"
                    options={Object.entries(results)
                      .filter(([v]) => v !== 'cancel')
                      .map(([value, label]) => ({ value, label }))}
                    rules={[{ required: true, message: '请选择建议' }]}
                  />
                  <ProFormTextArea
                    name="resolution"
                    label="分歧处理"
                    rules={disputed ? required : []}
                    fieldProps={{ maxLength: 2000, rows: 2 }}
                  />
                </>
              )}
              {(action === 'cancel' || action === 'conclude') && (
                <ProFormTextArea
                  name="note"
                  label={action === 'cancel' ? '撤销原因' : '会诊结论'}
                  rules={required}
                  fieldProps={{ maxLength: 2000, rows: 3 }}
                />
              )}
              <Form.Item
                name="confirmed"
                valuePropName="checked"
                rules={[
                  {
                    validator: (_, value) =>
                      value
                        ? Promise.resolve()
                        : Promise.reject(Error('请先核对并勾选确认')),
                  },
                ]}
              >
                <Checkbox>
                  已核对患者、就诊与方案版本，确认{forms[action]}
                  。本操作不替代方案复核，不修改医嘱或预约。
                </Checkbox>
              </Form.Item>
            </ProForm>
          </ProCard>
        )}
      </div>
    </ClinicalDrawer>
  );
}

export default function PlanConsult({
  target,
  disabled,
  compact = false,
}: {
  compact?: boolean;
  target?: Target;
  disabled?: boolean;
}) {
  const [open, show] = useState(false);
  return (
    <>
      <Button
        type={target ? 'default' : 'text'}
        size={target ? 'small' : 'middle'}
        disabled={disabled}
        aria-label={target ? '方案会诊' : '我的会诊'}
        autoInsertSpace={false}
        icon={compact ? undefined : <TeamOutlined aria-hidden />}
        onClick={() => show(true)}
      >
        {target ? '方案会诊' : compact ? '会诊' : '我的会诊'}
      </Button>
      {open && (
        <Workspace
          key={target?.scope.plan}
          target={target}
          close={() => show(false)}
        />
      )}
    </>
  );
}
