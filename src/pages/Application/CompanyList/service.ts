import { request } from '@umijs/max';
import type { DirectoryCaps, Person } from '../DepartmentList/directory';
import type { DepartmentNode } from '../DepartmentList/service';

export type CompanyField =
  | 'company_name'
  | 'abbr'
  | 'country'
  | 'default_currency'
  | 'is_group'
  | 'parent_company'
  | 'tax_id'
  | 'phone_no'
  | 'email'
  | 'website'
  | 'valuation_method';
export type CompanyValues = Partial<
  Record<Exclude<CompanyField, 'is_group'>, string | null>
> & { is_group?: boolean | 0 | 1 };
export type Tab =
  | 'overview'
  | 'basic'
  | 'medical'
  | 'departments'
  | 'people'
  | 'business'
  | 'finance'
  | 'history';
export type Profile = {
  category?: string;
  grade?: string;
  director?: string;
  address?: string;
  credit_code?: string;
  license_no?: string;
  valid_until?: string;
  insurance_code?: string;
  logo?: string;
};
export type Config = {
  booking_step: number;
  expiry_days: number;
  default_medical?: string;
  enabled: number;
};
export type CompanyForm = CompanyValues & {
  profile?: Profile;
  settings?: Config;
  reason?: string;
};
export type Summary = {
  code: string;
  category?: string;
  director?: string;
  departments: number | null;
  staff: number | null;
  medical: string[] | null;
  checks: { tab: Tab; label: string }[];
  enabled: number;
};
export type Catalog = {
  totals?: {
    count: number;
    departments: number | null;
    staff: number | null;
    medical: number | null;
    issues: number;
  };
  organizations?: { name: string; parent?: string; departments?: number }[];
};
export type Org = Summary & {
  profile: Profile;
  settings: Config;
  nodes: DepartmentNode[];
  caps: DirectoryCaps & {
    staff_available?: boolean;
    can_create?: boolean;
    can_clinical?: boolean;
  };
  version: string;
};
export type Difference = {
  key: string;
  before?: string | number;
  after?: string | number;
  label: string;
};
export type Review = {
  changes: Difference[];
  token: string;
  high: boolean;
  impact: Partial<Record<'departments' | 'staff' | 'medical', number | null>>;
  blocked: string[];
};
export type Entry = {
  name: string;
  creation: string;
  owner: string;
  change_reason: string;
  operation: string;
  changes: Difference[];
};
export type Change = {
  company?: string;
  version?: string;
  profile?: Profile;
  settings?: Partial<Config>;
  values: Record<string, unknown>;
  reason: string;
};
export type CompanyRow = CompanyValues & {
  summary?: Summary;
  name: string;
  modified: string;
  can_edit: boolean;
};
export type CompanyOptions = {
  org_enabled?: boolean;
  manage?: boolean;
  can_read: boolean;
  can_create: boolean;
  can_edit: boolean;
  read_fields: CompanyField[];
  create_fields: CompanyField[];
  write_fields: CompanyField[];
  defaults: CompanyValues;
  valuation_methods: string[];
};
export type CompanyContext = {
  org?: Org;
  version?: string;
  org_enabled?: boolean;
  company: Omit<CompanyRow, 'can_edit'>;
  can_edit: boolean;
  write_fields: CompanyField[];
  read_fields: CompanyField[];
  valuation_methods: string[];
};
export type CompanySearch = {
  enabled?: string;
  selected?: string;
  keyword?: string;
  is_group?: number | string;
};
const endpoint = '/api/method/rehab.console.console_companies.';
async function get<T>(method: string, params?: Record<string, unknown>) {
  const response = await request<{ message: T }>(`${endpoint}${method}`, {
    method: 'GET',
    params,
    skipErrorHandler: true,
  });
  return response.message;
}
async function post<T>(method: string, data: unknown) {
  const response = await request<{ message: T }>(`${endpoint}${method}`, {
    method: 'POST',
    data: { data },
    skipErrorHandler: true,
  });
  return response.message;
}
export const getCompanyOptions = () => get<CompanyOptions>('get_options');
export const getCompany = (company: string) =>
  get<CompanyContext>('get_company', { company });
export const searchCompanyOptions = (
  field: 'country' | 'default_currency' | 'parent_company',
  keyword = '',
  company?: string,
) =>
  get<{ value: string; label: string }[]>('search_options', {
    field,
    keyword,
    company,
  });
export function companyValues(values: CompanyValues, fields: CompanyField[]) {
  return Object.fromEntries(
    fields
      .filter((field) => Object.hasOwn(values, field))
      .map((field) => {
        const value = values[field];
        return [
          field,
          field === 'is_group'
            ? Number(Boolean(value))
            : typeof value === 'string'
              ? value.trim() || null
              : null,
        ];
      }),
  );
}
export const createCompany = (values: Record<string, unknown>) =>
  post<{ name: string; modified: string }>('create_company', { values });
export const saveCompany = (
  company: string,
  modified: string,
  values: Record<string, unknown>,
) =>
  post<{ name: string; modified: string }>('save_company', {
    company,
    modified,
    values,
  });
export function getCompanies(
  params: CompanySearch & { current?: number; pageSize?: number },
  sort: Record<string, 'ascend' | 'descend' | null> = {},
) {
  const order = Object.entries(sort).find(([, value]) => value);
  return get<Catalog & { data: CompanyRow[]; total: number; success: boolean }>(
    'get_companies',
    {
      current: params.current ?? 1,
      page_size: params.pageSize ?? 20,
      enabled: params.enabled || undefined,
      selected: params.selected || undefined,
      keyword: params.keyword?.trim() || undefined,
      is_group: params.is_group === '' ? undefined : params.is_group,
      sort_field: order?.[0] || 'modified',
      sort_order: order?.[1] || 'descend',
    },
  );
}
async function orgCall<T>(
  method: string,
  args: Record<string, unknown>,
  write = false,
) {
  const response = await request<{ message: T }>(
    `/api/method/rehab.organization_${method}`,
    {
      ...(write
        ? { method: 'POST', data: { data: args } }
        : { method: 'GET', params: args }),
      skipErrorHandler: true,
    },
  );
  return response.message;
}
export const reviewOrg = (args: Change) =>
  orgCall<Review>('changes.preview', args, true);
export const saveOrg = (args: Change, token: string) =>
  orgCall<{ name: string; code: string }>(
    'changes.save',
    { ...args, token },
    true,
  );
export const orgHistory = (company: string, current: number) =>
  orgCall<{ data: Entry[]; total: number }>('directory.history', {
    company,
    current,
  });
export const orgPeople = (
  company: string,
  current: number,
  keyword: string,
  view: string,
) =>
  orgCall<{ data: Person[]; total: number }>('directory.people', {
    company,
    current,
    keyword,
    view,
  });
