import { get, post } from '../ChargeCatalog/service';

export { errorMessage } from '../ChargeCatalog/feedback';

export type LinkField =
  | 'company'
  | 'department'
  | 'area'
  | 'native_service_unit';
export type RoomField =
  | LinkField
  | 'resource_name'
  | 'display_label'
  | 'notes'
  | 'enabled';
export type Room = Partial<Record<Exclude<RoomField, 'enabled'>, string>> & {
  name: string;
  modified: string;
  enabled?: number;
  can_edit?: boolean;
};
export type Options = {
  can_create: boolean;
  read_fields: RoomField[];
  write_fields: RoomField[];
  link_fields: LinkField[];
};
export const api = <T>(method: string, params?: Record<string, unknown>) =>
  get<T>('resource_console', method, params);
export const links = (
  field: LinkField,
  keyword = '',
  company?: string,
  department?: string,
) =>
  api<{ label: string; value: string }[]>('search_options', {
    field,
    keyword,
    company,
    department,
  });
export const save = (
  values: Record<string, unknown>,
  room?: Room,
  profile?: Profile,
) =>
  post('resource_console', 'save_room', {
    name: room?.name,
    modified: room?.modified,
    values,
    profile,
  });

export type Profile = {
  hidden?: boolean;
  code?: string;
  kind?: string;
  building?: string;
  floor?: string;
  room_no?: string;
  capacity?: number;
  bookable?: number | boolean;
  hours?: { days: number[]; start: string; end: string }[];
  projects?: string[];
};
export type Usage = {
  slot_key: string;
  start: string;
  end: string;
  treatment_end: string;
  running: boolean;
  therapist?: string;
  project?: string;
};
export type Scope = { company?: string; department?: string; area?: string };
export type Resource = Room & {
  company: string;
  department: string;
  resource_name: string;
  resource_type: 'Room' | 'Equipment';
  profile: Profile;
  equipment_model?: string;
  equipment_identifier?: string;
  portable?: number;
  enabled: number;
  state: '使用中' | '受限' | '空闲' | '停用';
  capacity: number;
  remaining: number;
  today_count: number;
  reasons: string[];
  events: Usage[];
};
export type Area = {
  name: string;
  modified: string;
  company: string;
  department: string;
  area_name: string;
  display_label: string;
  notes?: string;
  enabled: number;
};
export type Directory = Options & {
  companies: string[];
  departments: string[];
  choices: Record<string, string[]>;
  areas: Area[];
  can_area: boolean;
  can_read_area: boolean;
  can_projects: boolean;
  scope_notice?: string;
  kinds: string[];
};
export type Board = {
  today: string;
  now: string;
  timezone: string;
  date: string;
  options: Directory;
  rows: Resource[];
};
export type Impact = {
  blocked: string[];
  counts?: { tasks: number; future: number };
};
export const workspace = <T>(
  method: string,
  params?: Record<string, unknown>,
) => get<T>('resource_workspace', method, params);
export const fetchBoard = (date?: string, days = 1) =>
  workspace<Board>('board', { date, days }).then((data) => {
    if (!data.options.read_fields.includes('display_label')) {
      for (const row of data.rows) delete row.display_label;
    }
    return data;
  });
export const impact = (name: string, kind: 'area' | 'room') =>
  workspace<Impact>('impact', { name, kind });
export const saveArea = (values: Record<string, unknown>, area?: Area) =>
  post('resource_workspace', 'save_area', {
    name: area?.name,
    modified: area?.modified,
    values,
  });
export const choices = (values: string[]) =>
  values.map((value) => ({ value, label: value }));
export const days = ['一', '二', '三', '四', '五', '六', '日'];
export const address = (p: Profile) =>
  [p.building, p.floor, p.room_no].filter(Boolean).join(' · ');
export const inScope = (s: Scope, row: Scope) =>
  (!s.company || row.company === s.company) &&
  (!s.department || row.department === s.department) &&
  (!s.area || s.area === row.area);
export function initialScope(scope: Scope, d: Directory) {
  const company =
    scope.company || (d.companies.length === 1 ? d.companies[0] : undefined);
  const depts = d.choices[company || ''] || [];
  const department = depts.includes(scope.department || '')
    ? scope.department
    : depts.length === 1
      ? depts[0]
      : undefined;
  const area = d.areas.find(
    (a) =>
      a.enabled &&
      a.company === company &&
      a.department === department &&
      a.name === scope.area,
  )?.name;
  return { company, department, area };
}
