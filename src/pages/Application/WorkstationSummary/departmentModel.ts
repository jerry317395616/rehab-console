import dayjs from 'dayjs';
import { rules, type Signal } from './qualityModel';

export type WindowFilter = {
  company: string;
  department: string;
  days: 7 | 14 | 30;
};
type Section<T> =
  | { state: 'ok'; data: T }
  | { state: 'limit' | 'restricted' | 'unverified' };
type Execution = {
  orders: number;
  planned: number;
  completed: number;
  reserved: number;
};
export type Orders = Execution & {
  excluded: number;
  flagged: number;
  signals: { code: Signal; count: number }[];
  projects: (Execution & { project: string })[];
};
export type Work = {
  executions: number;
  patients: number;
  minutes: number;
  workers: {
    label: string;
    patients: number;
    outpatient: number;
    inpatient: number;
    executions: number;
    minutes: number;
  }[];
};
type Change = {
  improved: number;
  same: number;
  declined: number;
  unknown: number;
};
export type Outcomes = Change & {
  unmatched: number;
  scales: (Change & { title: string; version: string })[];
};
export type Contact = {
  completed: number;
  pending: number;
  overdue: number;
  failed: number;
};
export type DepartmentReport = {
  company: string;
  department: string;
  start: string;
  end: string;
  timezone: string;
  as_of: string;
  orders: Section<Orders>;
  workload: Section<Work>;
  outcomes: Section<Outcomes>;
  outpatient: Section<Contact>;
  inpatient: Section<Contact>;
};
export type OnDispatch = (key: 'dispatch' | 'returned') => void;
const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
const count = (v: number) => Number.isSafeInteger(v) && v >= 0;
const duration = (v: number) => Number.isFinite(v) && v >= 0;
function section<T>(part: Section<T>, valid: (row: T) => boolean) {
  return part?.state === 'ok'
    ? !!part.data && valid(part.data)
    : ['restricted', 'unverified', 'limit'].includes(part?.state) &&
        !('data' in part);
}
function execution(o: Execution) {
  return (
    !!o &&
    [o.orders, o.planned, o.completed, o.reserved].every(count) &&
    o.orders <= o.planned &&
    o.completed + o.reserved <= o.planned
  );
}
function orders(row: Orders) {
  return (
    execution(row) &&
    count(row.excluded) &&
    count(row.flagged) &&
    row.flagged <= row.excluded + row.orders &&
    Array.isArray(row.signals) &&
    row.signals.every(
      (s) =>
        !!s &&
        Object.hasOwn(rules, s.code) &&
        count(s.count) &&
        s.count > 0 &&
        s.count <= row.flagged,
    ) &&
    new Set(row.signals.map((s) => s.code)).size === row.signals.length &&
    row.signals.reduce((n, s) => n + s.count, 0) >= row.flagged &&
    Array.isArray(row.projects) &&
    row.projects.every((p) => execution(p) && text(p.project)) &&
    (['orders', 'planned', 'completed', 'reserved'] as const).every(
      (key) => row.projects.reduce((n, p) => n + p[key], 0) === row[key],
    )
  );
}
function work(row: Work) {
  return (
    count(row.executions) &&
    count(row.patients) &&
    row.patients <= row.executions &&
    duration(row.minutes) &&
    Array.isArray(row.workers) &&
    row.workers.every(
      (w) =>
        !!w &&
        text(w.label) &&
        [w.executions, w.patients, w.outpatient, w.inpatient].every(count) &&
        w.executions === w.outpatient + w.inpatient &&
        w.patients <= w.executions &&
        duration(w.minutes),
    ) &&
    row.workers.reduce((a, w) => a + w.executions, 0) === row.executions
  );
}
function outcomes(row: Outcomes) {
  const keys = ['improved', 'same', 'declined', 'unknown'] as const;
  return (
    count(row.unmatched) &&
    Array.isArray(row.scales) &&
    row.scales.every(
      (s) =>
        !!s &&
        text(s.title) &&
        text(s.version) &&
        keys.every((k) => count(s[k])),
    ) &&
    keys.every(
      (k) =>
        count(row[k]) && row.scales.reduce((n, s) => n + s[k], 0) === row[k],
    )
  );
}
const contacts = (r: Contact) =>
  [r.pending, r.failed, r.completed, r.overdue].every(count) &&
  r.overdue <= r.pending;
export function validReport(
  r: DepartmentReport,
  q: WindowFilter,
  zone: string,
) {
  return (
    r?.company === q.company &&
    !!q.department &&
    r.department === q.department &&
    r.timezone === zone &&
    text(r.as_of) &&
    text(r.end) &&
    r.as_of.slice(0, 10) === r.end &&
    dayjs(r.end).format('YYYY-MM-DD') === r.end &&
    dayjs(r.end)
      .subtract(q.days - 1, 'day')
      .format('YYYY-MM-DD') === r.start &&
    section(r.orders, orders) &&
    section(r.workload, work) &&
    section(r.outcomes, outcomes) &&
    section(r.outpatient, contacts) &&
    section(r.inpatient, contacts)
  );
}
export function ratio(n: number, total: number) {
  if (!total) return '—';
  if (n === total) return '100%';
  if (!n) return '0%';
  const v = (n * 100) / total;
  if (v < 0.1) return '<0.1%';
  return v > 99.9 ? '>99.9%' : Number(v.toFixed(1)) + '%';
}
