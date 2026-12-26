import { get, post } from '../ChargeCatalog/service';
import type {
  Row as Visit,
  Detail as VisitDetail,
} from '../PatientVisits/service';

const api = 'doctor_workstation';
export type Choice = {
  value: string;
  label: string;
  roles?: string[];
  category?: string;
  search_code?: string;
  sessions?: number;
  preferred?: boolean;
  order_term?: string;
  duration?: number;
  duration_defaults?: OrderDuration;
  execution_role?: string;
  duration_error?: string;
};
export type OrderDuration = {
  planned_duration: number;
  duration_min: number;
  duration_max: number;
};
export type Prescription = {
  specialty?: {
    points: { point: string; side: string }[];
    device_modes: { resource: string; mode: string }[];
    vr_scenes: { scene: string; difficulty: string }[];
  };
  schema: string;
  duration_min: number;
  duration_max: number;
  planned_duration?: number;
  period_kind: string;
  period_days: number;
  period_limit: number;
  gap_minutes: number;
  weekdays: number[];
  equipment: string;
  risk: {
    disposition: string;
    assessed_at: string;
    checks: { key: string; label: string; result: string; finding: string }[];
    precautions: string;
  };
};
export type ContinuationMode = 'renew' | 'adjust';
export type Continuation = {
  mode: ContinuationMode;
  source: string;
  modified: string;
  reason: string;
};
export type Baseline = Omit<Prior, 'order_term' | 'schedule'> & {
  modified: string;
  care_setting: string;
  frequency?: string;
  stop_at?: string | null;
  earliest?: string | null;
};
export type Preparation = {
  patient: string;
  key: string;
  baseline: Baseline;
  mode: ContinuationMode;
  schedule: Prior['schedule'];
};
export type OrderItem = {
  continuation?: Continuation;
  plan_ref?: import('./pathway').PlanReference;
  kind: 'Treatment' | 'Assessment';
  order_item?: string;
  therapy_type?: string;
  sessions?: number;
  order_term?: string;
  care_setting?: string;
  start_date?: string;
  end_date?: string;
  team?: string;
  clinical_reviewer?: string;
  assigned_therapist?: string;
  notes: string;
  prescription?: Prescription;
  execution_role?: string;
  overlap_reason?: string;
  reuse_order?: string;
  template?: string;
  assignee?: string;
  role?: string;
  stage?: string;
  due_date?: string;
  route_department?: string;
  package_id?: string;
  package_version?: number;
  reuse_assessment?: boolean;
};
export type Frequency = Partial<
  Pick<
    Prescription,
    | 'planned_duration'
    | 'duration_min'
    | 'duration_max'
    | 'period_days'
    | 'period_kind'
    | 'period_limit'
  >
> & { risk_notice?: 'Precautions' | 'Do Not Treat' };
export type OrderSummary = Frequency &
  Pick<
    OrderItem,
    | 'kind'
    | 'order_item'
    | 'therapy_type'
    | 'start_date'
    | 'end_date'
    | 'sessions'
    | 'template'
    | 'stage'
    | 'due_date'
  >;
