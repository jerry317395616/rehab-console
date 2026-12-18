import { get, post } from '../ChargeCatalog/service';

export { errorMessage } from '../ChargeCatalog/feedback';
export type Choice = { value: string; label: string; formal?: boolean };
export type Member = {
  name?: string;
  therapist: string;
  person?: string;
  member_role: 'Member' | 'Coordinator' | 'Mentor';
  mentor?: string;
  mentor_label?: string;
  valid_from: string;
  valid_to?: string;
  ended?: boolean;
};
export type Team = {
  name?: string;
  modified?: string;
  team_name: string;
  company: string;
  department: string;
  team_lead?: string;
  leader?: string;
  enabled: number;
  notes?: string;
  members: Member[];
  formal_users?: string[];
  member_count?: number;
  can_edit?: boolean;
  hidden_links?: boolean;
};
export type Options = {
  site_today: string;
  timezone: string;
  companies: Choice[];
  departments: Choice[];
  can_create: boolean;
  can_write: boolean;
};
export const roles = {
  Member: '组员',
  Coordinator: '协调员',
  Mentor: '带教老师',
};
export const api = <T>(method: string, params?: Record<string, unknown>) =>
  get<T>('team_console', method, params);
export const saveTeam = (data: unknown) =>
  post('team_console', 'save_team', data);
export type Links = Partial<
  Record<'dispatch' | 'shifts' | 'plans' | 'booking' | 'projects', string>
>;
export type Load = {
  available: number | null;
  used: number | null;
  booked: number | null;
  pending: number | null;
  on_duty: boolean;
};
export type Project = {
  value: string;
  label: string;
  people: {
    therapist: string;
    person: string;
    reason: string;
    scheduled: boolean | null;
  }[];
};
export type Slot = {
  therapist: string;
  date: string;
  starts_at: string;
  ends_at: string;
  kind: string;
  available: number;
  used: number | null;
  booked: number | null;
  projects: string[];
  affected: boolean;
};
export type Board = {
  team: Team;
  first: string;
  date: string;
  stats: Record<string, Load>;
  slots: Slot[] | null;
  projects: Project[] | null;
  alerts: string[];
  pending: number | null;
  can_load: boolean;
};
export type Impact = {
  changed: number;
  tasks: number | null;
  bookings: number | null;
  assignments: number | null;
  slots: number | null;
  mentoring: number;
  dispatch: number | null;
};
export type Review = { impact: Impact; blockers: string[]; review: string };
export type Editor = {
  team?: Team;
  action: 'new' | 'edit' | 'members' | 'exit' | 'move' | 'leader' | 'state';
  member?: Member;
};
export type Directory = { data: Team[]; total: number };
export const overview = (name: string, date: string) =>
  get<Board>('team_workspace', 'overview', { name, date });
export const preview = (data: unknown) =>
  post<Review>('team_console', 'preview', data);
export const active = (r: Member, date: string) =>
  r.valid_from <= date && (!r.valid_to || r.valid_to >= date);
export const period = (m: Member) =>
  m.valid_from + ' 至 ' + (m.valid_to || '长期');
export const clock = (slot: Slot) =>
  slot.starts_at.slice(11, 16) + '–' + slot.ends_at.slice(11, 16);
export function link(path: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams(params).toString();
  return path + (query ? '?' + query : '');
}
export const personName = (m: Member) => m.person || m.therapist || '无权查看';
export const times = (m: number | null) =>
  m === null
    ? '受限'
    : m < 60
      ? m + ' 分钟'
      : Math.floor(m / 60) + ' 小时' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
export function payload(team: Team, reason: string) {
  return {
    name: team.name,
    modified: team.modified,
    team_name: team.team_name,
    company: team.company,
    department: team.department,
    enabled: team.enabled,
    team_lead: team.team_lead,
    notes: team.notes,
    reason,
    members: team.members.map(
      ({ name, therapist, member_role, mentor, valid_from, valid_to }) => ({
        name,
        therapist,
        member_role,
        mentor,
        valid_from,
        valid_to,
      }),
    ),
  };
}
