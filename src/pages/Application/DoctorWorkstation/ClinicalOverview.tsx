import {
  ArrowRightOutlined,
  FileTextOutlined,
  FundOutlined,
  HistoryOutlined,
  MedicineBoxOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Alert, Button, Empty, Select, Spin, Tooltip } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { ProgressButton } from '../AssessmentProgress';
import { ExecutionProgress, execution, type ListedOrder } from './OrderTables';
import styles from './Overview.module.css';
import type { Goal } from './pathway';
import type * as S from './service';

export function clinicalText(value: unknown) {
  if (Array.isArray(value))
    return value.map(clinicalTextValue).filter(Boolean).join('、');
  return clinicalTextValue(value);
}
function clinicalTextValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}
type Point = S.AssessmentPoint & { total_score: number; assessed_at: string };
type Series = { label: string; value: string; points: Point[] };
export function groupScores(history: S.AssessmentPoint[]) {
  const groups = new Map<string, Series>();
  for (const task of history) {
    if (
      task.status !== 'Completed' ||
      !task.assessment_template ||
      typeof task.total_score !== 'number' ||
      !Number.isFinite(task.total_score) ||
      !task.assessed_at ||
      !dayjs(task.assessed_at).isValid()
    )
      continue;
    const value = JSON.stringify([
      task.assessment_template,
      task.patient_encounter,
      task.inpatient_record,
      task.series_key || null,
      task.series_key ? null : task.name,
    ]);
    const id = history.some(
      (r) =>
        r.name !== task.name &&
        r.assessed_at === task.assessed_at &&
        r.series_key === task.series_key,
    )
      ? value + task.name
      : value;
    const group = groups.get(id) || {
      value: id,
      label: task.template_name_snapshot || task.assessment_template,
      points: [] as Point[],
    };
    group.points.push({
      ...task,
      total_score: task.total_score,
      assessed_at: task.assessed_at,
    });
    groups.set(id, group);
  }
  const series = Array.from(groups.values());
  for (const s of series)
    s.points.sort((a, b) => a.assessed_at.localeCompare(b.assessed_at));
  const latest = (s: Series) => s.points[s.points.length - 1].assessed_at;
  series.sort((a, b) => latest(b).localeCompare(latest(a)));
  return series.map((s, i) => ({
    ...s,
    label: series.some((other) => other !== s && other.label === s.label)
      ? `${s.label} · ${dayjs(latest(s)).format('MM-DD')} · 组${i + 1}`
      : s.label,
  }));
}