export type OrderRow = import('./stopStatus').StopInfo & {
  name: string;
  doctype: string;
  kind: string;
  title: string;
  status: string;
  modified: string;
  author: string;
  reviewer: string;
  reviewer_name?: string;
  created_at?: string;
  execution_stage?:
    | 'Scheduled'
    | 'Accepted'
    | 'Completed'
    | 'Reserved'
    | 'Running'
    | 'Ended'
    | 'Interrupted'
    | 'Awaiting Assignment'
    | 'Awaiting Booking'
    | null;
  order_items?: OrderSummary[];
  progress?: {
    planned: number;
    completed: number;
    reserved: number;
    remaining: number;
  } | null;
  can_edit: boolean;
  awaiting_department?: boolean;
  can_review: boolean;
  can_cancel: boolean;
  can_stop: boolean;
  attention?: string[];
  order_term?: string;
  can_continue?: boolean;
  continued_from?: { mode: ContinuationMode; name: string };
  continued_to?: string;
};
export type PatientSource = { kind: VisitKind; today: boolean };
export type Options = {
  can_review_scales?: boolean;
  can_review_templates?: boolean;
  can_review_plans?: boolean;
  followup?: boolean;
  followup_inbox?: boolean;
  outpatient_followup?: boolean;
  patient_sources: PatientSource[];
  doctor: Choice[];
  can_open: boolean;
  can_review: boolean;
  notice: string;
  site_now: string;
  timezone: string;
};
export type Context = {
  allergy?: {
    state: 'unknown' | 'unavailable' | 'recorded';
    text?: string;
    updated?: string;
  } | null;
  context: {
    key: string;
    modified: string;
    patient: string;
    company: string;
    department: string;
  };
  visit: VisitDetail;
  records: OrderRow[];
  can_open: boolean;
  assessment_history: {
    name: string;
    assessment_template: string;
    stage: string;
    status: string;
    assessed_at?: string;
    template_name_snapshot?: string;
    total_score?: number | null;
    scale_min?: number;
    scale_max?: number;
    series_key?: string;
    direction?: 'HigherBetter' | 'HigherWorse' | 'Descriptive';
    patient_encounter?: string;
    inpatient_record?: string;
  }[];
  history_truncated: boolean;
};
export type AssessmentPoint = Context['assessment_history'][number];
export type OrderDetail = {
  row: OrderRow;
  content: Record<string, unknown> & { items?: OrderItem[] };
  events?: Record<string, unknown>[];
  tasks?: Record<string, unknown>[];
  opening_sources?: (Pick<OrderRow, 'name' | 'doctype'> & {
    creation: string;
    positions?: number[];
    plans?: {
      name: string;
      title: string;
      revision: number;
      episode: string;
      line: number;
      status: string;
    }[];
  })[];
};
export type Draft = {
  name: string;
  modified: string;
  items: OrderItem[];
  status: string;
};
export type PreviewRow = {
  index: number;
  item: OrderItem;
  action: string;
  batch_overlaps?: number[];
  baseline?: Baseline;
  review_required?: boolean;
  review_reason?: string;
  candidates: { name: string; status: string }[];
};
export function submitLabel(rows: PreviewRow[] = []) {
  const newOrders = rows.filter(
    (row) => row.action === 'New' || row.action === 'New Assessment Order',
  );
  if (!newOrders.length) return '确认引用';
  if (newOrders.every((row) => row.review_required === true)) return '提交复核';
  if (newOrders.every((row) => row.review_required === false))
    return '确认并下达';
  return '确认逐项办理';
}
export type Preview = {
  token: string;
  action: string;
  notice: string;
  summary: {
    patient_name?: string;
    key?: string;
    rows?: PreviewRow[];
    row?: OrderRow;
    booking_order?: {
      patient_name: string;
      therapy_type: string;
      sessions_planned: number;
      start_date: string;
      end_date?: string;
      clinical_notes?: string;
    };
    reason?: string;
    decision?: string;
    effective_at?: string;
    plan?: Record<string, unknown>;
  };
};
export type Receipt = {
  name?: string;
  status?: string;
  found?: boolean;
  message?: string;
  blocked?: boolean;
};
export const riskCheckResults: Record<string, string> = {
  Clear: '已核对，可按要求治疗',
  Precaution: '需注意',
  Contraindicated: '存在禁忌',
  Unknown: '尚未核实',
};
export const states: Record<string, string> = {
  Draft: '草稿',
  'Pending Review': '待医生复核',
  'Awaiting Signature': '待核对原确认',
  'Pending Signature': '待核对原确认',
  Authorized: '已下达',
  Returned: '已退回',
  Rejected: '已驳回',
  Cancelled: '已撤销',
  Completed: '已完成',
  Assigned: '待评估',
  'In Progress': '评估中',
  Scheduled: '已排程',
  Accepted: '已接单',
  Effective: '生效中',
};
export const kindName = (kind: string) =>
  ({
    Treatment: '康复医嘱',
    Assessment: '评估医嘱',
    AssessmentOrder: '评估医嘱',
    OrderDraft: '组合草稿',
  })[kind] || kind;
export const options = () => get<Options>(api, 'get_options');
export type PatientChoice = Pick<
  Visit,
  'patient' | 'patient_name' | 'sex' | 'age'
>;
export type PatientEncounter = Pick<
  Visit,
  | 'key'
  | 'name'
  | 'kind'
  | 'patient_name'
  | 'company'
  | 'department'
  | 'date'
  | 'time'
  | 'reception_state'
  | 'status'
