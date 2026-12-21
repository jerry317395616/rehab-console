import { get, post } from '../ChargeCatalog/service';
import type { Context } from '../PatientOutcome/service';
import type { Values } from './service';

export type Action =
  | 'draft'
  | 'activate'
  | 'schedule'
  | 'contact'
  | 'review'
  | 'withdraw'
  | 'close';
export type Bucket =
  | 'due'
  | 'today'
  | 'week'
  | 'overdue'
  | 'revisit'
  | 'draft'
  | 'active'
  | 'history'
  | 'all';
export type Dates = {
  status: 'Draft' | 'Active' | 'Withdrawn' | 'Closed';
  due_on?: string | null;
  revisit_on?: string | null;
};
export type Patient = Context & {
  company: string;
  patient_name: string;
  course: string;
};
type Plan = Dates & {
  modified: string;
  title: string;
  purpose: string;
  basis: string;
  last_contact?: string;
};
export type Entry = Dates & {
  sequence: number;
  action: Action;
  at: string;
  actor: string;
  reason?: string;
  title?: string;
  purpose?: string;
  basis?: string;
  values?: Values;
  visit_checked?: boolean;
  reviewed_on?: string;
};
export type Detail = Patient & {
  masked_phone?: string | null;
  physician: string;
  modified: string;
  closed_at: string;
  plan: Plan | null;
  now: string;
  timezone: string;
  history: Entry[];
};
export type Inbox = {
  counts: Record<Bucket, number>;
  rows: (Patient & Dates)[];
  total: number;
  page_size: number;
  today: string;
};
const api = 'outpatient_followup';
export const pending = (bucket: Bucket = 'due', page = 1, summary = 0) =>
  get<Inbox>(api, 'inbox', { bucket, page, summary });
export const load = (ctx: Context) => get<Detail>(api, 'workspace', ctx);
export const change = (params: object) => post<Detail>(api, 'change', params);
export function matches(ctx: Context, d: Detail) {
  return (
    d?.patient === ctx.patient &&
    d.encounter === ctx.encounter &&
    d.episode === ctx.episode &&
    !!d.physician &&
    !!d.modified &&
    !!d.closed_at &&
    !!d.now &&
    Array.isArray(d.history) &&
    (!d.plan || !!d.plan.modified)
  );
}
export const actions: Record<Action, string> = {
  draft: '保存计划草稿',
  activate: '确认启用',
  schedule: '安排联系',
  contact: '登记随访',
  review: '核对复诊',
  withdraw: '停止联系',
  close: '结束计划',
};
export const status = {
  Draft: '草稿',
  Active: '执行中',
  Withdrawn: '已停止联系',
  Closed: '已闭环',
};
