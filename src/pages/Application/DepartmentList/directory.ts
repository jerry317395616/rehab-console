import { get, post } from '../ChargeCatalog/service';
import type { PersonnelRights } from '../Personnel/service';
import type {
  DepartmentNode,
  DepartmentRow,
  DepartmentSearch,
  LinkOption,
} from './service';

const api = 'department_directory';
export const clinicalCategories = ['临床', '康复治疗', '医技'];
export const categories = [
  ...clinicalCategories,
  '护理',
  '行政',
  '财务',
  '后勤',
  '其他',
];
export const scopeOptions = [
  '本人',
  '本部门',
  '本部门及下级',
  '指定部门',
  '本机构',
];
export type DirectoryCaps = {
  can_create_medical?: boolean;
  today?: string;
  staff: boolean;
  can_manage_scope: boolean;
  can_map: boolean;
  can_read_map: boolean;
  can_default: boolean;
};
export type Profile = {
  code?: string;
  short_name?: string;
  manager?: string;
  manager_name?: string;
  manager_hidden?: boolean;
  category?: string;
  direct?: number;
  inclusive?: number;
  office?: string;
  phone?: string;
  established?: string;
  sort_order?: number;
  notes?: string;
  scope?: string;
  managed?: string[];
  medical?: string[];
  default_medical?: string;
  issues?: string[];
};
export type Extension = {
  new_medical?: boolean;
  profile?: Profile;
  medical?: string[];
  first_confirmed?: boolean;
};
export const impactLabels = {
  staff: '直属在职人员',
  children: '直属下级部门',
  manager: '负责人',
  mappings: '启用科室关联',
  has_default: '默认医疗科室',
  plans: '有效排班计划',
  slots: '未结束班次',
  teams: '启用的治疗组',
  resources: '启用的治疗资源',
  practitioners: '在用医务人员',
  tasks: '未完成治疗任务',
  bookings: '其中未来预约',
  orders: '待审或有效医嘱',
  sessions: '近 30 天已提交治疗记录',
};
export type Impact = Partial<
  Record<keyof typeof impactLabels, number | boolean | null>
>;
export type Person = {
  name: string;
  employee_name?: string;
  employee_number?: string;
  designation?: string;
  department: string;
  modified: string;
};
export type StaffOption = LinkOption & Pick<Person, 'department' | 'modified'>;
export type Members = {
  data: Person[];
  can_transfer: boolean;
  rights: PersonnelRights;
};
export type Change = {
  name: string;
  creation: string;
  owner?: string;
  action_label: string;
  summary: string;
};
export const staffOptions = (company: string, keyword = '') =>
  get<StaffOption[]>(api, 'staff_options', { company, keyword });
export const medicalChoices = (company: string, keyword = '') =>
  get<{ options: LinkOption[]; first: boolean }>(api, 'medical_choices', {
    company,
    keyword,
  });
export const members = (department: string) =>
  get<Members>(api, 'members', { department });
export const changes = (department: string, current = 1) =>
  get<{ data: Change[]; total: number; success: boolean }>(api, 'history', {
    department,
    current,
  });
export const transfer = (data: {
  employee: string;
  modified: string;
  source: string;
  destination: string;
  reason: string;
}) => post(api, 'transfer', data);
export const bulk = (company: string, rows: ImportRow[], confirm: boolean) =>
  post<{ count: number }>(api, 'bulk', { company, rows, confirm });
