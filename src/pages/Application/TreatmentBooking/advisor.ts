import { get, post } from '../ChargeCatalog/service';
import type { Filters, NewSlot } from './service';

export type Suggestion = NewSlot & {
  room_label: string;
  equipment_labels: string[];
  collaborator_labels: string[];
};
export type SearchReport = {
  choices: Suggestion[];
  reasons: string[];
  checked: number;
  limited: boolean;
  first: string;
  last: string;
};
export type AlertMatch = { name: string; wait: string; slot: Suggestion };
export type Totals = {
  total: number;
  completed: number;
  pending: number;
  cancelled: number;
  missed: number;
  overdue: number;
  issues: number;
};
export type Load = Totals & {
  key: string;
  label: string;
  load: number | null;
  busy_minutes: number;
  shift_minutes: number | null;
  outside_minutes: number | null;
};
export type DashboardData = {
  date: string;
  now: string;
  timezone: string;
  totals: Totals;
  staff: Load[];
  shifts_available: boolean;
  trend: (Totals & { date: string })[];
};
export const suggest = (data: unknown) =>
  post<SearchReport>('booking_advisor', 'suggest', data);
export const waitAlerts = (data: unknown) =>
  post<{ matches: AlertMatch[]; total: number }>(
    'booking_advisor',
    'wait_alerts',
    data,
  );
export const dashboard = (
  params: Pick<Filters, 'company' | 'department' | 'therapist' | 'date'> & {
    days: number;
  },
) => get<DashboardData>('booking_advisor', 'dashboard', params);
