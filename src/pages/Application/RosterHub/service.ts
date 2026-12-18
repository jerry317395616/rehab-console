import dayjs from 'dayjs';
import { get, post } from '../ChargeCatalog/service';
import { type Choice, kinds, type Options } from '../RosterPlans/service';
import type { Row } from '../RosterSlots/service';
export type Scope = { company: string; department: string };
export type Settings = Options & {
  default_scope?: Scope;
  site_now?: string;
  timezone: string;
};
export type Period = { start: string; end: string };
export type Template = { label: string; kind: string; periods: Period[] };
export type Plan = {
  label: string;
  name: string;
  modified: string;
  revision: number;
  starts_on: string;
  ends_on: string;
  staff: Choice[];
  can_generate: boolean;
  can_write: boolean;
  days: number;
  templates: Template[];
  notice: string;
  configured: boolean;
  last_run: string;
  last_count: number;
};
export type Slot = Row & {
  minutes: number | null;
  booked: number | null;
  changed: boolean;
};
export type Rule = Period & {
  date: string;
  plan: string;
  therapist: string;
  passed: boolean;
  kind: string;
  projects: string[];
  state: 'missing' | 'changed' | 'matched';
};
export type Finding = {
  kind: string;
  text: string;
  plan?: string;
  slot?: string;
  therapist?: string;
  date?: string;
  target: string;
};
export type Coverage = Choice & { days: string[] };
export type Board = {
  site_now?: string;
  start: string;
  end: string;
  plans: Plan[];
  staff: Choice[];
  rows: Slot[];
  rules: Rule[];
  issues: Finding[];
  coverage: Coverage[];
  can_load: boolean;
};
export const operations = {
  add: '批量排班',
  copy: '复制上周',
  time: '调整时段',
  append: '追加项目',
  remove: '移除项目',
  sync: '同步计划',
  disable: '停用班次',
};
export type Mode = keyof typeof operations;
export type PeriodChange = { time: string; kind: string; projects: string[] };
export type Report = {
  token: string;
  can_confirm: boolean;
  rows: {
    date: string;
    person: string;
    before?: PeriodChange;
    after?: PeriodChange;
    issue?: string;
    skip?: boolean;
    note?: string;
    booked?: number;
  }[];
};
export const options = () => get<Settings>('roster_board', 'options');
export const weekly = (scope: Scope, start: string) =>
  get<Board>('roster_board', 'week', { ...scope, start });
export const configure = (plan: Plan, values: Record<string, unknown>) =>
  post('roster_renewal', 'configure', {
    name: plan.name,
    modified: plan.modified,
    ...values,
  });
export const preview = (data: Record<string, unknown>) =>
  post<Report>('roster_batch', 'preview', data);
export const confirm = (token: string) =>
  post<{ count: number }>('roster_batch', 'confirm', { token });
export const title = (k: string) => kinds[k as keyof typeof kinds] || k;
export const iso = (d: dayjs.Dayjs) => d.format('YYYY-MM-DD');
export const monday = (date: string) =>
  iso(dayjs(date).subtract((dayjs(date).day() + 6) % 7, 'day'));
export const clock = (r: Row) =>
  r.starts_at.slice(11, 16) + '–' + r.ends_at.slice(11, 16);
export const sum = (
  rows: Slot[],
  key: 'booked' | 'available_minutes' | 'minutes',
) => rows.reduce((v, r) => v + (r[key] || 0), 0);
export function summarize(data: Board, user?: string) {
  const rows = data.rows.filter(
    (r) => r.enabled && (!user || user === r.therapist),
  );
  const available = sum(rows, 'available_minutes'),
    minutes = sum(rows, 'minutes');
  return {
    shifts: rows.filter((r) => r.available_minutes > 0).length,
    available,
    booked: data.can_load ? sum(rows, 'booked') : null,
    minutes,
    percent:
      data.can_load && available
        ? Math.round((minutes * 100) / available)
        : null,
  };
}
export const presets: Template[] = [
  {
    label: '正常班',
    kind: 'Work',
    periods: [
      { start: '08:00', end: '12:00' },
      { start: '14:00', end: '18:00' },
    ],
  },
  {
    label: '上午班',
    kind: 'Work',
    periods: [{ start: '08:00', end: '12:00' }],
  },
  {
    label: '下午班',
    kind: 'Work',
    periods: [{ start: '14:00', end: '18:00' }],
  },
  { label: '晚班', kind: 'Work', periods: [{ start: '18:00', end: '21:00' }] },
  {
    label: '全天班',
    kind: 'Work',
    periods: [{ start: '08:00', end: '18:00' }],
  },
  { label: '值班', kind: 'Duty', periods: [{ start: '08:00', end: '18:00' }] },
  { label: '休息', kind: 'Rest', periods: [{ start: '08:00', end: '18:00' }] },
  { label: '请假', kind: 'Leave', periods: [{ start: '08:00', end: '18:00' }] },
];
