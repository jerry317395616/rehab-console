import dayjs from 'dayjs';

export const rules = {
  confirmation: [
    '确认信息异常',
    '请开单医师核对已确认版本、医嘱内容和确认记录。',
  ],
  inconsistent: [
    '次数待核对',
    '次数超出计划或任务与治疗记录不一致，请核对执行记录。',
  ],
  invalid: ['资料不完整', '核对就诊关联、有效期、频次和计划次数。'],
  returned: ['分派退回', '请在退回待处理中核对治疗组、责任人及资质。'],
  rejected: ['医嘱退回', '请开单医师在医生工作站核对退回原因。'],
  expired: ['到期未完成', '有效期已过，请核对已执行记录和后续安排。'],
  overlap: [
    '同项目重叠',
    '同一次就诊有多条同项目的已下达医嘱今天有效，请与开单医师核对。',
  ],
  review: ['待确认', '请核对医嘱复核流程和确认进度。'],
  expiring: [
    '临近到期',
    '今天至未来 3 天内到期，仍有剩余可约次数，请核对后续安排。',
  ],
  unassigned: ['待分派', '尚未落实责任治疗师，请在治疗分派核对。'],
  unbooked: [
    '待安排治疗',
    '已分派且有剩余次数，暂无占用中的治疗任务或记录，请核对分派生效时间和预约。',
  ],
  scheduled_stop: [
    '已登记停嘱',
    '请核对已登记的停嘱时间和后续预约，停嘱及改约需单独办理。',
  ],
} as const;
export const orderStatus = {
  Authorized: '已下达',
  'Pending Review': '待复核',
  'Awaiting Signature': '待确认',
  Rejected: '已退回',
};
export const dispatchStatus = {
  pending: '待分派',
  assigned: '已分派',
  returned: '退回待处理',
};
export type Signal = keyof typeof rules;
export type Order = {
  name: string;
  department: string;
  project: string;
  start: string;
  end: string | null;
  planned: number;
  reserved: number | null;
  completed: number | null;
  remaining: number | null;
  status: keyof typeof orderStatus;
  stop: 'Scheduled' | 'Stopped' | null;
  dispatch: keyof typeof dispatchStatus | null;
  flags: Signal[];
};
export type Scope = {
  companies: string[];
  departments: string[];
  projects: string[];
  pinned: boolean;
};
export type Filter = {
  company: string;
  department: string;
  project: string;
  days: number;
};
type Counts = { total: number; flagged: number };
export type Analysis = {
  carry: number;
  trend: (Counts & { date: string })[];
  projects: (Counts & { project: string })[];
};
export type Board = Omit<Filter, 'days'> & {
  start: string;
  end: string;
  as_of: string;
  timezone: string;
  rows: Order[];
  analysis: Analysis | null;
};

const text = (value: unknown) => typeof value === 'string' && !!value.trim();
const date = (value: string) =>
  text(value) && dayjs(value).format('YYYY-MM-DD') === value;
const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
const counts = (p: Counts) =>
  count(p.total) && count(p.flagged) && p.flagged <= p.total;
export function validScope(scope: Scope) {
  return (
    typeof scope.pinned === 'boolean' &&
    [scope.companies, scope.departments, scope.projects].every(
      (list) => Array.isArray(list) && list.every(text),
    ) &&
    (!scope.pinned ||
      (scope.companies.length === 1 && scope.departments.length === 1))
  );
}
export function validBoard(data: Board, filter: Filter) {
  if (
    data.company !== filter.company ||
    data.department !== filter.department ||
    data.project !== filter.project ||
    !text(data.as_of) ||
    !text(data.timezone) ||
    !date(data.start) ||
    !date(data.end) ||
    dayjs(data.end).diff(data.start, 'day') !== filter.days - 1 ||
    !Array.isArray(data.rows) ||
    data.rows.length > 200
  )
    return false;
  if (
    !data.rows.every(
      (r) =>
        r &&
        text(r.name) &&
        text(r.project) &&
        text(r.department) &&
        (!data.department || data.department === r.department) &&
        (!data.project || data.project === r.project) &&
        date(r.start) &&
        (r.end === null || date(r.end)) &&
        Number.isSafeInteger(r.planned) &&
        [r.reserved, r.completed, r.remaining].every(
          (n) => n === null || count(n),
        ) &&
        Object.hasOwn(orderStatus, r.status) &&
        (r.dispatch === null || Object.hasOwn(dispatchStatus, r.dispatch)) &&
        [null, 'Stopped', 'Scheduled'].includes(r.stop) &&
        Array.isArray(r.flags) &&
        r.flags.every((s) => typeof s === 'string' && Object.hasOwn(rules, s)),
    ) ||
    new Set(data.rows.map((r) => r.name)).size !== data.rows.length
  )
    return false;
  const a = data.analysis;
  return (
    a === null ||
    !!(
      a &&
      count(a.carry) &&
      Array.isArray(a.trend) &&
      a.trend.length === filter.days &&
      a.trend.every(
        (t, i) =>
          t &&
          counts(t) &&
          t.date === dayjs(data.start).add(i, 'day').format('YYYY-MM-DD'),
      ) &&
      a.trend.reduce((s, t) => s + t.total, a.carry) === data.rows.length &&
      Array.isArray(a.projects) &&
      a.projects.every((p) => p && text(p.project) && counts(p)) &&
      a.projects.reduce((s, p) => s + p.total, 0) === data.rows.length &&
      a.projects.reduce((s, p) => s + p.flagged, 0) ===
        data.rows.filter((r) => r.flags.length).length
    )
  );
}
