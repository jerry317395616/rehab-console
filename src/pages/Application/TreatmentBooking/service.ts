import { get, post } from '../ChargeCatalog/service';
import type { Planning, Task } from '../TherapyCatalog/taskService';

export { errorMessage } from '../ChargeCatalog/feedback';

export type Choice = { value: string; label: string };
export type Filters = {
  patient?: string;
  date: string;
  company?: string;
  department?: string;
  therapist?: string;
  keyword?: string;
  status?: string;
};
export type Options = {
  scope_notice?: string;
  date: string;
  companies: Choice[];
  departments: Choice[];
  can_book: boolean;
};
type Period = { starts_at: string; ends_at: string };
type Segment = { start_minute: number; end_minute: number };
export type Booking = Period &
  Segment & {
    summary_only?: boolean;
    name: string;
    patient_name: string;
    therapy_type: string;
    therapist_label: string;
    assigned_to: string;
    room_label: string;
    rehab_order: string;
    status: string;
    lane: number;
    busy?: false;
  };
export type CalendarRow = {
  key: string;
  label: string;
  shifts: Segment[];
  lanes: number;
  events: (Booking | (Segment & { busy: true; lane: number }))[];
};
export type Day = {
  incomplete?: boolean;
  date: string;
  today: string;
  now: string;
  timezone: string;
  start_minute: number;
  end_minute: number;
  shifts_available: boolean;
  records: Booking[];
  rows: CalendarRow[];
  therapists: Choice[];
};
type Counts = {
  planned: number;
  completed: number;
  reserved: number;
  remaining: number;
};
export type Order = {
  name: string;
  patient_name: string;
  therapy_type: string;
  therapist_label: string;
  company: string;
  department: string;
  start_date: string;
  end_date?: string | null;
  first_date: string;
  starts_in_future: boolean;
  wait?: { name: string; date: string; since: string };
  booking_stage?: 'first' | 'followup' | 'blocked';
  assignment_from?: string;
  duration?: number;
  assigned_to?: string;
  reason?: string;
  counts:
    | Counts
    | { planned: number; completed: null; reserved: null; remaining: null };
};
export type OrderPlanning = Planning & {
  room_notice?: string;
  device_rooms?: Record<string, string[]>;
  date: string;
  duration: number;
  counts: Counts;
  order: Planning['order'] & {
    patient_name: string;
    start_date: string;
    end_date?: string;
  };
  booking_error?: string;
};
export type Slot = Period & {
  assigned_to: string;
  therapist_label: string;
  therapy_team?: string;
};
export type BookingReceipt = Pick<
  Slot,
  'therapist_label' | 'starts_at' | 'ends_at'
> & {
  name: string;
  order: string;
  reused: boolean;
  series?: { reference: string; created: number; skipped: string[] };
};
export type SlotResult = {
  slots: Slot[];
  reasons: string[];
  reason_details?: Record<
    string,
    { summary: string; lines: string[]; next_step: string }
  >;
};
export type NewSlot = Slot & {
  room: string;
  equipment_list: string[];
  collaborators: string[];
};
export type Draft = {
  suggestion?: NewSlot;
  order?: string;
  therapist?: string;
  therapistLabel?: string;
  at?: string;
  task?: Task;
};

export const statuses = {
  Scheduled: { text: '已预约', status: 'Processing' },
  Accepted: { text: '已接单', status: 'Warning' },
  Completed: { text: '已完成', status: 'Success' },
  'Not Completed': { text: '未执行', status: 'Default' },
  Cancelled: { text: '已取消', status: 'Default' },
};

export const read = <T>(method: string, params?: Record<string, unknown>) =>
  get<T>('booking_console', method, params);

export const slots = (data: Record<string, unknown>) =>
  post<SlotResult>('booking_console', 'slots', data);

export const create = (data: Record<string, unknown>) =>
  post<{ task: Task; reused?: boolean }>('booking_console', 'create', data);

export function slotKey(slot: Slot) {
  return `${slot.starts_at} ${slot.assigned_to}`;
}

export function clock(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

export type CoursePreview = {
  available: number;
  remaining: number;
  can_confirm: boolean;
  preview_token: string;
  timezone: string;
  rows: {
    starts_at: string;
    ends_at: string;
    available: boolean;
    reason: string;
  }[];
};
export const previewCourse = (data: unknown) =>
  post<CoursePreview>('booking_console', 'preview_course', data);
export const confirmCourse = (data: unknown) =>
  post<{
    reference: string;
    created: number;
    tasks: string[];
    skipped: CoursePreview['rows'];
    reused: boolean;
  }>('booking_console', 'confirm_course', data);
export const changeWait = (
  data: { name: string } & (
    | { action: 'join'; date: string; request_id: string }
    | { action: 'withdraw'; wait: string }
  ),
) =>
  post<{ status: string; reused?: boolean }>(
    'booking_console',
    'change_wait',
    data,
  );

export function bookingException(item: Booking, now: string) {
  if (item.status === 'Not Completed') return '未执行';
  if (!now || !item.ends_at || item.ends_at.slice(0, 19) > now.slice(0, 19))
    return;
  if (item.status === 'Scheduled') return '超时未接单';
  if (item.status === 'Accepted') return '超时未完成';
  return undefined;
}
