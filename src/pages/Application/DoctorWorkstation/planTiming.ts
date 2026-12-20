import dayjs from 'dayjs';
import type { PlanForm, PlanLine, Schedule } from './pathway';
import type { Choice } from './service';

export type Relative = Pick<PlanLine, 'therapy_type' | 'sessions'> & {
  first: number;
  last: number;
  review_day: number | null;
  schedule: Schedule;
};
export type Pattern = { span: number; review_day: number; items: Relative[] };
export type Preset = {
  id: string;
  version: number;
  title: string;
  scope: 'personal' | 'department';
  author: string;
  own: boolean;
  status: 'active' | 'pending' | 'returned';
  favorite: boolean;
  reviewable: boolean;
  note?: string;
  blocker?: string;
  body?: Pattern;
};
export const formatDay = (v: unknown) =>
  v && dayjs(v as string).isValid()
    ? dayjs(v as string).format('YYYY-MM-DD')
    : '';
export const display = (s: Schedule) =>
  `${s.period_kind === 'Rolling' ? '滚动' : '固定'}每 ${s.period_days} 天最多 ${s.period_limit} 次`;
export const plus = (start: string, n: number) =>
  dayjs(start)
    .add(n - 1, 'day')
    .format('YYYY-MM-DD');
export const offset = (d: string, start: string) =>
  d && start ? dayjs(d).diff(dayjs(start), 'day') + 1 : 0;
export const capacity = (days: number, s?: Schedule) =>
  s?.period_days && s.period_limit && days > 0
    ? Math.ceil(days / s.period_days) * s.period_limit
    : 0;

export function pattern(data: PlanForm, projects: Choice[]): Pattern {
  const start = formatDay(data.starts_on);
  const span = offset(formatDay(data.ends_on), start);
  const review_day = offset(formatDay(data.review_on), start);
  if (span < 1 || review_day < 1 || review_day > span)
    throw Error('请先核对方案起止日期和复评日期。');
  const items = data.items.map((line, i) => {
    const first = line.starts_on ? offset(formatDay(line.starts_on), start) : 1;
    const last = line.ends_on ? offset(formatDay(line.ends_on), start) : span;
    const review = line.review_on
      ? offset(formatDay(line.review_on), start)
      : null;
    const { therapy_type, sessions, schedule: s } = line;
    const limits = projects.find(
      (p) => p.value === therapy_type,
    )?.duration_defaults;
    if (
      !s ||
      !s.period_kind ||
      !s.period_days ||
      !s.period_limit ||
      !limits ||
      !s.planned_duration ||
      !sessions
    )
      throw Error(`请先完善第 ${i + 1} 项治疗的项目、频次、次数及单次时长。`);
    if (
      first < 1 ||
      last > span ||
      first > last ||
      (review !== null && (review < first || review > last))
    )
      throw Error(`第 ${i + 1} 项的周期或复评日期超出范围。`);
    if (
      s.planned_duration < limits.duration_min ||
      s.planned_duration > limits.duration_max ||
      sessions > capacity(last - first + 1, s)
    )
      throw Error(`第 ${i + 1} 项的时长或计划次数超出范围。`);
    const { period_kind, period_days, period_limit, planned_duration } = s;
    return {
      therapy_type,
      sessions,
      first,
      last,
      review_day: review,
      schedule: { period_kind, period_days, period_limit, planned_duration },
    };
  });
  return { span, review_day, items };
}
export function expand(
  body: Pattern,
  start: string,
  projects: Choice[],
  team?: string,
  goals?: string[],
) {
  return {
    starts_on: start,
    ends_on: plus(start, body.span),
    review_on: plus(start, body.review_day),
    items: body.items.map((r) => ({
      therapy_type: r.therapy_type,
      sessions: r.sessions,
      schedule: { ...r.schedule },
      starts_on: r.first === 1 ? undefined : plus(start, r.first),
      ends_on: r.last === body.span ? undefined : plus(start, r.last),
      review_on: r.review_day ? plus(start, r.review_day) : undefined,
      responsible_role:
        projects.find((p) => p.value === r.therapy_type)?.execution_role ||
        'Rehab Therapist',
      goal_ids: goals?.length === 1 ? [goals[0]] : [],
      team,
    })),
  };
}
