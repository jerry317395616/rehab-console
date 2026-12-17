import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import type { Detail as Employee } from '../EmployeeList/service';
import type { Person } from '../MedicalStaff/service';
import { type Kind, kinds } from './personnelForm';
import type { PersonnelRights, PersonnelRow, PersonnelView } from './service';

export type Source = Exclude<PersonnelView, 'all'>;
export const directories = {
  user: '登录账号',
  employee: '员工档案',
  practitioner: '医务档案',
};
export const sources = Object.keys(directories) as Source[];
export const kindName = (r: PersonnelRow) =>
  kinds[r.kind as Kind] ||
  (r.practitioner ? '医务人员' : r.employee ? '员工' : '账号');
export const statusName = (r: PersonnelRow) =>
  (
    ({
      Active: '在职',
      Suspended: '停职',
      Inactive: '非在职',
      Left: '离职',
    }) as Record<string, string>
  )[r.employee_status || ''] || '无员工档案';
export type Row = PersonnelRow & {
  jobs?: string[];
  issues: string[];
  notes: string[];
  work: Record<string, number>;
};
export type Dept = {
  name: string;
  title: string;
  parent?: string;
  company: string;
};
export type Listing = {
  data: Row[];
  total: number;
  success: boolean;
  rights: PersonnelRights;
  totals: Record<string, number>;
  jobs: Record<string, string>;
  companies: string[];
  departments: Dept[];
};
export type Controls = {
  rights: PersonnelRights;
  links: { projectRoute?: string; teamRoute?: string; rosterRoute?: string };
  openDirectory: (source: Source, term?: string) => void;
  onboard: (person?: PersonnelRow) => void;
  jobs: (user: string) => void;
};
export type License = {
  name: string;
  number: string;
  scope?: string;
  issued?: string;
  until?: string;
};
export type Detail = {
  row: Row;
  version: string;
  profile: {
    photo?: string;
    phone?: string;
    employment?: string;
    title?: string;
  };
  credentials: License[];
  employee?: Employee;
  medical?: { doc: Person };
  can_profile: boolean;
  can_credential: boolean;
  can_move: boolean;
  can_status: boolean;
};
export function useRecord<T>(method: string, key: string, current = 1) {
  const [rev, refresh] = useState(0);
  const [state, set] = useState<{ id: string; value?: T; error?: string }>();
  const id = JSON.stringify([method, key, current, rev]);
  useEffect(() => {
    let disposed = false;
    get<T>('personnel_center', method, {
      key,
      ...(method === 'history' ? { current } : {}),
    })
      .then((value) => {
        if (!disposed) set({ id, value });
      })
      .catch((e) => {
        if (!disposed) set({ id, error: errorMessage(e) });
      });
    return () => {
      disposed = true;
    };
  }, [id, key, current, method]);
  return {
    ...(state?.id === id ? state : {}),
    reload: () => refresh((r) => r + 1),
  };
}
export const canAdd = (row: Row, rights: PersonnelRights) =>
  row.user_type !== 'Website User' &&
  sources.some((k) => !row[k] && rights[`can_create_${k}`]);