>;
export type VisitKind = Visit['kind'];
export type PatientScope = 'mine' | 'authorized';
export type VisitView = 'today' | 'current' | 'history';
type PickerQuery = {
  kind: VisitKind;
  scope: PatientScope;
  current: number;
  page_size: number;
};
export const patientChoices = (
  params: PickerQuery & { keyword: string; view: VisitView },
) =>
  get<{ data: PatientChoice[]; total: number }>(
    api,
    'get_patient_choices',
    params,
  );
export const patientEncounters = (params: PickerQuery & { patient: string }) =>
  get<{ data: PatientEncounter[]; total: number }>(
    api,
    'get_patient_encounters',
    params,
  );
export const context = (key: string) =>
  get<Context>(api, 'get_context', { key });
export type ReviewRequirement = {
  required: boolean;
  reason: string;
  execution_role_label?: string;
};
export const reviewRequirement = (
  key: string,
  kind: OrderItem['kind'],
  project: string,
  orderItem?: string,
) =>
  get<ReviewRequirement>(api, 'get_review_requirement', {
    key,
    kind,
    ...(kind === 'Treatment'
      ? { therapy_type: project, order_item: orderItem }
      : { template: project }),
  });
type ReferenceFilters = { therapy_type?: string; care_setting?: string };
export const references = (
  key: string,
  kind: string,
  keyword = '',
  filters?: ReferenceFilters,
) => get<Choice[]>(api, 'references', { key, kind, keyword, ...filters });
export const save = (data: unknown) => post<Draft>(api, 'save_draft', data);
export const prepareContinuation = (
  ctx: Context['context'],
  row: OrderRow,
  mode: ContinuationMode,
) =>
  get<Preparation>(api, 'prepare_continuation', {
    patient: ctx.patient,
    key: ctx.key,
    name: row.name,
    modified: row.modified,
    mode,
  });
export const previewSubmit = (data: unknown) =>
  post<Preview>(api, 'preview_submit', data);
export const previewAction = (data: unknown) =>
  post<Preview>(api, 'preview_action', data);
export const confirm = (data: unknown) => post<Receipt>(api, 'confirm', data);
export const receipt = (request_id: string) =>
  get<Receipt>(api, 'get_receipt', { request_id });
export const order = ({ name, doctype }: Pick<OrderRow, 'name' | 'doctype'>) =>
  get<OrderDetail>(api, 'get_order', { name, doctype });
export const editOriginal = (
  row: OrderRow,
  request_id: string,
  reason?: string,
) =>
  post<Draft>(api, 'edit_original', {
    name: row.name,
    doctype: row.doctype,
    modified: row.modified,
    request_id,
    reason,
  });
export const assessment = (name: string) =>
  get<Record<string, unknown>>(api, 'get_assessment', { name });

export type Bundle = {
  id: string;
  title: string;
  projects: string[];
  unavailable?: boolean;
  version?: number;
};
export type Preferences = {
  version: string;
  favorites: string[];
  bundles: Bundle[];
};
export type Library = Preferences & { projects: Choice[]; recent: string[] };
export type Prior = Required<
  Pick<
    OrderItem,
    | 'therapy_type'
    | 'order_item'
    | 'sessions'
    | 'start_date'
    | 'end_date'
    | 'order_term'
  >
> & {
  name: string;
  schedule: Pick<
    Prescription,
    | 'period_days'
    | 'period_limit'
    | 'period_kind'
    | 'gap_minutes'
    | 'equipment'
    | 'weekdays'
  >;
};
export type PreferenceChange =
  | { action: 'favorite' | 'unfavorite'; project: string }
  | { action: 'save'; id?: string; title: string; projects: string[] }
  | { action: 'remove'; id: string };
const library = 'doctor_library';
export const picker = (key: string, care_setting: string) =>
  get<Library>(library, 'picker', { key, care_setting });
export const preference = (
  key: string,
  care_setting: string,
  version: string,
  change: PreferenceChange,
) =>
  post<Preferences>(library, 'preference', {
    key,
    care_setting,
    version,
    ...change,
  });
export const priorOrders = (key: string, care_setting: string) =>
  get<Prior[]>(library, 'history', { key, care_setting });
export const published = (key: string, care_setting: string) =>
  get<{ available: boolean; bundles: Bundle[] }>(library, 'packages', {
    key,
    care_setting,
  });
