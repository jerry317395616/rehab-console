import { CalendarOutlined, LineChartOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Alert, Button, Collapse, Select, Space, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { ProgressButton } from '../AssessmentProgress';
import { diff, directions } from '../AssessmentProgress/model';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import GoalAnalysis, { analyseGoals } from './GoalAnalysis';
import InterimActions from './InterimActions';
import ui from './InterimReview.module.css';
import styles from './Pathway.module.css';
import { Goals } from './PlanPanel';
import * as P from './pathway';
import ReassessmentLink from './ReassessmentLink';

type Point = { name: string; at: string; score: number };
type Detail = P.Bound & {
  episode: string;
  assessment: string;
  comparison: {
    title: string;
    fingerprint: string;
    direction: keyof typeof directions;
    baseline: Point | null;
    previous: Point | null;
    current: Point;
  };
  goals: {
    name: string;
    modified: string;
    restricted: boolean;
    reading?: P.GoalReading | null;
  }[];
};

export function reviewHint(data?: P.Pathway) {
  const agenda = data?.interim;
  if (!agenda) return;
  const due = agenda.nodes.filter((n) => !n.candidate && n.remaining <= 0);
  if (due.length) {
    const late = due.filter((n) => n.remaining < 0).length;
    return { text: late ? `${late} 项复评逾期` : '今日待复评', urgent: true };
  }
  if (agenda.pending.length)
    return { text: `${agenda.pending.length} 项待评`, urgent: false };
  const soon = agenda.nodes.find((n) => n.remaining > 0 && n.remaining <= 7);
  if (soon) return { text: `${soon.remaining} 天后复评`, urgent: false };
  if (agenda.reports.length)
    return { text: `${agenda.reports.length} 份复评结果`, urgent: false };
  return { text: '查看或开立', urgent: false };
}

type Props = {
  stage?: 'Interim' | 'Final';
  actions: P.Actions;
  selected?: string;
  choose: (id: string) => void;
  revise: (seed: P.Revision) => void;
};

function Checkpoints({ actions, selected, choose }: Omit<Props, 'revise'>) {
  const { data, activity } = actions;
  const agenda = data.interim;
  if (!data.focus)
    return (
      <Alert
        type="info"
        showIcon
        title="建立疗程后可跟踪复评日与目标。"
        action={
          <Button onClick={() => actions.jump('course')}>疗程与目标</Button>
        }
      />
    );
  if (!agenda)
    return (
      <Alert
        type="warning"
        showIcon
        title="未能核实疗程关联与复评安排，请核对读取权限。"
        action={
          <Button onClick={actions.reload} disabled={activity !== 'idle'}>
            重新读取
          </Button>
        }
      />
    );
  const { nodes, pending } = agenda;
  if (!nodes.length && !pending.length) return null;
  const renderRow = (n: P.Checkpoint) => {
    const plan = data.plans.find((p) => p.name === n.plan);
    if (!plan) return null;
    const timing =
      n.remaining === 0
        ? '今天'
        : n.remaining < 0
          ? `逾期 ${-n.remaining} 天`
          : `${n.remaining} 天后`;
    return (
      <div className={ui.row} key={n.plan + n.day}>
        <div>
          <strong>{n.day}</strong>
          <br />
          <Tag
            color={
              n.candidate ? 'cyan' : n.remaining <= 0 ? 'warning' : 'default'
            }
          >
            {n.candidate ? '已有中评' : timing}
          </Tag>
        </div>
        <div>
          <strong>
            {plan.title} · V{plan.revision}
          </strong>
          <div className={styles.meta}>
            {n.continued && <Tag color="cyan">继续方案复评</Tag>}
            {n.lines
              .map((i) =>
                i
                  ? `项目 ${i} · ${plan.content.items[i - 1]?.therapy_type || '待核对'}`
                  : '方案整体',
              )
              .join('、')}
          </div>
        </div>
        {n.candidate &&
          (selected === n.candidate ? (
            <span className={ui.selected}>下方已选</span>
          ) : (
            <Button
              size="small"
              disabled={activity !== 'idle'}
              onClick={() => {
                if (n.candidate) choose(n.candidate);
              }}
            >
              对照结果
            </Button>
          ))}
      </div>
    );
  };
  return (
    <section className={styles.entry}>
      <div className={styles.heading}>
        <span className={styles.title}>
          <CalendarOutlined />
          复评安排
        </span>
        <Space wrap>
          {pending.length > 0 && (
            <Tag color="processing">已开待评 {pending.length} 项</Tag>
          )}
          <span className={styles.meta}>医院日期 {data.now.slice(0, 10)}</span>
        </Space>
      </div>
      {nodes.slice(0, 3).map(renderRow)}
      {nodes.length > 3 && (
        <Collapse
          ghost
          size="small"
          items={[
            {
              key: 'more',
              label: `其余 ${nodes.length - 3} 个复评节点`,
              children: nodes.slice(3).map(renderRow),
            },
          ]}
        />
      )}
      {nodes.some((n) => n.candidate) && (
        <div className={styles.meta}>
          按复评日至方案结束日匹配本疗程的中评，请核对量表与项目是否相符。
        </div>
      )}
    </section>
  );
}

function compareGoals(result: Detail, data: P.Pathway, report: P.Report) {
  const c = result?.comparison;
  const sample = [c?.current, c?.previous, c?.baseline];
  if (
    !result ||
    result.patient !== data.patient ||
    result.key !== data.key ||
    result.episode !== data.focus ||
    result.assessment !== report.name ||
    c?.current?.name !== report.name ||
    !Number.isFinite(c.current.score) ||
    (report.total_score != null && report.total_score !== c.current.score) ||
    sample.some(
      (v, i) =>
        v &&
        (!Number.isFinite(v.score) || !v.at || (i > 0 && v.at >= c.current.at)),
    ) ||
    !Array.isArray(result.goals) ||
    result.goals.length !== data.goals.length
  )
    return;
  const byName = new Map(result.goals.map((g) => [g.name, g]));
  const rows: P.Goal[] = [];
  for (const goal of data.goals) {
    const entry = byName.get(goal.name);
    if (
      !entry ||
      goal.modified !== entry.modified ||
      (entry.reading && entry.reading.assessment !== report.name)
    )
      return;
    rows.push({
      ...goal,
      evaluation: entry.reading || undefined,
      outcome: entry.reading?.outcome,
      evaluation_restricted: entry.restricted && !entry.reading,
    });
  }
  return rows;
}

function ScoreCard({
  detail,
  final,
  actions,
}: {
  final: boolean;
  detail: Detail;
  actions: P.Actions;
}) {
  const { comparison: c, assessment, episode } = detail;
  const scores: [string, Point | null][] = [
    ['初期评估', c.baseline],
    ['上次中评', c.previous],
    [final ? '本次终评' : '本次中评', c.current],
  ];
  return (
    <section className={styles.entry}>
      <div className={styles.heading}>
        <span className={styles.title}>
          <LineChartOutlined />
          {c.title}
        </span>
        <ProgressButton
          bound={{ ...actions.bound, episode }}
          selected={assessment}
          label="完整疗效分析"
          disabled={actions.activity !== 'idle'}
        />
      </div>
      <div className={styles.meta}>
        量表指纹 {c.fingerprint.slice(0, 10)} ·{' '}
        {directions[c.direction] || directions.Descriptive}
      </div>
      <div className={ui.scores}>
        {scores.map(([label, point]) => (
          <div key={label}>
            <span>{label}</span>
            {point ? (
              <>
                <strong>{point.score} 分</strong>
                <small>{point.at.slice(0, 16)}</small>
                {point !== c.current && (
                  <span>
                    {point === c.baseline ? '较初评' : '较上次'}{' '}
                    {diff(point.score, c.current.score)} 分
                  </span>
                )}
              </>
            ) : (
              <small>无可比记录</small>
            )}
          </div>
        ))}
      </div>
      {(!c.baseline || !c.previous) && (
        <div className={styles.meta}>
          仅对比本疗程内时间明确、同一量表版本且有效作答范围一致的已归档评估。
        </div>
      )}
    </section>
  );
}

function Review({
  actions,
  report,
  revise,
}: {
  actions: P.Actions;
  report: P.Report;
  revise: Props['revise'];
}) {
  const { data, activity } = actions;
  const { focus: episode } = data;
  const final = report.stage === 'Final';
  const [view, set] = useState<{ detail: Detail; goals: P.Goal[] }>();
  const [error, fail] = useState('');
  useEffect(() => {
    if (!episode) return;
    let live = true;
    get<Detail>(
      final ? 'course_closure' : 'interim_review',
      final ? 'final_result' : 'view',
      {
        patient: data.patient,
        key: data.key,
        episode,
        assessment: report.name,
      },
    )
      .then((detail) => {
        if (!live) return;
        const goals = compareGoals(detail, data, report);
        if (!goals) {
          fail('评估或目标已变化，请刷新后重新核对。');
          return;
        }
        set({ detail, goals });
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [data, episode, report, final]);
  if (error)
    return (
      <Alert
        type="warning"
        showIcon
        title={final ? '暂时无法核对本次终评' : '暂时无法核对本次复评'}
        description={error}
        action={<Button onClick={actions.reload}>刷新进程</Button>}
      />
    );
  if (!view || !episode) return <Spin />;
  const { goals, detail } = view;
  const stats = analyseGoals(goals);
  const { course, summary } = P.status(data);
  const closed = course?.status === 'Closed';
  const initials =
    !closed && data.editable && !detail.comparison.baseline
      ? (data.reports?.filter(
          (row) =>
            row.stage === 'Initial' &&
            row.status === 'Completed' &&
            row.link_candidate === episode &&
            !!row.assessment_template &&
            row.assessment_template === report.assessment_template &&
            !!row.assessed_at &&
            row.assessed_at < detail.comparison.current.at &&
            !data.closure?.assessments.includes(row.name),
        ) ?? [])
      : [];
  return (
    <>
      <ScoreCard final={final} actions={actions} detail={detail} />
      {initials.length > 0 && (
        <Alert
          type="info"
          showIcon
          title={`本次就诊有 ${initials.length} 份同量表初评待核对`}
          description={
            initials.length === 1 ? (
              <Space wrap>
                <span>
                  {initials[0].name} · {initials[0].assessed_at?.slice(0, 16)}
                </span>
                <ReassessmentLink
                  key={`${episode}-${initials[0].name}`}
                  actions={actions}
                  report={initials[0]}
                />
                <span>关联后仅对照版本和计分规则一致的结果。</span>
              </Space>
            ) : (
              <Button onClick={() => actions.jump('compare')}>
                关联与对照评估
              </Button>
            )
          }
        />
      )}
      {goals.length > 0 && (
        <div className={ui.summary}>
          <div className={styles.heading}>
            <strong>
              本次已评价 {stats.reviewed} / {goals.length} 项
            </strong>
            <GoalAnalysis
              goals={goals}
              today={detail.comparison.current.at.slice(0, 10)}
              scope={`${final ? '终评' : '中评'} · ${detail.comparison.current.at.slice(0, 16)} · ${detail.assessment}`}
            />
          </div>
          <div className={ui.counts}>
            {['已达成', '部分达成', '未达成', '待评价', '评价受限'].map(
              (label, i) => (
                <span key={label}>
                  {label} <b>{stats.counts[i]}</b>
                </span>
              ),
            )}
          </div>
          <div className={styles.meta}>
            仅统计引用所选{final ? '终评' : '中评'}
            的最新可见评价。量化进度供参考。
          </div>
        </div>
      )}
      <Goals
        key={report.name}
        stage={final ? 'Final' : 'Interim'}
        source={report.name}
        actions={{ ...actions, data: { ...data, goals } }}
      />
      {final ? (
        <ProCard title="终评后安排" variant="outlined">
          <p>
            {closed
              ? '本疗程已结案。可查看小结和随访安排，继续康复时请核对原疗程与本次就诊。'
              : summary
                ? '本疗程已有归档小结，请核对本次终评、疗效评价和后续安排，再检查结案条件。'
                : '请核对目标达成情况，在康复小结中填写疗效、疗程去向和居家指导。归档后可办理结案。'}
          </p>
          <div className={styles.footer}>
            {closed ? (
              <>
                <Button
                  disabled={activity !== 'idle'}
                  onClick={() => actions.jump('close')}
                >
                  查看结案与续建
                </Button>
                <Button
                  disabled={activity !== 'idle'}
                  onClick={() => actions.jump('handoff')}
                >
                  随访交接
                </Button>
              </>
            ) : (
              <Button
                disabled={activity !== 'idle'}
                onClick={() => actions.panel('closure')}
              >
                核对结案条件
              </Button>
            )}
            <Button
              type="primary"
              disabled={activity !== 'idle'}
              onClick={() => actions.jump('summary', undefined, report.name)}
            >
              {!closed && data.editable ? '撰写康复小结' : '查看康复小结'}
            </Button>
          </div>
        </ProCard>
      ) : (
        <InterimActions report={report} actions={actions} revise={revise} />
      )}
    </>
  );
}

export default function InterimReview(props: Props) {
  const { actions, choose, revise } = props;
  const { data, activity } = actions;
  const agenda = data.interim;
  const final = props.stage === 'Final';
  const ids = (final ? data.finals : agenda?.reports) || [];
  const id =
    props.selected && ids.includes(props.selected) ? props.selected : ids[0];
  const report = data.reports?.find(
    (r) =>
      r.name === id &&
      r.stage === (props.stage || 'Interim') &&
      r.status === 'Completed',
  );
  return (
    <>
      {!final && <Checkpoints {...props} selected={id} />}
      {report ? (
        <>
          <div className={styles.entry}>
            <div className={styles.heading}>
              <strong>{final ? '终评依据' : '复评依据'}</strong>
              <Select
                className={ui.picker}
                aria-label={final ? '选择终期评估结果' : '选择中期评估结果'}
                value={id}
                onChange={choose}
                disabled={activity !== 'idle'}
                options={ids.map((name) => {
                  const r = data.reports?.find((v) => v.name === name);
                  return {
                    value: name,
                    label: [
                      r?.assessed_at?.slice(0, 16),
                      r?.template_name_snapshot || r?.assessment_template,
                      name,
                    ].join(' · '),
                  };
                })}
              />
              <Button size="small" onClick={() => actions.assess(report.name)}>
                查看评估结果
              </Button>
            </div>
            {report.conclusion && <p>{report.conclusion}</p>}
          </div>
          <Review key={id} actions={actions} report={report} revise={revise} />
        </>
      ) : final ? (
        <Alert
          showIcon
          type="info"
          title={
            data.focus
              ? '本疗程暂无可核对的终评结果'
              : '请选择本次就诊的康复疗程'
          }
          description="请先完成终期评估并关联本疗程。仅显示疗程日期范围内的有效结果。"
          action={
            !data.focus && (
              <Button onClick={() => actions.jump('course')}>疗程与目标</Button>
            )
          }
        />
      ) : (
        <>
          {agenda && (
            <span className={styles.meta}>
              本疗程暂无可核对的中评结果。请先核对下方就诊任务及疗程关联。
            </span>
          )}
          <Button onClick={() => actions.panel('plans')}>
            查看与调整治疗方案
          </Button>
        </>
      )}
    </>
  );
}
