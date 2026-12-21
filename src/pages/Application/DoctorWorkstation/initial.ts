import { get, post } from '../ChargeCatalog/service';
import type { Bound } from './pathway';
import type { Choice } from './service';

export type Scale = Choice & { count: number };
export type Personal = {
  favorites: string[];
  bundles: {
    id: string;
    title: string;
    projects: string[];
    unavailable: boolean;
  }[];
  version: string;
};
export type SetItem = { template: string; required: boolean; role?: string };
export type ScaleSet = {
  id: string;
  version: number;
  title: string;
  company: string;
  department?: string;
  enabled: boolean;
  stages: string[];
  min_age?: number;
  max_age?: number;
  indication?: string;
  items: SetItem[];
  saved_at?: string;
  actor?: string;
};
export type Catalog = Personal & {
  user?: string;
  departments?: string[];
  packages?: ScaleSet[];
  recent: string[];
  scales: Scale[];
};
export type Diagnosis = {
  rehab_diagnosis?: string;
  diagnosis_code?: string;
};
export function diagnosisText(p?: Diagnosis) {
  if (!p?.rehab_diagnosis) return '';
  return (
    p.rehab_diagnosis + (p.diagnosis_code ? '（' + p.diagnosis_code + '）' : '')
  );
}
export type Problem = Diagnosis & {
  domain?: string;
  severity?: string;
  priority?: string;
  demand?: string;
  followup?: string;
  title: string;
  source: string;
  observation: string;
  selected: boolean;
};
export type Content = {
  problems: Problem[];
  request: string;
  conclusion: string;
  recommendations: string;
  precautions: string;
};
export type Result = {
  due_date?: string;
  scale_version?: string;
  purpose?: string;
  rule_result?: import('../AssessmentWorkstation/service').RuleResult;
  team?: import('../AssessmentWorkstation/Coordination').Team;
  worker?: string;
  name: string;
  title: string;
  status: string;
  assessed_at?: string;
  submitted_by?: string;
  total_score?: number;
  conclusion?: string;
  recommendations?: string;
};
export type ReportState = Bound & {
  checks?: string[];
  rows: Result[];
  report?: Content;
  confirmed: boolean;
  number?: string;
  version: string;
  author: string;
  saved_at?: string;
  stale: boolean;
};
const api = 'initial_assessment';
export const catalog = (key: string) => get<Catalog>(api, 'picker', { key });
export const preference = (data: unknown) =>
  post<Personal>(api, 'preference', data);
export async function report(bound: Bound) {
  const data = await get<ReportState>(api, 'report', bound);
  return verify(data, bound);
}
export function verify(data: ReportState, bound: Bound) {
  if (
    data?.patient !== bound.patient ||
    data.key !== bound.key ||
    !data.version ||
    !Array.isArray(data.rows)
  )
    throw Error('综合评定与就诊不匹配，请重新载入。');
  return data;
}
export const saveReport = (data: unknown) =>
  post<ReportState>(api, 'save_report', data);
