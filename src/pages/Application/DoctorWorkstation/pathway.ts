import { get, post } from '../ChargeCatalog/service';
import type { Choice } from './service';
export type Bound = { patient: string; key: string };
export type Stage = 'Initial' | 'Interim' | 'Final';
export type Activity = 'idle' | 'dirty' | 'saving';
export type Report = {
  name: string;
  stage: Stage;
  link_candidate?: string;
  status: string;
  assessment_template: string;
  template_name_snapshot?: string;
  due_date?: string;
  assessed_at?: string;
  total_score?: number | null;
  conclusion?: string;
};
export type PlanReference = {
  plan: string;
  episode: string;
  line: number;
  modified: string;
};
export type Schedule = {
  period_kind: 'Calendar' | 'Rolling';
  period_days: number;
  period_limit: number;
  planned_duration: number;
};
export type PlanLine = {
  schedule?: Schedule;
  goal_ids?: string[];
  linked?: {
    name?: string;
    status?: string;
    stop_state?: string;
    restricted?: boolean;
  };
  therapy_type: string;
  team: string;
  purpose: string;
  frequency: string;
  resource: string;
  responsible_role: string;
  sessions: number;
  starts_on: string;
  ends_on: string;
  review_on?: string;
  reuse_order?: string;
};
export type PlanForm = {
  preset_origin?: { id: string; version: number; title: string; scope: string };
  title: string;
  starts_on: string;
  ends_on: string;
  review_on: string;
  goals: string[];
  items: PlanLine[];
  assessment?: string;
  reason?: string;
  clinical_note?: string;
};
export type Plan = {
  name: string;
  title: string;
  revision: number;
  modified: string;
  status: string;
  author: string;
  reviewer?: string;
  reviewable: boolean;
  own: boolean;
  previous?: string;
  content: PlanForm;
  editable: boolean;
  can_revise: boolean;
  decision_note?: string;
  history?: {
    actor: string;
    action: string;
    at: string;
    note?: string;
    assessment?: string;
    restricted?: boolean;
    next_review?: string | null;
  }[];
};
export type Metric = {
  label: string;
  unit: string;
  baseline: number;
  target: number;
};
export type GoalReading = {
  id?: string;
  outcome: string;
  actor?: string;
  assessment?: string;
  actual?: number | null;
  percent?: number | null;
  observation: string;
  recommendations: string;
  reason?: string;
  observed_at: string;
};
export type GoalStatus = {
  outcome?: string;
  metric?: Metric | null;
  evaluation?: GoalReading;
  evaluation_restricted?: boolean;
};
export type Goal = GoalStatus & {
  goal_type?: string;
  parent?: string;
  name: string;
  modified: string;
  title: string;
  target: string;
  due_on: string;
  baseline: string;
  method: string;
  initial_problem?: import('./initial').Diagnosis & {
    domain?: string;
    severity?: string;
    priority?: string;
    title: string;
    scale: string;
    date: string;
    score: number;
    version?: string;
    number: string;
  };
  baseline_observation: string;
};
export type Checkpoint = {
  plan: string;
  day: string;
  remaining: number;
  lines: number[];
  candidate?: string | null;
  continued?: boolean;
};
export type InterimAgenda = {
  nodes: Checkpoint[];
  reports: string[];
  pending: string[];
};
export type Revision = Bound & {
  episode: string;
  plan: string;
  modified: string;
  report: string;
};
export type Pathway = Bound & {
  finals?: string[] | null;
  interim?: InterimAgenda | null;
  now: string;
  chart?: { drafts: number; completed: number } | null;
  goals: Goal[];
  plans: Plan[];
  reports: Report[] | null;
  focus?: string;
  editable: boolean;
  teams: Choice[];
  episodes:
    | {
        name: string;
        title: string;
        status: string;
        responsible_team?: string;
        starts_on?: string;
        ends_on?: string;
      }[]
    | null;
  closure?: {
    assessments: string[];
    summaries: {
      name: string;
      status: string;
      title: string;
      followup?: string;
    }[];
  } | null;
  orders: {
    name: string;
    plans: string[];
    episode?: string;
    stop_state?: 'Stopped' | 'Scheduled';
  }[];
  plan_rights?: string[];
};
export type Trace = Bound & {
  summary?: {
    assignment?: string | null;
    booked: number;
    submitted: number;
    overdue: number;
    next_start?: string | null;
  };
  name: string;
  assignments:
    | {
        name: string;
        action: string;
        team?: string;
        therapist?: string;
        effective: string;
        active: boolean;
      }[]
    | null;
  tasks:
    | {
        name: string;
        status: string;
        starts: string;
        ends: string;
        therapist: string;
      }[]
    | null;
  sessions:
    | { name: string; body: string; title: string; starts?: string }[]
    | null;
};
export type Launch =
  | 'initialReport'
  | 'outcome'
  | 'course'
  | 'compare'
  | 'summary'
  | 'close'
  | 'handoff'
  | 'Treatment'
  | 'Assessment'
  | Stage;
