import type { Pathway, PlanForm, PlanLine } from './pathway';
import { display, formatDay } from './planTiming';
import type { Choice } from './service';

export const roles: Record<string, string> = {
  'Rehab Therapist': '康复治疗师',
  'Rehab Physician': '康复医师',
  'Rehab Nurse': '护士',
};

type Values = Record<string, string>;
type Line = { id: string; position: number; fields: Values };
type Pair = { old?: Line; next?: Line; ambiguous?: boolean };

const fields = (old: Values = {}, next: Values = {}) =>
  Object.keys({ ...old, ...next }).map((label) => ({
    label,
    before: old[label],
    after: next[label],
    changed: (old[label] || '') !== (next[label] || ''),
  }));

// There are no stable line ids in historical plans. Match identical rows first,
// then a single remaining pair of the same project. Never guess by row index.
function match(previous: Line[], current: Line[]) {
  const remaining = new Set(previous);
  const rows: Pair[] = current.map((next) => {
    const old = Array.from(remaining).find(
      (r) =>
        r.id === next.id &&
        fields(r.fields, next.fields).every((x) => !x.changed),
    );
    if (old) remaining.delete(old);
    return { old, next };
  });
  const unmatched = rows.filter((r) => !r.old);
  for (const row of unmatched) {
    const options = Array.from(remaining).filter((o) => o.id === row.next?.id);
    if (!options.length) continue;
    if (
      options.length === 1 &&
      unmatched.filter((o) => o.next?.id === row.next?.id).length === 1
    ) {
      row.old = options[0];
      remaining.delete(row.old);
    } else row.ambiguous = true;
  }
  for (const old of remaining) rows.push({ old });
  return rows;
}

export function comparePlans(
  before: PlanForm,
  after: PlanForm,
  data: Pathway,
  projects: Choice[],
) {
  const goals = (ids?: string[]) =>
    [...new Set(ids || [])]
      .sort()
      .map((id) => {
        const goal = data.goals.find((g) => g.name === id);
        return goal ? `${goal.title} · ${id}` : id;
      })
      .join('、');
  const general = (p: PlanForm): Values => ({
    方案名称: p.title,
    开始日期: formatDay(p.starts_on),
    结束日期: formatDay(p.ends_on),
    复评日期: formatDay(p.review_on),
    评估依据: p.assessment || '',
    康复目标: goals(p.goals),
    方案说明: p.clinical_note || '',
  });
  const lines = (p: PlanForm) =>
    p.items.map((l: PlanLine, i) => ({
      id: l.therapy_type,
      position: i + 1,
      fields: {
        计划次数: `${l.sessions} 次`,
        频次: l.schedule ? display(l.schedule) : l.frequency,
        单次时长: l.schedule ? `${l.schedule.planned_duration} 分钟` : '',
        开始日期: formatDay(l.starts_on || p.starts_on),
        结束日期: formatDay(l.ends_on || p.ends_on),
        项目复评: formatDay(l.review_on),
        对应目标: goals(l.goal_ids || p.goals),
        临床目的: l.purpose,
        责任团队:
          (data.teams.find((t) => t.value === l.team)?.label || l.team) +
          (data.teams.some((t) => t.value === l.team && t.label !== l.team)
            ? ` · ${l.team}`
            : ''),
        执行岗位: roles[l.responsible_role] || l.responsible_role,
        资源与资质要求: l.resource,
        复用医嘱: l.reuse_order || '',
      },
    }));
  const items = match(lines(before), lines(after)).map(
    ({ old, next, ambiguous }) => {
      const values = fields(old?.fields, next?.fields);
      const id = next?.id || old?.id;
      const action = !old
        ? '新增'
        : !next
          ? '移除'
          : values.some((r) => r.changed)
            ? '修改'
            : '未变';
      return {
        action,
        ambiguous,
        values,
        project: projects.find((p) => p.value === id)?.label || id,
        old: old?.position,
        next: next?.position,
      };
    },
  );
  return { items, overview: fields(general(before), general(after)) };
}
