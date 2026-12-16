import { request } from '@umijs/max';
import { useEffect, useState } from 'react';
import type { PermissionPreview } from '../RolePermissions/service';
import { creationError } from '../UserList/creationErrors';

export type Feature = {
  feature: string;
  doctype: string;
  required: string[];
  missing?: string[] | null;
  owner?: string[];
  uncovered?: string[];
};
export type Template = {
  description: string;
  scope: string;
  features: Feature[];
  version: string;
  external: string;
};
export type Job = Template & {
  name: string;
  label: string;
  disabled: boolean;
  editable: boolean;
  can_assign: boolean;
  members: number | null;
  names: string[];
};
export type Overview = {
  jobs: Job[];
  people: number | null;
  can_permissions: boolean;
  can_special: boolean;
};
export type Person = {
  user: string;
  display_name: string;
  username?: string;
  employee?: string;
  employee_number?: string;
  practitioner?: string;
  company?: string;
  department?: string;
  medical_department?: string;
  user_enabled?: number | null;
  jobs: string[];
};
export type SpecialState = { enabled: boolean; until: string };
export type Special = SpecialState & {
  key: string;
  label: string;
  active: boolean;
  can_edit: boolean;
};
export type Diagnosis = {
  person: Person;
  issues: string[];
  checks: Job[];
  special: Special[];
  scopes: { kind: string; value: string; applies?: string }[];
};
export type Change =
  | { action: 'add' | 'remove'; role: string; users: string[] }
  | { action: 'grant' | 'revoke'; user: string; key: string; until?: string };
export type Preview = {
  token: string;
  changes?: {
    user: string;
    before: string[];
    after: string[];
    warnings: string[];
  }[];
  label?: string;
  user?: string;
  before?: SpecialState;
  after?: SpecialState;
};
export type RecordRow = {
  name: string;
  job: string;
  owner: string;
  creation: string;
  event: string;
  account?: string;
  reason: string;
  before?: string[];
  after?: string[];
  special?: { label: string; before: SpecialState; after: SpecialState };
  settings?: {
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  };
  changes?: PermissionPreview['changes'];
};
export const label = (jobs: Job[], name: string) =>
  jobs.find((j) => j.name === name)?.label ?? name;
export const issue = (error: unknown) =>
  creationError(error, '暂时无法读取或保存岗位资料，请稍后重试。').message;
export const stateText = (value: SpecialState) =>
  value.enabled
    ? value.until
      ? `授权至 ${value.until}`
      : '长期授权'
    : '未启用';
export async function call<T>(
  method: string,
  data: unknown = {},
  post = false,
) {
  const result = await request<{ message: T }>(
    `/api/method/rehab.role_workspace.${method}`,
    {
      ...(post
        ? { method: 'POST', data: { data } }
        : { method: 'GET', params: data as Record<string, unknown> }),
      skipErrorHandler: true,
    },
  );
  return result.message;
}
export function useData<T>(
  method: string,
  params: Record<string, string | number>,
  version = 0,
) {
  const key = JSON.stringify([method, params, version]);
  const [attempt, reload] = useState(0);
  const [result, set] = useState<{ key: string; value?: T; error?: string }>();
  useEffect(() => {
    let active = true;
    const [name, query] = JSON.parse(key);
    call<T>(name, query)
      .then((value) => {
        if (active) set({ key, value });
      })
      .catch((error) => {
        if (active) set({ key, error: issue(error) });
      });
    return () => {
      active = false;
    };
  }, [key, attempt]);
  return {
    ...(result?.key === key ? result : {}),
    retry: () => {
      set(undefined);
      reload((v) => v + 1);
    },
  };
}
