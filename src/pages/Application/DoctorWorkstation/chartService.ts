import { get, post } from '../ChargeCatalog/service';
export type Bound = { patient: string; key: string };
export type Base = {
  patient: string;
  patient_name: string;
  company: string;
  name: string;
  department: string;
  kind: string;
  sex?: string;
  age?: string | number;
  practitioner_name?: string;
  date?: string;
  time?: string;
};
export type Tag = {
  name: string;
  kind: string;
  revision: number;
  title: string;
  episode: string;
};
export type SourceKind =
  | 'progress'
  | 'initial_report'
  | 'order'
  | 'session'
  | 'assessment';
export type Ref = {
  name: string;
  kind: SourceKind;
  title: string;
  body: string;
  stamp: string;
  changed?: boolean;
  unavailable?: false;
};
export type Citation = Ref | { unavailable: true };
type Choice = { label: string; value: string };
export type Header = {
  revision: number;
  status: 'Draft' | 'Completed';
  note_key: string;
  encounter_key: string;
  patient: string;
  author: string;
  creation: string;
};
export type Workspace = Bound & {
  history: (Header & { title: string })[];
  next_offset?: number | null;
  identity: Base;
  writable: boolean;
  preference_key?: string;
  templates:
    | (Choice & {
        kind: string;
        group: string;
        family?: string;
        category?: string;
        scope?: string;
      })[]
    | null;
  episodes: Choice[];
};
export type Version = Pick<Header, 'revision' | 'status' | 'creation'>;
export type Detail = Header & {
  can_review?: boolean;
  review?: {
    decision: string;
    comment: string;
    creation: string;
    reviewer: string;
  } | null;
  client_id?: string;
  title: string;
  html: string;
  identity: Base;
  refs: Citation[];
  template?: Tag;
  versions: Version[];
  editable: boolean;
};
export type Draft = {
  client_id: string;
  title: string;
  html: string;
  refs: Citation[];
  template?: Tag | null;
};
const api = 'physician_chart';
export const load = (bound: Bound) => get<Workspace>(api, 'workspace', bound);
export const detail = (bound: Bound, note_key: string, revision?: number) =>
  get<Detail>(api, 'detail', { ...bound, note_key, revision });
export const template = (
  bound: Bound,
  name: string,
  kind: string,
  episode?: string,
  refs?: Citation[],
) =>
  refs?.length
    ? post<{ html: string; template: Tag }>(api, 'preview_selection', {
        ...bound,
        name,
        kind,
        episode: episode || '',
        refs: refs.map((row) => {
          if (row.unavailable || row.changed)
            throw new Error('请移除或重新选择已失效的引用资料。');
          return { name: row.name, kind: row.kind, stamp: row.stamp };
        }),
      })
    : get<{ html: string; template: Tag }>(api, 'preview_template', {
        ...bound,
        name,
        kind,
        episode,
      });
export const references = (bound: Bound, kind: SourceKind) =>
  get<{ rows: Ref[]; truncated: boolean }>(api, 'references', {
    ...bound,
    kind,
  });
export const checkOutpatient = (bound: Bound, html: string) =>
  post<{ phase: string; review: string[]; unresolved: boolean }>(
    api,
    'check_outpatient',
    { ...bound, html },
  );
export function save(
  bound: Bound,
  draft: Draft,
  expected: number,
  complete: boolean,
) {
  const refs = draft.refs.map((row) => {
    if (row.unavailable || row.changed)
      throw new Error('请移除或重新选择已失效的引用资料。');
    return { name: row.name, kind: row.kind, stamp: row.stamp };
  });
  return post<Header>(api, 'save', {
    ...bound,
    client_id: draft.client_id,
    title: draft.title,
    html: draft.html,
    refs,
    template: draft.template ?? null,
    expected,
    complete,
  });
}
export const older = (bound: Bound, offset: number) =>
  get<Pick<Workspace, 'history' | 'next_offset'>>(api, 'older', {
    ...bound,
    offset,
  });
export function review(
  bound: Bound,
  row: Detail,
  decision: string,
  comment: string,
) {
  return post<{ saved: boolean }>(api, 'review', {
    ...bound,
    note_key: row.note_key,
    revision: row.revision,
    decision,
    comment: comment.trim(),
    confirm: true,
  });
}
