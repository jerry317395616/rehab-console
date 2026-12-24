import { ProCard, ProForm, ProFormTextArea } from '@ant-design/pro-components';
import { Alert, App, Button, Empty, Select, Space, Tag } from 'antd';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import {
  CompletionChecks,
  canConfirm,
} from '../PatientVisits/CompletionChecks';
import * as V from '../PatientVisits/service';
import { ExecutionProgress, execution, type ListedOrder } from './OrderTables';
import styles from './Pathway.module.css';
import * as P from './pathway';
import { taskLabels, useOrderTrace } from './useOrderTrace';

function section<T>(
  title: string,
  rows: T[] | null,
  render: (r: T) => ReactNode,
  summary?: ReactNode,
) {
  return (
    <ProCard variant="outlined" title={title}>
      {rows === null && summary ? (
        <Space orientation="vertical" size={4}>
          {summary}
          <span className={styles.meta}>
            仅展示本次医嘱进度，明细需另行授权。
          </span>
        </Space>
      ) : rows === null ? (
        <Alert
          type="warning"
          showIcon
          title="相关记录暂不可读取，请核对权限及来源。"
          description={
            title === '责任分派'
              ? '请核对治疗分派的查看权限和科室范围。'
              : title === '预约与治疗任务'
                ? '请核对该医嘱下治疗任务的可见范围，不能据此判断是否已预约。'
                : '请核对已提交治疗记录的读取权限。'
          }
        />
      ) : rows.length ? (
        <div className={styles.list}>{rows.map(render)}</div>
      ) : (
        <div className={styles.meta}>暂无可见记录</div>
      )}
    </ProCard>
  );
}
export function Details({
  actions,
  row,
}: {
  actions: Pick<P.Actions, 'bound'>;
  row: Pick<ListedOrder, 'name'>;
}) {
  const { detail, error, retry } = useOrderTrace(actions.bound, row.name);
  if (error)
    return (
      <Alert
        type="warning"
        title={error}
        action={<Button onClick={retry}>重试</Button>}
      />
    );
  if (!detail) return <ProCard loading />;
  return (
    <>
      {section(
        '责任分派',
        detail.assignments,
        (r) => (
          <div key={r.name}>
            <Tag color={r.active ? 'success' : 'default'}>
              {r.active ? '当前生效' : r.action}
            </Tag>
            {r.therapist || '—'} · {r.team || '—'}{' '}
            <div className={styles.meta}>{r.effective.slice(0, 16)} 生效</div>
          </div>
        ),
        detail.summary?.assignment,
      )}
      {section(
        '预约与治疗任务',
        detail.tasks,
        (r) => (
          <div key={r.name}>
            <Tag>{taskLabels[r.status] || r.status}</Tag>
            {r.starts.slice(0, 16)} 至 {r.ends.slice(0, 16)}
            <div className={styles.meta}>
              {r.therapist} · {r.name}
            </div>
          </div>
        ),
        detail.summary ? (
          <Space wrap>
            <span>已预约 {detail.summary.booked} 次</span>
            {detail.summary.overdue > 0 && (
              <Tag color="warning">
                {detail.summary.overdue} 次已过预约时段，待核对
              </Tag>
            )}
            {detail.summary.next_start && (
              <span>下次预约 {detail.summary.next_start.slice(0, 16)}</span>
            )}
          </Space>
        ) : null,
      )}
      {section(
        '已提交的治疗记录',
        detail.sessions,
        (r) => (
          <div key={r.name}>
            <strong>{r.title}</strong>
            <p>{r.body}</p>
          </div>
        ),
        detail.summary ? `已提交 ${detail.summary.submitted} 次` : null,
      )}
    </>
  );
}
export function Tracking({
  actions,
  orders,
  onOpen,
}: {
  actions: P.Actions;
  orders: ListedOrder[];
  onOpen: (row: ListedOrder) => void;
}) {
  const [name, choose] = useState(
    () =>
      orders.find(
        (o) => o.status === 'Authorized' && o.stop_state !== 'Stopped',
      )?.name || orders[0]?.name,
  );
  const row = orders.find((r) => r.name === name);
  const { data } = actions;
  const actual = data.orders.find((o) => o.name === name);
  const rights = data.plan_rights?.map(
    (r) => ({ read: '读取', submit: '提交', create: '新建' })[r] || r,
  );
  if (!row) return <Empty description="本次就诊暂无可跟踪的康复医嘱" />;
  return (
    <>
      <Select
        aria-label="选择跟踪医嘱"
        showSearch={{ optionFilterProp: 'label' }}
        value={name}
        onChange={choose}
        options={orders.map((r) => ({
          value: r.name,
          label: `${r.summary?.therapy_type || r.title} · ${r.name}`,
        }))}
      />
      <section className={styles.entry}>
        <div className={styles.heading}>
          <strong>{row.summary?.therapy_type || row.title}</strong>
          {execution(row)}
          <Button type="link" onClick={() => onOpen(row)}>
            医嘱详情
          </Button>
        </div>
        {row.stop_at && <span>停止生效时间（医院时间）　{row.stop_at}</span>}
        <ExecutionProgress row={row} />
        <div className={styles.heading}>
          <span>执行计划　{actual?.plans?.join('、') || '未见可读计划'}</span>
          <Button onClick={() => actions.jump('course')}>疗程与执行计划</Button>
        </div>
        {data.editable &&
          !rights?.length &&
          actual?.plans?.length === 0 &&
          (!actual.episode || actual.episode === data.focus) &&
          row.status === 'Authorized' &&
          row.stop_state !== 'Stopped' &&
          row.execution_stage !== 'Completed' && (
            <Alert
              type="warning"
              showIcon
              title="待生成执行计划"
              description="治疗方案生效后，仍需在「疗程与执行计划」中核对本条医嘱并生成治疗计划，供治疗师提交治疗记录。"
            />
          )}
        {actual?.episode && actual.episode !== data.focus && (
          <div>该医嘱关联其他疗程，请切换疗程核对。</div>
        )}
        {rights?.length && row.stop_state !== 'Stopped' ? (
          <Alert
            type="info"
            title={`生成执行计划还需 Therapy Plan 的${rights.join('、')}权限，请联系医院管理员。`}
          />
        ) : null}
      </section>
      <Details actions={actions} key={name} row={row} />
    </>
  );
}
export function Closure({ actions }: { actions: P.Actions }) {
  const { data, jump, panel } = actions;
  const { course, summary, linked } = P.status(data);
  if (!course)
    return (
      <Alert
        type="info"
        title="需要先选择本次就诊的康复疗程。"
        action={<Button onClick={() => jump('course')}>查看疗程</Button>}
      />
    );
  const unlinked = data.orders.filter(
    (o) => !o.episode && o.stop_state !== 'Stopped',
  );
  const waiting = data.reports?.filter((r) => r.status !== 'Completed');
  const closed = course.status === 'Closed';
  const final = !!data.reports?.some(
    (r) => r.stage === 'Final' && r.status === 'Completed',
  );
  return (
    <>
      <Alert
        type={closed ? 'success' : 'info'}
        title={closed ? '本疗程已结案' : '请核对当前疗程与本次就诊的相关记录'}
        description={
          closed
            ? '可查看结案与续建安排，或继续办理接诊和随访。'
            : '以下为可见记录，结案条件以提交前的服务端核对为准。'
        }
      />
      <div className={styles.list}>
        <div className={styles.heading}>
          <span>
            终期评估　
            {!data.reports || !data.closure
              ? '待核对'
              : linked
                ? '已关联本疗程'
                : final
                  ? '已完成，待核对关联'
                  : '未见已完成的终评'}
          </span>
          <Space wrap>
            <Button onClick={() => panel('Final')}>查看终评</Button>
            <Button onClick={() => jump('compare')}>关联与对照评估</Button>
          </Space>
        </div>
        <div className={styles.heading}>
          <span>
            康复目标（最近评价）　{data.goals.filter((g) => g.outcome).length} /{' '}
            {data.goals.length} 项已评价
          </span>
          <Button onClick={() => panel('plans')}>核对方案</Button>
        </div>
        <div className={styles.heading}>
          <span>
            本次就诊　{unlinked.length} 条医嘱未关联疗程
            {waiting && ` · ${waiting.length} 项评估未完成`}
          </span>
          <Button onClick={() => jump('course')}>核对疗程</Button>
        </div>
        <div className={styles.heading}>
          <span>
            康复小结　
            {!data.closure ? '待核对' : summary ? '已归档' : '未见已归档小结'}
          </span>
          <Button onClick={() => jump('summary')}>查看与书写小结</Button>
        </div>
      </div>
      <div className={styles.footer}>
        <Button
          type={closed ? 'default' : 'primary'}
          onClick={() => jump('close')}
        >
          {closed ? '查看结案' : '进入结案核对'}
        </Button>
        <Button
          type={closed ? 'primary' : 'default'}
          onClick={() => panel('completion')}
        >
          接诊与随访
        </Button>
      </div>
    </>
  );
}
export function Completion({
  actions,
  visit,
  pending,
  complete,
}: {
  actions: P.Actions;
  visit: V.Row;
  pending: boolean;
  complete: () => void;
}) {
  const { jump, data, activity, onActivity } = actions;
  const { message } = App.useApp();
  const { summary, course } = P.status(data);
  const [preview, setPreview] = useState<V.Preview & { id: string }>();
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [finished, setFinished] = useState(false);
  const writing = useRef(false);
  const busy = activity === 'saving';
  async function perform(fn: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    onActivity('saving');
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
      onActivity('dirty');
    } finally {
      writing.current = false;
    }
  }
  const confirm = (intent: V.Preview & { id: string }) =>
    perform(async () => {
      let receipt: { key?: string } | undefined;
      if (!uncertain) {
        try {
          receipt = await V.confirmAction(intent.token, reviewed);
        } catch {
          setUncertain(true);
        }
      }
      if (!receipt) receipt = await V.receipt(intent.id);
      if (!receipt.key && intent.checks) {
        setUncertain(false);
        setPreview(undefined);
        setReviewed(false);
        setError(
          '未查到本次完成回执。请刷新接诊状态并重新预览，核对最新病历。',
        );
        onActivity('dirty');
        return;
      }
      if (receipt.key !== visit.key) {
        setUncertain(true);
        onActivity('dirty');
        setError(
          '尚未核实完成回执。请核查原请求或刷新就诊状态，请勿重复提交。',
        );
        return;
      }
      setFinished(true);
      onActivity('idle');
      message.success('接诊已完成');
      complete();
    });
  if (visit.kind === 'inpatient')
    return (
      <Alert
        type="info"
        showIcon
        title="住院随访交接"
        description={
          visit.status === 'Discharged'
            ? '请核对出院记录、随访模板和负责人。'
            : '当前住院记录尚未确认出院。完成原生出院登记并填写出院时间后，可建立随访草稿。'
        }
        action={
          visit.status === 'Discharged' && (
            <Button onClick={() => jump(course ? 'handoff' : 'course')}>
              {course ? '进入随访交接' : '查看疗程'}
            </Button>
          )
        }
      />
    );
  return (
    <>
      <ProCard variant="outlined" title="门诊后续安排">
        <p>{summary?.followup || '请在疗程小结中记录后续安排与随访交接。'}</p>
        <Space wrap>
          <Button
            disabled={busy}
            onClick={() => jump(course ? 'summary' : 'course')}
          >
            {course ? '查看疗程小结' : '查看疗程'}
          </Button>
          {course?.status === 'Closed' && (
            <Button
              type="primary"
              disabled={busy}
              onClick={() => jump('handoff')}
            >
              门诊随访计划
            </Button>
          )}
          <Button disabled={busy} onClick={() => actions.panel('closure')}>
            核对结案
          </Button>
        </Space>
      </ProCard>
      {finished || visit.docstatus === 1 ? (
        <Alert type="success" title="接诊已完成" />
      ) : !visit.can_complete || pending ? (
        <Alert
          type="warning"
          showIcon
          title={
            pending
              ? '待开清单尚未处理，请先返回医嘱页核对。'
              : visit.completion_blocker ||
                visit.limitation ||
                '就诊状态或账号权限不允许完成接诊，请联系医院管理员核对。'
          }
        />
      ) : (
        <ProCard variant="outlined" title="完成门诊接诊">
          {data.chart?.drafts ||
          data.plans.some(
            (p) => p.status === 'Pending Review' || p.status === 'Draft',
          ) ? (
            <Alert
              showIcon
              type="warning"
              title="仍有病历草稿或未生效方案，请先核对。完成后可能无法继续编辑。"
            />
          ) : null}
          <ProForm
            submitter={false}
            disabled={busy || !!preview}
            onValuesChange={() => onActivity('dirty')}
            onFinish={async ({ reason }) => {
              await perform(async () => {
                const id = crypto.randomUUID();
                const value = await V.previewAction({
                  key: visit.key,
                  modified: visit.modified,
                  request_id: id,
                  action: 'complete',
                  reason,
                });
                setReviewed(false);
                setPreview({ ...value, id });
                onActivity('dirty');
              });
              return false;
            }}
          >
            <ProFormTextArea
              label="完成说明"
              name="reason"
              rules={[
                { required: true, whitespace: true, message: '请填写完成说明' },
              ]}
              fieldProps={{ maxLength: 1000, showCount: true }}
            />
            {!preview && (
              <Button htmlType="submit" loading={busy}>
                预览完成接诊
              </Button>
            )}
          </ProForm>
          {error && <Alert type="warning" title={error} />}
          {preview && (
            <>
              <CompletionChecks
                checks={preview.checks}
                checked={reviewed}
                onChange={setReviewed}
                disabled={busy || uncertain}
              />
              <Alert showIcon type="warning" title={preview.notice} />
              <div className={styles.footer}>
                {!uncertain && (
                  <Button disabled={busy} onClick={() => setPreview(undefined)}>
                    返回修改
                  </Button>
                )}
                <Button
                  type="primary"
                  loading={busy}
                  disabled={!uncertain && !canConfirm(preview.checks, reviewed)}
                  onClick={() => confirm(preview)}
                >
                  {uncertain ? '核查完成回执' : '确认完成接诊'}
                </Button>
              </div>
            </>
          )}
        </ProCard>
      )}
    </>
  );
}
