import { post } from '../ChargeCatalog/service';
import type { Context, Options, PatientScope, VisitKind } from './service';

export type ReceptionQuery = {
  kind: VisitKind;
  scope: PatientScope;
  view: 'day' | 'current' | 'history';
  date: string;
  keyword: string;
  state: string;
  page: number;
  size: number;
};
export type Entry = {
  key: string;
  name: string;
  patient: string;
  patient_name: string;
  sex?: string;
  age?: number | null;
  company: string;
  department: string;
  practitioner_name?: string;
  modified: string;
  registered: string;
  date: string;
  time: string;
  discharge?: string;
  reason: string;
  visit_type: string;
  state: string;
  native_status: string;
  action: 'start' | 'continue' | 'view' | 'enter';
  started?: string;
  flow?: import('../PatientIntake/QueueActions').Flow;
  actions?: string[];
  future?: boolean;
};
export type Queue = {
  rows: Entry[];
  total: number;
  all: number;
  counts: Record<string, number>;
  today: string;
  updated: string;
};

export function defaults(options: Options, kind?: VisitKind): ReceptionQuery {
  const source =
    options.patient_sources.find((s) => s.kind === (kind ?? 'outpatient')) ??
    options.patient_sources[0];
  return {
    kind: source.kind,
    scope: options.doctor.length ? 'mine' : 'authorized',
    view: source.kind === 'outpatient' && source.today ? 'day' : 'current',
    date: '',
    keyword: '',
    state: '',
    page: 1,
    size: 20,
  };
}
export async function query(params: ReceptionQuery) {
  const result = await post<Queue>('doctor_reception', 'queue', params);
  if (!Array.isArray(result?.rows) || !result.counts)
    throw new Error('接诊队列暂时不可用，请刷新后重试。');
  return result;
}
export function start({ key, patient, modified }: Entry) {
  return post<Context>('doctor_reception', 'start', { key, patient, modified });
}