export type ImportRow = {
  department_name: string;
  short_name: string;
  category: string;
  parent_department: string;
  is_group: number;
};
export function parseImport(
  text: string,
  nodes: DepartmentNode[],
  company: string,
) {
  const rows = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((r) => r.trim());
  if (rows[0]?.startsWith('部门名称\t')) rows.shift();
  if (!rows.length || rows.length > 100)
    throw new Error('请粘贴 1 至 100 行部门资料');
  return rows.map((line, i) => {
    const [
      department_name,
      category = '',
      short_name = '',
      parent = '',
      type = '',
      ...rest
    ] = line.split('\t').map((v) => v.trim());
    const parents = nodes.filter(
      (n) =>
        n.company === company &&
        n.is_group &&
        !n.disabled &&
        [n.name, n.profile?.code, n.department_name].includes(parent),
    );
    if (
      !department_name ||
      rest.length ||
      !['', '普通', '分组'].includes(type) ||
      (category && !categories.includes(category)) ||
      (parent && parents.length !== 1)
    )
      throw new Error(`第 ${i + 1} 行格式错误，请检查名称、分类、上级及类型`);
    return {
      department_name,
      category,
      short_name,
      parent_department: parent ? parents[0].name : '',
      is_group: Number(type === '分组'),
    };
  });
}
export function withCounts(nodes: DepartmentNode[]) {
  const counts = new Map<string, number>();
  const byName = new Map(nodes.map((n) => [n.name, n]));
  for (const n of nodes) {
    if (n.profile?.direct === undefined) continue;
    const seen = new Set<string>();
    let parent: DepartmentNode | undefined = n;
    while (parent && parent.company === n.company && !seen.has(parent.name)) {
      seen.add(parent.name);
      counts.set(
        parent.name,
        (counts.get(parent.name) || 0) + n.profile.direct,
      );
      parent = byName.get(parent.parent_department || '');
    }
  }
  return nodes
    .map((n) =>
      n.profile
        ? { ...n, profile: { ...n.profile, inclusive: counts.get(n.name) } }
        : n,
    )
    .sort(
      (a, b) =>
        (a.profile?.sort_order ?? 0) - (b.profile?.sort_order ?? 0) ||
        (a.profile?.code || a.name).localeCompare(
          b.profile?.code || b.name,
          'zh-CN',
          { numeric: true },
        ),
    );
}
export function scoped(
  nodes: DepartmentNode[],
  scope: { company?: string; department?: string },
) {
  const eligible = nodes.filter(
    (n) => !scope.company || n.company === scope.company,
  );
  if (!scope.department) return eligible;
  const ids = new Set([scope.department]);
  for (const name of ids)
    for (const n of eligible) if (n.parent_department === name) ids.add(n.name);
  return eligible.filter((n) => ids.has(n.name));
}
export function matching(nodes: DepartmentNode[], params: DepartmentSearch) {
  const term = params.keyword?.trim().toLowerCase();
  return nodes.filter(
    (n) =>
      (!term ||
        [
          n.name,
          n.department_name,
          n.profile?.code,
          n.profile?.short_name,
          n.profile?.manager_name,
          ...(n.profile?.medical || []),
        ].some((t) => t?.toLowerCase().includes(term))) &&
      (params.disabled == null ||
        params.disabled === '' ||
        Number(params.disabled) === Number(n.disabled)) &&
      (params.is_group == null ||
        params.is_group === '' ||
        Number(params.is_group) === Number(n.is_group)) &&
      (!params.category || n.profile?.category === params.category) &&
      (!params.incomplete || n.profile?.issues?.length),
  );
}
export async function pageRows(
  nodes: DepartmentNode[],
  params: DepartmentSearch & { current?: number; pageSize?: number },
  direction?: string | null,
) {
  const rows = matching(scoped(nodes, params), params);
  if (direction)
    rows.sort(
      (a, b) =>
        a.name.localeCompare(b.name, 'zh-CN') *
        (direction === 'ascend' ? 1 : -1),
    );
  const size = params.pageSize || 20;
  const start = ((params.current || 1) - 1) * size;
  const page = rows.slice(start, start + size);
  const flags = page.length
    ? await post<DepartmentRow[]>(api, 'page_flags', {
        names: page.map((n) => n.name),
      })
    : [];
  const byName = new Map(flags.map((r) => [r.name, r]));
  const data = page.flatMap((n) => {
    const record = byName.get(n.name);
    return record ? [{ ...n, ...record }] : [];
  });
  return { data, total: rows.length, success: true };
}