function TrendPlot({
  points,
  onOpen,
}: {
  points: Point[];
  onOpen: (name: string) => void;
}) {
  const scores = points.map((p) => p.total_score);
  const min = Math.min(...scores);
  const max = Math.max(...scores);
  const gap = Math.max(1, Math.ceil((max - min) / 4));
  const base = Math.floor(min / gap) * gap - gap;
  const top = Math.ceil(max / gap) * gap + gap;
  const { length: n } = points;
  const coords = points.map(({ total_score }, i) => ({
    x: (100 * i) / (n - 1),
    y: (100 * (top - total_score)) / (top - base),
  }));
  const line = coords.map(({ x, y }) => `${x},${y}`).join(' ');
  const labelEvery = Math.max(1, Math.ceil((n - 1) / 4));
  return (
    <section className={styles.chart} aria-label="历次评估得分，按评估次序排列">
      {[top, base + Math.floor((top - base) / 2), base].map((value) => (
        <div
          key={value}
          className={styles.grid}
          style={{ top: `${(100 * (top - value)) / (top - base)}%` }}
        >
          <span>{value}</span>
        </div>
      ))}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="doctor-score-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0ba997" stopOpacity=".25" />
            <stop offset="1" stopColor="#0ba997" stopOpacity=".025" />
          </linearGradient>
        </defs>
        <polygon
          points={`0,100 ${line} 100,100`}
          fill="url(#doctor-score-fill)"
        />
        <polyline
          points={line}
          stroke="#098778"
          strokeWidth="2.5"
          fill="none"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
      </svg>
      {points.map((p, i) => {
        const label =
          dayjs(p.assessed_at).format('YYYY-MM-DD HH:mm') +
          ' · ' +
          p.total_score +
          ' 分';
        const show =
          i === n - 1 || (i % labelEvery === 0 && n - 1 - i >= labelEvery);
        return (
          <Tooltip key={p.name} title={`${label} · 查看评估`}>
            <button
              type="button"
              className={styles.point}
              style={{ left: `${coords[i].x}%`, top: `${coords[i].y}%` }}
              aria-label={label}
              onClick={() => onOpen(p.name)}
            >
              {show && <strong>{p.total_score}</strong>}
            </button>
          </Tooltip>
        );
      })}
      {points.map((p, i) =>
        i === n - 1 || (i % labelEvery === 0 && n - 1 - i >= labelEvery) ? (
          <small
            key={p.name}
            className={styles.date}
            style={{ left: `${coords[i].x}%` }}
          >
            {dayjs(p.assessed_at).format('MM-DD')}
          </small>
        ) : null,
      )}
    </section>
  );
}
function Trend({
  context,
  onOpen,
  now,
}: {
  context: S.Context;
  onOpen: (name: string) => void;
  now: string;
}) {
  const series = groupScores(
    (context.assessment_history || []).filter((r) =>
      context.context.key.startsWith('ip:')
        ? r.inpatient_record === context.context.key.slice(3)
        : r.patient_encounter === context.context.key.slice(3),
    ),
  );
  const [selected, select] = useState<string>();
  const [days, setDays] = useState(0);
  const current = series.find((s) => s.value === selected) || series[0];
  const lastDate =
    now && dayjs(now).isValid() ? dayjs(now).startOf('day') : undefined;
  const points = (current?.points || []).filter(
    (p) =>
      !days ||
      !lastDate ||
      (!dayjs(p.assessed_at).isBefore(lastDate.subtract(days - 1, 'day')) &&
        dayjs(p.assessed_at).isBefore(lastDate.add(1, 'day'))),
  );
  const last = points.at(-1);
  const diff = last ? last.total_score - points[0].total_score : 0;
  const previous = points.at(-2);
  const falling =
    last &&
    previous &&
    ((last.direction === 'HigherBetter' &&
      last.total_score < previous.total_score) ||
      (last.direction === 'HigherWorse' &&
        last.total_score > previous.total_score));
  return (
    <ProCard className={styles.card}>
      <header>
        <h3>
          <FundOutlined />
          康复进展
        </h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {lastDate && current && (
            <Select
              size="small"
              aria-label="评估时间范围"
              value={days}
              onChange={setDays}
              options={[
                { value: 0, label: '可见记录' },
                { value: 30, label: '近30天' },
                { value: 90, label: '近90天' },
              ]}
            />
          )}
          <ProgressButton
            bound={{
              patient: context.context.patient,
              key: context.context.key,
            }}
            selected={last?.name}
          />
        </div>
      </header>
      {current && (
        <div className={styles.metrics}>
          {series.length > 1 ? (
            <Select
              aria-label="评估量表与版本"
              value={current.value}
              onChange={select}
              options={series.map(({ label, value }) => ({ label, value }))}
              popupMatchSelectWidth={false}
            />
          ) : (
            <b>{current.label}</b>
          )}
          {last && (
            <>
              <span>
                <strong>{last.total_score}</strong> 分
              </span>
              {points.length > 1 && (
                <span className={styles.delta}>
                  较图中首次 {diff > 0 ? '+' : ''}
                  {diff} 分
                </span>
              )}
              {falling && (
                <span style={{ color: '#ae4b1c' }}>较上次下降，请复核</span>
              )}
              <Button
                type="link"
                size="small"
                onClick={() => onOpen(last.name)}
              >
                最新报告
              </Button>
            </>
          )}
        </div>
      )}
      {points.length > 1 ? (
        <TrendPlot points={points} onOpen={onOpen} />
      ) : last ? (
        <div className={styles.single}>
          <b>{dayjs(last.assessed_at).format('YYYY-MM-DD')}</b>
          仅有一次可比评分，暂不绘制趋势
        </div>
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            current ? '所选时间内暂无可见评分' : '暂无可展示的已完成评估分数'
          }
        />
      )}
      {context.history_truncated && (
        <small>仅展示本机构最近 20 条已授权评估中的同版本结果。</small>
      )}
    </ProCard>
  );
}

