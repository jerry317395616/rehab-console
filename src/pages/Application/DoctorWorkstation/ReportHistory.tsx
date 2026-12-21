import { AuditOutlined, HistoryOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import ui from '../Evaluation.module.css';
import {
  type Content,
  diagnosisText,
  type Problem,
  type ReportState,
  type Result,
} from './initial';
import type { Choice } from './service';

const api = 'assessment_amendments';
const outcomes = { approve: '已通过', return: '已退回', withdraw: '已撤回' };
type Decision = keyof typeof outcomes;
type Review = {
  name: string;
  number: string;
  at: string;
  reason: string;
  proposed: Content;
  patient: string;
  key: string;
  rows: Result[];
  report: Content;
  version: string;
  actor: string;
};
type History = {
  versions: {
    number: string;
    at: string;
    actor: string;
    confirmed: boolean;
    report: Content;
    stale: boolean;
    reason?: string;
    opinion?: string;
    previous?: string;
  }[];
  requests: {
    name: string;
    number: string;
    reason: string;
    reviewer: string;
    current: boolean;
    proposed: Content;
    decision?: { decision: Decision; opinion: string };
  }[];
};
export const detail = (p: Problem) =>
  [
    p.rehab_diagnosis && '康复诊断　' + diagnosisText(p),
    p.domain,
    p.severity,
    p.priority && p.priority + '优先',
    p.demand && '诉求　' + p.demand,
    p.followup && '跟踪　' + p.followup,
  ]
    .filter(Boolean)
    .join(' · ');
function Text({ value }: { value: Content }) {
  return (
    <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      <p>
        <b>综合评定结论</b>　{value.conclusion || '—'}
      </p>
      {value.problems.map((p, i) => (
        <div key={p.source + String(i)} className={ui.line}>
          <b>
            {p.selected ? '☑' : '□'} {p.title}
          </b>
          　{p.source}
          <div>{p.observation}</div>
          {detail(p)}
        </div>
      ))}
      <p>患者诉求　{value.request || '—'}</p>
      <p>康复建议　{value.recommendations || '—'}</p>
      <p>风险与注意事项　{value.precautions || '—'}</p>
    </div>
  );
}
function useRead<T>(method: string, patient = '', key = '', keyword = '') {
  const [data, set] = useState<T>();
  const [error, fail] = useState('');
  const [tick, next] = useState(0);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail('');
    const timer = setTimeout(
      () =>
        get<T>(
          api,
          method,
          patient ? { patient, key, ...(keyword ? { keyword } : {}) } : {},
        ).then(
          (v) => {
            if (live) set(v);
          },
          (e) => {
            if (live) fail(errorMessage(e));
          },
        ),
      keyword ? 280 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [method, patient, key, keyword, tick]);
  return { data, error, reload: () => next((n) => n + 1) };
}
export function Changes({
  state,
  refresh,
  disabled,
}: {
  state: ReportState;
  refresh: () => void;
  disabled: boolean;
}) {
  const [open, show] = useState(false);
  return (
    <>
      <Button
        icon={<HistoryOutlined aria-hidden />}
        disabled={disabled}
        onClick={() => show(true)}
      >
        版本记录
      </Button>
      {open && (
        <HistoryDrawer
          state={state}
          close={() => show(false)}
          refresh={refresh}
        />
      )}
    </>
  );
}
function HistoryDrawer({
  state,
  close,
  refresh,
}: {
  state: ReportState;
  close: () => void;
  refresh: () => void;
}) {
  const { data, error, reload } = useRead<History>(
    'history',
    state.patient,
    state.key,
  );
  return (
    <Drawer
      open
      title="综合评定版本记录"
      size={640}
      onClose={close}
      extra={<Button onClick={reload}>刷新</Button>}
    >
      <p>
        患者编号 {state.patient}　就诊 {state.key.slice(3)}
      </p>
      {error ? (
        <Alert type="error" title={error} />
      ) : !data ? (
        <Spin />
      ) : !data.versions.length ? (
        <Empty description="暂无可查版本" />
      ) : null}
      <Space orientation="vertical" style={{ width: '100%' }}>
        {data?.requests.map((r) => (
          <ProCard
            key={r.name}
            title={'更正申请 · ' + r.number}
            headerBordered
            extra={
              <Tag>
                {r.decision
                  ? outcomes[r.decision.decision]
                  : r.current
                    ? '待审核'
                    : '来源已变化'}
              </Tag>
            }
          >
            审核人　{r.reviewer}
            <p>更正原因　{r.reason}</p>
            <details>
              <summary>查看拟更正内容</summary>
              <Text value={r.proposed} />
            </details>
            {r.decision ? (
              <p>办理意见　{r.decision.opinion}</p>
            ) : (
              r.current && (
                <DecisionForm
                  name={r.name}
                  version={state.version}
                  withdraw
                  finished={() => {
                    close();
                    refresh();
                  }}
                />
              )
            )}
          </ProCard>
        ))}
        {data?.versions.map((v) => (
          <ProCard
            key={v.number}
            headerBordered
            title={v.number}
            extra={
              <Tag color={v.number === state.number ? 'cyan' : undefined}>
                {v.number === state.number ? '当前版本 · ' : ''}
                {v.confirmed ? '已确认' : '草稿'}
                {v.stale ? ' · 来源已变化' : ''}
              </Tag>
            }
          >
            <small>
              {v.at.slice(0, 19)}　{v.actor}
            </small>
            {v.previous && (
              <p>
                原版本 {v.previous}　{v.reason}　审核意见　{v.opinion}
              </p>
            )}
            <details>
              <summary>查看评定内容</summary>
              <Text value={v.report} />
            </details>
          </ProCard>
        ))}
      </Space>
    </Drawer>
  );
}
export function Propose({
  state,
  content,
  close,
  done,
}: {
  state: ReportState;
  content: Content;
  close: () => void;
  done: () => void;
}) {
  const [keyword, search] = useState('');
  const { data, error } = useRead<Choice[]>(
    'reviewers',
    state.patient,
    state.key,
    keyword,
  );
  const [busy, set] = useState(false);
  const [failure, fail] = useState('');
  const [form] = Form.useForm();
  const send = async (v: { reviewer: string; reason: string }) => {
    if (busy) return;
    set(true);
    fail('');
    try {
      await post(api, 'propose', {
        ...v,
        key: state.key,
        patient: state.patient,
        version: state.version,
        report: content,
        request_id: crypto.randomUUID(),
      });
      done();
    } catch (e) {
      fail(errorMessage(e));
      set(false);
    }
  };
  return (
    <Modal
      open
      title="申请更正综合评定"
      onCancel={close}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: false }}
      cancelButtonProps={{ disabled: busy }}
      onOk={() => form.submit()}
      cancelText="取消"
      okText="提交审核"
      confirmLoading={busy}
    >
      <Alert
        type="info"
        showIcon
        title={'患者 ' + state.patient + ' · 原版本 ' + state.number}
        description="审核通过后生成新版本。已建立的康复目标、已保存病历与原始评分保持原样，请另行核对。"
      />
      <Form form={form} layout="vertical" disabled={busy} onFinish={send}>
        <Form.Item
          name="reviewer"
          label="独立审核医师"
          rules={[{ required: true }]}
          extra={
            data && !data.length
              ? '未找到有专项审核权限且能读取本次就诊及全部来源的其他医师。'
              : undefined
          }
        >
          <Select
            options={data}
            showSearch={{ filterOption: false, onSearch: search }}
            loading={!data && !error}
            aria-label="独立审核医师"
            placeholder="搜索审核医师"
          />
        </Form.Item>
        <Form.Item
          name="reason"
          label="更正原因"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input.TextArea rows={3} showCount maxLength={1000} />
        </Form.Item>
      </Form>
      {(error || failure) && <Alert type="error" title={error || failure} />}
    </Modal>
  );
}
function DecisionForm({
  name,
  version,
  withdraw,
  finished,
}: {
  name: string;
  version: string;
  withdraw?: boolean;
  finished: () => void;
}) {
  const [opinion, edit] = useState('');
  const [busy, set] = useState(false);
  const [error, fail] = useState('');
  const { message } = App.useApp();
  const decide = async (decision: Decision) => {
    if (busy || !opinion.trim()) return;
    set(true);
    fail('');
    try {
      await post(api, 'decide', {
        name,
        version,
        decision,
        opinion,
        request_id: crypto.randomUUID(),
      });
      message.success('更正申请' + outcomes[decision]);
      finished();
    } catch (e) {
      fail(errorMessage(e));
      set(false);
    }
  };
  const options: Decision[] = withdraw ? ['withdraw'] : ['return', 'approve'];
  return (
    <Space orientation="vertical" style={{ width: '100%', marginTop: 12 }}>
      <Input.TextArea
        placeholder={withdraw ? '撤回原因' : '审核意见（必填）'}
        maxLength={1000}
        value={opinion}
        onChange={(e) => edit(e.target.value)}
        disabled={busy}
      />
      {error && <Alert type="error" title={error} />}
      <Space>
        {options.map((v) => (
          <Popconfirm
            key={v}
            title={
              v === 'approve'
                ? '已核对更正内容，确认生成新版本？'
                : v === 'return'
                  ? '确认退回本次更正？'
                  : '确认撤回本次申请？'
            }
            onConfirm={() => decide(v)}
            disabled={busy || !opinion.trim()}
          >
            <Button
              type={v === 'approve' ? 'primary' : 'default'}
              disabled={busy || !opinion.trim()}
            >
              {v === 'approve'
                ? '审核通过'
                : v === 'return'
                  ? '退回'
                  : '撤回申请'}
            </Button>
          </Popconfirm>
        ))}
      </Space>
    </Space>
  );
}
export function ReviewInbox({ disabled }: { disabled: boolean }) {
  const [open, show] = useState(false);
  return (
    <>
      <Button
        type="text"
        disabled={disabled}
        icon={<AuditOutlined aria-hidden />}
        onClick={() => show(true)}
      >
        评定更正审核
      </Button>
      {open && <ReviewList close={() => show(false)} />}
    </>
  );
}
function ReviewList({ close }: { close: () => void }) {
  const { data, error, reload } = useRead<Review[]>('inbox');
  return (
    <Drawer
      open
      size="min(1080px,100vw)"
      title="综合评定更正审核"
      onClose={close}
      extra={<Button onClick={reload}>刷新</Button>}
    >
      {error ? (
        <Alert type="error" title={error} />
      ) : !data ? (
        <Spin />
      ) : !data.length ? (
        <Empty description="暂无本人可审核的申请" />
      ) : null}
      {data?.map((r) => (
        <ProCard
          key={r.name}
          title={'患者 ' + r.patient + ' · 就诊 ' + r.key.slice(3)}
          subTitle={r.number}
          headerBordered
        >
          <p>
            {r.actor}　{r.at.slice(0, 16)}　更正原因　{r.reason}
          </p>
          {r.rows.map((s) => (
            <details key={s.name}>
              <summary>
                {s.title} · {s.total_score} 分 · {s.name}
              </summary>
              <p>{s.conclusion}</p>
              <p>{s.recommendations}</p>
            </details>
          ))}
          <div className={ui.compare}>
            <section>
              <b>原评定</b>
              <Text value={r.report} />
            </section>
            <section>
              <b>拟更正</b>
              <Text value={r.proposed} />
            </section>
          </div>
          <DecisionForm name={r.name} version={r.version} finished={reload} />
        </ProCard>
      ))}
    </Drawer>
  );
}
