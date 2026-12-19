import {
  ArrowRightOutlined,
  BranchesOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Empty,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { ClinicalDrawer, confirmProps, popProps } from './ClinicalSurface';
import type { ListedOrder } from './OrderTables';
import styles from './Pathway.module.css';
import { Closure, Completion, Tracking } from './PathwayFollowThrough';
import PlanPanel, { Goals } from './PlanPanel';
import * as P from './pathway';
import type { Context, OrderRow } from './service';
import { states } from './service';

type Props = {
  onGoals: (goals: P.Goal[] | undefined | null) => void;
  context: Context;
  orders: ListedOrder[];
  locked: boolean;
  pending: boolean;
  episode?: string;
  selectEpisode: (episode?: string) => void;
  onRefresh: () => Promise<void>;
  onCompleted?: () => void;
  onActivity: P.Actions['onActivity'];
  onAssess: (name: string) => void;
  onOpen: (row: OrderRow) => void;
  onJump: P.Actions['jump'];
};
const titles = {
  ...P.stages,
  trace: '分派、预约与执行',
  plans: '康复治疗方案',
  closure: '康复小结与结案',
  completion: '接诊与随访',
};
function ReassessmentLink({
  actions,
  report,
}: {
  actions: P.Actions;
  report: P.Report;
}) {
  const { data, bound, activity, onActivity, reload } = actions;
  const { course } = P.status(data);
  const { message } = App.useApp();
  const [request] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  if (data.closure?.assessments.includes(report.name))
    return <Tag color="success">已关联当前疗程</Tag>;
  if (
    report.status === 'Completed' ||
    !bound.key.startsWith('pe:') ||
    report.stage === 'Initial'
  )
    return null;
  if (!course)
    return <Button onClick={() => actions.jump('course')}>先建立疗程</Button>;
  if (!data.editable || !data.closure)
    return <span>请由有权医师核对有效疗程</span>;
  const busy = activity === 'saving';
  async function link() {
    if (!course || busy) return;
    onActivity('saving');
    setError('');
    try {
      const saved = await P.linkReassessment(
        bound,
        course.name,
        report.name,
        request,
      );
      if (!saved?.name || saved.episode !== course.name)
        throw new Error('关联回执未核实');
      message.success('评估任务已关联本疗程');
      reload();
    } catch (e) {
      onActivity('idle');
      setError(errorMessage(e));
    }
  }
  return (
    <div>
      {error && <Alert showIcon type="error" title={error} />}
      <Popconfirm
        {...popProps}
        title="确认将这项评估关联至当前疗程？"
        description={
          <>
            {report.template_name_snapshot || report.assessment_template} ·{' '}
            {report.name}
            <br />
            {course.title} · {course.starts_on} 至 {course.ends_on}
          </>
        }
        okText="确认关联"
        cancelText="取消"
        onConfirm={link}
      >
        <Button disabled={busy}>关联当前疗程</Button>
      </Popconfirm>
    </div>
  );
}

function StagePanel({
  step,
  actions,
  canOpen,
}: {
  step: P.Stage;
  actions: P.Actions;
  canOpen: boolean;
}) {
  const { data, jump, panel, assess } = actions;
  const reports = data.reports?.filter((r) => r.stage === step);
  const pending = reports?.some((r) => r.status !== 'Completed');
  const completed = reports?.some((r) => r.status === 'Completed');
  return (
    <>
      <div className={styles.heading}>
        <strong>本次就诊 · {P.stages[step]}</strong>
        <Space wrap>
          {step === 'Initial' && (
            <Button onClick={() => jump('initialReport')}>综合评定报告</Button>
          )}
          <Button onClick={() => jump('compare')}>关联与对照评估</Button>
          {canOpen && (
            <Button type="primary" onClick={() => jump(step)}>
              开立{P.stages[step]}
            </Button>
          )}
        </Space>
      </div>
      {pending && (
        <Alert
          showIcon
          type="info"
          title="已有评估任务待完成，开立前请核对量表与评估安排。"
          description={
            step !== 'Initial' && actions.bound.key.startsWith('pe:')
              ? '门诊跨日复评前，请先关联本次就诊的有效疗程。实际评估日期须在疗程起止日期内。'
              : undefined
          }
        />
      )}
      {!reports ? (
        <Alert
          showIcon
          type="warning"
          title="暂时无法读取本次评估，请核对评估权限。"
        />
      ) : reports.length ? (
        reports.map((r) => (
          <section key={r.name} className={styles.entry}>
            <div className={styles.heading}>
              <strong>
                {r.template_name_snapshot || r.assessment_template}
              </strong>
              <Tag color={r.status === 'Completed' ? 'success' : 'processing'}>
                {states[r.status] || r.status}
              </Tag>
            </div>
            <div className={styles.meta}>
              {r.name} ·{' '}
              {r.assessed_at?.slice(0, 16) || `计划 ${r.due_date || '待确认'}`}
              {r.total_score != null && ` · ${r.total_score} 分`}
            </div>
            {r.conclusion && <p>{r.conclusion}</p>}
            <ReassessmentLink actions={actions} report={r} />
            {r.status === 'Completed' && (
              <Button type="link" size="small" onClick={() => assess(r.name)}>
                查看评估结果
              </Button>
            )}
          </section>
        ))
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={`本次就诊暂无可见的${P.stages[step]}`}
        />
      )}
      {step !== 'Initial' && completed && (
        <Goals actions={actions} stage={step} />
      )}
      <Space wrap>
        {step === 'Initial' ? (
          <Button onClick={() => jump('course')}>建立疗程与目标</Button>
        ) : step === 'Final' ? (
          <Button onClick={() => panel('closure')}>核对结案条件</Button>
        ) : (
          <Button onClick={() => panel('plans')}>查看与调整治疗方案</Button>
        )}
      </Space>
    </>
  );
}

export default function ClinicalPathway({
  onGoals,
  context,
  orders,
  locked,
  pending,
  episode,
  selectEpisode,
  onActivity,
  onJump,
  onRefresh,
  onCompleted,
  onAssess,
  onOpen,
}: Props) {
  const { modal, message } = App.useApp();
  const { patient, key } = context.context;
  const bound = { patient, key };
  const visit = context.visit.row;
  const [data, setData] = useState<P.Pathway>();
  const [error, setError] = useState('');
  const [tick, refresh] = useState(0);
  const [panel, setPanel] = useState<P.Panel>();
  const [activity, setActivity] = useState<P.Activity>('idle');
  const [busy, setBusy] = useState(false);
  const [updated, setUpdated] = useState(false);
  useEffect(() => {
    let active = true;
    setError('');
    setData(undefined);
    onGoals(undefined);
    P.workspace({ patient, key }, episode)
      .then((result) => {
        if (!active) return;
        if (
          !result ||
          result.patient !== patient ||
          result.key !== key ||
          (episode && result.focus !== episode)
        )
          throw new Error('就诊不匹配');
        setData(result);
        onGoals(result.episodes ? result.goals : null);
      })
      .catch((e) => {
        if (active) {
          setError(errorMessage(e));
          onGoals(null);
        }
      });
    return () => {
      active = false;
    };
  }, [patient, key, episode, tick, context, onGoals]);
  const { summary, course, linked, signed } = P.status(data);
  const loading = !data && !error;
  const reportHint = (stage: P.Stage) => {
    if (!data?.reports) return '待核对';
    const rows = data.reports.filter((r) => r.stage === stage);
    const open = rows.filter((r) => r.status !== 'Completed').length;
    return open
      ? `${open} 项待完成`
      : rows.length
        ? `${rows.length} 项已完成`
        : '查看或开立';
  };
  const changeActivity = (v: P.Activity) => {
    setActivity(v);
    onActivity(v);
  };
  const reload = () => {
    changeActivity('idle');
    setUpdated(true);
    refresh((t) => t + 1);
  };
  const safe = (fn: () => void) => {
    if (activity === 'saving' || busy) return;
    if (activity === 'dirty')
      modal.confirm({
        ...confirmProps,
        title: '放弃尚未保存的填写内容？',
        okText: '放弃并继续',
        cancelText: '继续编辑',
        onOk: () => {
          changeActivity('idle');
          fn();
        },
      });
    else fn();
  };
  function leave(fn?: () => void) {
    safe(() => {
      setPanel(undefined);
      changeActivity('idle');
      fn?.();
      if (updated && !fn) {
        onRefresh().catch((e) => message.error(errorMessage(e)));
        setUpdated(false);
      }
    });
  }
  const jump: P.Actions['jump'] = (target, seed) =>
    leave(() => {
      if (data?.focus) selectEpisode(data.focus);
      onJump(target, seed);
    });
  const actions = data
    ? {
        data,
        bound,
        activity,
        onActivity: changeActivity,
        reload,
        jump,
        panel: (v: P.Panel) => safe(() => setPanel(v)),
        assess: (id: string) => leave(() => onAssess(id)),
      }
    : undefined;
  const awaiting = data?.plans.filter((p) => p.reviewable).length;
  const review = signed.find(
    (p) =>
      p.content.review_on &&
      p.content.review_on <= String(data?.now).slice(0, 10) &&
      !data?.reports?.some(
        (r) =>
          r.stage === 'Interim' &&
          r.status === 'Completed' &&
          r.assessed_at &&
          r.assessed_at.slice(0, 10) >= p.content.review_on,
      ),
  );
  const verified = data?.reports?.some(
    (r) => r.status === 'Completed' && r.stage === 'Final',
  );
  const inProgress = orders.filter(
    (o) =>
      o.status === 'Authorized' &&
      o.stop_state !== 'Stopped' &&
      o.execution_stage !== 'Completed',
  );
  const steps: [string, string, () => void, boolean?][] = [
    [
      '康复病历',
      data?.chart
        ? data.chart.drafts
          ? `${data.chart.drafts} 份草稿`
          : data.chart.completed
            ? `${data.chart.completed} 份已完成`
            : '书写病历'
        : '待核对',
      () => jump('outcome'),
    ],
    ['初期评估', reportHint('Initial'), () => setPanel('Initial')],
    [
      '康复目标',
      !data?.episodes
        ? '待核对'
        : !course
          ? '建立疗程'
          : data?.goals.length
            ? `${data.goals.length} 项目标`
            : '制定目标',
      () => jump('course'),
    ],
    [
      '治疗方案',
      awaiting
        ? `${awaiting} 项待我复核`
        : signed.length
          ? `${signed.length} 项生效`
          : data?.plans.length
            ? `${data.plans.length} 个版本`
            : '查看或制定',
      () => setPanel('plans'),
      !!awaiting,
    ],
    [
      '康复医嘱',
      context.can_open ? '新开医嘱' : '查看医嘱',
      () => (context.can_open ? jump('Treatment') : setPanel('trace')),
    ],
    [
      '执行跟踪',
      inProgress.length
        ? `${inProgress.length} 项已下达`
        : orders.length
          ? `${orders.length} 条医嘱`
          : '分派与预约',
      () => setPanel('trace'),
    ],
    [
      '中期评估',
      review ? '已到复评日' : reportHint('Interim'),
      () => setPanel('Interim'),
      !!review,
    ],
    ['终期评估', reportHint('Final'), () => setPanel('Final')],
    [
      '小结结案',
      course?.status === 'Closed'
        ? '已结案'
        : summary
          ? '小结已归档'
          : verified && !linked
            ? '核对终评关联'
            : '查看进度',
      () => setPanel('closure'),
    ],
    [
      '接诊随访',
      visit.kind === 'inpatient'
        ? '出院交接'
        : visit.docstatus === 1
          ? '已完成接诊'
          : '完成接诊',
      () => setPanel('completion'),
    ],
  ];
  return (
    <ProCard className={styles.rail}>
      <div className={styles.heading}>
        <div className={styles.title}>
          <BranchesOutlined />
          诊疗进程
        </div>
        <Space size={6} wrap>
          {data?.episodes?.length ? (
            <Select
              aria-label="当前疗程"
              size="small"
              variant="borderless"
              className={styles.course}
              value={data.focus}
              options={data.episodes.map((e) => ({
                value: e.name,
                label: `${e.title} · ${e.status === 'Active' ? '进行中' : '已结束'}`,
              }))}
              onChange={selectEpisode}
              disabled={locked}
            />
          ) : null}
          <Button
            type="text"
            size="small"
            icon={<ReloadOutlined />}
            disabled={locked}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onRefresh();
              } catch (e) {
                message.error(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            刷新进程
          </Button>
        </Space>
      </div>
      {error ? (
        <Alert
          type="warning"
          showIcon
          title="诊疗进程暂时无法读取"
          description={error}
          action={
            <Button
              onClick={() => {
                selectEpisode(undefined);
                refresh((t) => t + 1);
              }}
            >
              重试加载
            </Button>
          }
        />
      ) : (
        <nav className={styles.nodes} aria-label="诊疗进程">
          {steps.map(([label, hint, open, highlight], i) => (
            <button
              key={label}
              type="button"
              disabled={locked || loading || busy}
              onClick={open}
              className={highlight ? styles.attention : undefined}
            >
              <span>
                {String(i + 1).padStart(2, '0')}
                <ArrowRightOutlined />
              </span>
              <b>{label}</b>
              <small>{loading ? '读取中' : hint}</small>
            </button>
          ))}
        </nav>
      )}
      {panel && (
        <ClinicalDrawer
          visit={visit}
          kind={
            panel === 'plans'
              ? 'plan'
              : panel === 'trace'
                ? 'trace'
                : panel === 'completion'
                  ? 'handoff'
                  : panel === 'closure'
                    ? 'close'
                    : 'assessment'
          }
          open
          title={titles[panel]}
          size={panel === 'plans' ? 'min(920px,100vw)' : 'min(760px,100vw)'}
          mask={{ closable: false }}
          closable={activity !== 'saving'}
          keyboard={activity !== 'saving'}
          onClose={() => leave()}
        >
          <div className={styles.body}>
            {error ? (
              <Alert
                type="warning"
                title={error}
                action={<Button onClick={reload}>重新读取</Button>}
              />
            ) : !actions ? (
              <Spin />
            ) : (
              <>
                {course && (
                  <div className={styles.meta}>
                    当前疗程　{course.title} ·{' '}
                    {course.status === 'Active' ? '进行中' : '已结束'}
                  </div>
                )}
                {panel === 'plans' ? (
                  <PlanPanel actions={actions} context={context} />
                ) : panel === 'trace' ? (
                  <Tracking
                    actions={actions}
                    orders={orders}
                    onOpen={(r) => leave(() => onOpen(r))}
                  />
                ) : panel === 'closure' ? (
                  <Closure actions={actions} />
                ) : panel === 'completion' ? (
                  <Completion
                    actions={actions}
                    visit={visit}
                    pending={pending}
                    complete={() => {
                      changeActivity('idle');
                      setPanel(undefined);
                      if (onCompleted) onCompleted();
                      else
                        onRefresh().catch((e) =>
                          message.error(errorMessage(e)),
                        );
                    }}
                  />
                ) : (
                  <StagePanel
                    key={panel}
                    step={panel}
                    actions={actions}
                    canOpen={context.can_open}
                  />
                )}
              </>
            )}
          </div>
        </ClinicalDrawer>
      )}
    </ProCard>
  );
}