export type Seed = {
  ref: PlanReference;
  rest?: Seed[];
  choice: Choice;
  line: PlanLine;
  title: string;
  care: string;
};
export type Panel = 'plans' | 'trace' | 'completion' | 'closure' | Stage;
export type Actions = {
  data: Pathway;
  bound: Bound;
  activity: Activity;
  onActivity: (state: Activity) => void;
  reload: () => void;
  jump: (action: Launch, seed?: Seed, assessment?: string) => void;
  panel: (key: Panel) => void;
  assess: (name: string) => void;
};
export const stages = {
  Initial: '初期评估',
  Interim: '中期评估',
  Final: '终期评估',
};
export const decisions: Record<string, string> = {
  Achieved: '已达成',
  'Partially Achieved': '部分达成',
  'Not Achieved': '未达成',
};
const api = 'doctor_pathway';
export const linkReassessment = (
  bound: Bound,
  episode: string,
  name: string,
  request: string,
) =>
  post<{ name: string; episode: string }>(api, 'link_reassessment', {
    ...bound,
    episode,
    name,
    request,
    confirmed: true,
  });
export async function linkCompleted(
  bound: Bound,
  episode: string,
  name: string,
  request: string,
) {
  const { link } = await post<{
    link: {
      name: string;
      episode: string;
      source_name: string;
      section: string;
      status: string;
    };
  }>('patient_outcome_console', 'apply', {
    patient: bound.patient,
    encounter: bound.key,
    episode,
    name,
    request,
    action: 'link_assessment',
    confirmed: true,
  });
  if (
    link?.source_name !== name ||
    link.section !== 'assessments' ||
    link.status !== 'Active'
  )
    throw new Error('未核实评估来源');
  return link;
}
export const workspace = (bound: Bound, episode?: string) =>
  get<Pathway>(api, 'workspace', { ...bound, episode });
export const tracking = (bound: Bound, name: string) =>
  get<Trace>(api, 'tracking', { ...bound, name });
export const reviewers = (
  bound: Bound,
  episode: string,
  name: string,
  keyword = '',
) => get<Choice[]>(api, 'reviewers', { ...bound, episode, name, keyword });
export const impact = (bound: Bound, episode: string, name: string) =>
  get<{ modified: string; notice: string; token: string }>(api, 'impact', {
    ...bound,
    episode,
    name,
  });
export const change = (
  bound: Bound,
  episode: string,
  request: string,
  values: Record<string, unknown>,
) =>
  post<{ name: string; status: string; request_id: string }>(api, 'change', {
    ...values,
    ...bound,
    episode,
    request,
  });
export function hasSuccessor(data: Pathway, p: Plan) {
  return data.plans.some(
    (next) =>
      next.previous === p.name &&
      ['Draft', 'Returned', 'Pending Review', 'Effective'].includes(
        next.status,
      ),
  );
}
export function canRevise(data: Pathway, p: Plan) {
  return (
    data.editable &&
    !!data.goals.length &&
    p.can_revise &&
    p.status === 'Effective' &&
    !hasSuccessor(data, p)
  );
}
export function status(data?: Pathway) {
  const course = data?.episodes?.find((e) => e.name === data.focus);
  const signed = data?.plans.filter((p) => p.status === 'Effective') ?? [];
  const summary = data?.closure?.summaries.find((s) => s.status === 'Archived');
  const submitted = data?.reports?.filter(
    (r) =>
      r.status === 'Completed' &&
      (r.stage !== 'Interim' || data.interim?.reports.includes(r.name)) &&
      (r.stage !== 'Final' || data.finals?.includes(r.name)),
  );
  const finals = submitted?.filter((r) => r.stage === 'Final') ?? [];
  const linked = finals.some((r) =>
    data?.closure?.assessments.includes(r.name),
  );
  return { course, signed, summary, submitted, linked };
}
