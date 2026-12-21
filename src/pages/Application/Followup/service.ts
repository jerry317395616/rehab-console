import { request } from '@umijs/max';
import { statusOf } from '@/services/rehab/auth';

export type View = 'inbox' | 'admissions' | 'plans' | 'records' | 'templates';
export type Kind = 'Plan' | 'Record' | 'Task' | 'Template';
export type Target = { kind: Kind; name: string; review?: boolean };
export type Meta = {
  name: string;
  modified: string;
  status: string;
  company: string;
  title: string;
  patient: string;
  patient_name: string;
  assigned_to: string;
  assigned_role: string;
  followup_plan: string;
  inpatient_record: string;
  due_on: string;
  node_label: string;
  starts_on: string;
  contact_basis: string;
  discharged_at: string;
  followup_type: string;
  reference: string;
  version: number;
  outcome: string;
  performed_at: string;
  recorded_by: string;
  followup_task: string;
  close_reason: string;
  review_note: string;
  retirement_reason: string;
  closed_reason: string;
};
export type Row = Meta & {
  kind?: 'contact' | 'revisit';
  record_name?: string;
  discharge_datetime?: string;
  medical_department?: string;
  progress?: { total: number; Completed: number };
};
export type Page = {
  rows?: Row[];
  plans?: Row[];
  admissions?: Row[];
  total: number;
  page_size: number;
  people?: Record<string, string>;
};
export type Inbox = Page & {
  due: number;
  overdue: number;
  upcoming: number;
  revisits: number;
  all: number;
  today: string;
};
export type Options = {
  actor: string;
  can_plan: boolean;
  can_review: boolean;
  source_read_allowed: boolean;
  companies: { name: string }[];
  timezone: string;
  server_time: string;
  templates: Meta[];
  assignees: { name: string; full_name: string; role: string }[];
  source?: {
    inpatient_record: string;
    patient: string;
    patient_name: string;
    company: string;
    discharged_at: string;
  };
};
export type Question = {
  key: string;
  label: string;
  required: boolean;
  kind: 'YesNo' | 'Text' | 'Choice' | 'MultiChoice' | 'Scale';
  choices: string[];
  source?: unknown;
  scale?: {
    minimum: number;
    maximum: number;
    step: number;
    unit: string;
    lower_label: string;
    upper_label: string;
  };
};
export type Rules = {
  schema: string;
  mode: 'Fixed' | 'Nodes' | 'Combined';
  interval_days: number | null;
  repeat_count: number | null;
  questions: Question[];
  nodes: { key: string; offset_days: number; label: string }[];
};
export type Values = {
  performed_at?: string | null;
  method?: string;
  outcome?: string;
  respondent?: string;
  relationship?: string;
  identity_confirmed?: boolean | null;
  answers: Record<string, unknown>;
  summary?: string;
  needs_action?: string;
  action_plan?: string;
  early_reason?: string;
  revisit_on?: string;
  home?: { program: string; precautions: string; feedback: string };
};
type Base = {
  people: Record<string, string>;
  current_patient_name: string;
  source_valid: boolean;
  source_error?: string;
};
export type Template = Base & {
  template: Meta;
  rules: Rules;
  can_edit: boolean;
  can_change: boolean;
  can_publish: boolean;
};
export type Plan = Base & {
  plan: Meta;
  tasks: Meta[];
  policy: {
    rules: Rules;
    reference: string;
    template?: { name: string; version: number; customized?: boolean };
  };
  capabilities: {
    can_confirm: boolean;
    can_manage: boolean;
    can_stop_contact: boolean;
  };
};
export type Attempt = Base & {
  record: Meta;
  values: Values;
  snapshot: { questions: Question[] };
  revisit_review?: {
    visit_checked?: boolean;
    actor: string;
    event_time: string;
    reason: string;
  };
};
export type Task = Base & {
  task: Meta;
  plan: Meta;
  inpatient_record: string;
  snapshot: { questions: Question[] };
  contact: { mobile?: string; phone?: string };
  history: Meta[];
  history_has_more: boolean;
  draft?: Attempt;
  capabilities: { can_record: boolean; can_manage: boolean };
};
export type Details = {
  Task: Task;
  Plan: Plan;
  Record: Attempt;
  Template: Template;
};
export const states: Record<string, string> = {
  Draft: '草稿',
  Published: '已发布',
  Retired: '已停用',
  Active: '执行中',
  Closed: '已闭环',
  Terminated: '已终止',
  Submitted: '已归档',
  Discarded: '已弃用',
  Pending: '待随访',
  Completed: '已完成',
  'Not Completed': '未完成',
  Cancelled: '已取消',
  Superseded: '已替代',
};
export const outcomes: Record<string, string> = {
  Completed: '成功联系',
  NoAnswer: '未接通',
  Declined: '拒绝本次随访',
  Unable: '无法完成',
};
export const roles: Record<string, string> = {
  'Rehab Physician': '开单医师',
  'Rehab Nurse': '康复护士',
  'Rehab Therapist': '康复治疗师',
};
export const version = ({ name, modified }: Meta) => ({
  name,
  expected_modified: modified,
});
async function call<T>(method: string, data: object) {
  const reply = await request<{ message: T }>(
    `/api/method/rehab.followup_workspace_api.${method}`,
    { method: 'POST', data, skipErrorHandler: true },
  );
  return reply.message;
}
export const options = (inpatient_record?: string) =>
  call<Options>('options', { inpatient_record });
export const inbox = (bucket = 'all', page = 1, summary = 0) =>
  call<Inbox>('inbox', { bucket, page, summary });
export const queue = (
  view: View,
  search: string,
  status: string,
  page: number,
) => call<Page>('queue', { view, values: { search, status }, page });
export const detail = <K extends Kind>(kind: K, name: string) =>
  call<Details[K]>('detail', { doctype: `Rehab Followup ${kind}`, name });
export type Receipt = {
  accepted: boolean;
  target_name: string;
  target_doctype: string;
  result: Details[Kind];
};
export async function command(
  action: string,
  data: object,
  request_id: string,
) {
  try {
    return await call<Receipt>('command', { action, data, request_id });
  } catch (err) {
    const code = statusOf(err);
    if (code && code >= 400 && code < 500) throw err;
    const receipt = await call<Receipt>('receipt', { request_id }).catch(
      () => undefined,
    );
    if (receipt?.accepted) return receipt;
    throw err;
  }
}
export type Write = (
  action: string,
  data: object,
  next?: (receipt: Receipt) => Target | undefined,
) => Promise<void>;
export type Actions = {
  go: (page: Target) => void;
  write: Write;
  dirty: () => void;
  guard: (fn: () => void) => void;
  options: Options;
  busy: boolean;
};