type GoalState = Goal[] | null | undefined;
function Goals({ goals }: { goals: GoalState }) {
  if (goals === null) return <>目标暂不可用</>;
  if (!goals) return <Spin size="small" />;
  return goals.length ? (
    <span title={goals.map((g) => `${g.title} ${g.target || ''}`).join('、')}>
      {goals[0].target || goals[0].title}
      {goals.length > 1 ? ` 等 ${goals.length} 项` : ''}
    </span>
  ) : (
    <>当前疗程暂无可见目标</>
  );
}
type Props = {
  context: S.Context;
  now: string;
  treatments: ListedOrder[];
  locked: boolean;
  onOpen: (row: S.OrderRow) => void;
  pathway: (report: (goals: GoalState) => void) => React.ReactNode;
  onAssess: (name: string) => void;
  onCreate: (kind: S.OrderItem['kind']) => void;
  onOrders: () => void;
  onChart: () => void;
  onReference: () => void;
};
export default function ClinicalOverview({
  context,
  now,
  treatments,
  locked,
  onOpen,
  pathway,
  onAssess,
  onCreate,
  onOrders,
  onChart,
  onReference,
}: Props) {
  const [goals, setGoals] = useState<GoalState>();
  const { row, values } = context.visit;
  const orders = treatments.filter(
    (r) =>
      r.kind === 'Treatment' &&
      r.status === 'Authorized' &&
      r.stop_state !== 'Stopped',
  );
  const notices = orders.filter((r) => r.summary?.risk_notice);
  const events: {
    date: string;
    label: string;
    detail: string;
    open: () => void;
  }[] = [];
  if (row.date)
    events.push({
      date: `${row.date} ${row.time || ''}`,
      label: row.kind === 'inpatient' ? '住院登记' : '门诊接诊',
      detail: row.practitioner_name || row.department || row.company,
      open: onReference,
    });
  for (const record of context.records) {
    if (record.kind === 'OrderDraft' || !record.created_at) continue;
    events.push({
      date: record.created_at,
      label: record.kind === 'Treatment' ? '创建康复医嘱' : '创建评估医嘱',
      detail: record.order_items?.[0]?.therapy_type || record.title,
      open: () => onOpen(record),
    });
  }
  for (const a of context.assessment_history || []) {
    if (
      a.status !== 'Completed' ||
      !a.assessed_at ||
      (row.kind === 'inpatient' ? a.inpatient_record : a.patient_encounter) !==
        row.name
    )
      continue;
    events.push({
      date: a.assessed_at,
      label: '完成评估',
      detail:
        (a.template_name_snapshot || a.assessment_template) +
        (typeof a.total_score === 'number' ? ` · ${a.total_score} 分` : ''),
      open: () => onAssess(a.name),
    });
  }
  const recent = events
    .filter((e) => dayjs(e.date).isValid())
    .sort((a, b) => dayjs(b.date).valueOf() - dayjs(a.date).valueOf());
  return (
    <div className={styles.overview}>
      {pathway(setGoals)}
      <div className={styles.left}>
        <Trend context={context} onOpen={onAssess} now={now} />
        <ProCard className={styles.card}>
          <header>
            <h3>
              <MedicineBoxOutlined />
              已下达康复医嘱 <span>{orders.length}</span>
            </h3>
            <Button
              type="link"
              size="small"
              disabled={locked}
              onClick={onOrders}
            >
              查看全部
            </Button>
            {context.can_open && (
              <Button
                type="primary"
                disabled={locked}
                icon={<PlusOutlined aria-hidden />}
                onClick={() => onCreate('Treatment')}
              >
                开立医嘱
              </Button>
            )}
          </header>
          {orders.length ? (
            <div className={styles.orders}>
              <div className={styles.labels}>
                <span>治疗项目</span>
                <span>执行进度</span>
                <span>当前状态</span>
              </div>
              {orders.slice(0, 4).map((r) => (
                <div key={r.name}>
                  <button type="button" onClick={() => onOpen(r)}>
                    {r.summary?.therapy_type || r.title}
                  </button>
                  <ExecutionProgress row={r} />
                  {execution(r)}
                </div>
              ))}
            </div>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="本次就诊暂无已下达的康复医嘱"
            />
          )}
        </ProCard>
      </div>
      <div className={styles.right}>
        <ProCard className={styles.card}>
          <header>
            <h3>
              <FileTextOutlined />
              诊疗摘要
            </h3>
            <Button type="link" size="small" onClick={onReference}>
              查看详情 <ArrowRightOutlined aria-hidden />
            </Button>
          </header>
          <dl className={styles.summary}>
            <dt>诊断</dt>
            <dd>{clinicalText(values?.diagnosis) || '暂无可见诊断'}</dd>
            <dt>{clinicalText(values?.symptoms) ? '主诉' : '就诊原因'}</dt>
            <dd>
              {clinicalText(values?.symptoms) ||
                clinicalText(values?.rehab_visit_reason) ||
                '暂无可见记录'}
            </dd>
            <dt>康复目标</dt>
            <dd>
              <Goals goals={goals} />
            </dd>
          </dl>
          {notices.map((r) => (
            <Alert
              key={r.name}
              type={
                r.summary?.risk_notice === 'Do Not Treat' ? 'error' : 'warning'
              }
              showIcon
              title={
                <button
                  className={styles.risk}
                  type="button"
                  onClick={() => onOpen(r)}
                >
                  {r.summary?.therapy_type || r.title} ·{' '}
                  {r.summary?.risk_notice === 'Do Not Treat'
                    ? '暂不治疗'
                    : '请查看医嘱注意事项'}
                </button>
              }
            />
          ))}
        </ProCard>
        <ProCard className={styles.card}>
          <header>
            <h3>
              <HistoryOutlined />
              本次诊疗动态
            </h3>
          </header>
          {recent.length ? (
            <ol className={styles.events}>
              {recent.map((e, i) => (
                <li key={e.date + e.label + String(i)}>
                  <time>
                    {dayjs(e.date).format(
                      e.date.trim().length > 10 ? 'MM-DD HH:mm' : 'YYYY-MM-DD',
                    )}
                  </time>
                  <button type="button" onClick={e.open}>
                    <b>{e.label}</b>
                    <span>{e.detail}</span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="暂无可见动态"
            />
          )}
          <footer>
            {context.can_open && (
              <Button
                icon={<SafetyCertificateOutlined aria-hidden />}
                disabled={locked}
                onClick={() => onCreate('Assessment')}
              >
                开立评估
              </Button>
            )}
            <Button
              icon={<FileTextOutlined aria-hidden />}
              disabled={locked}
              onClick={onChart}
            >
              患者文书
            </Button>
          </footer>
        </ProCard>
      </div>
    </div>
  );
}
