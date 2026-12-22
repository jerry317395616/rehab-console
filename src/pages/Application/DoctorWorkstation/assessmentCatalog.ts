import type { Catalog, Scale } from './initial';
import type { Stage } from './pathway';
import type { Context } from './service';

// These groups help search names. They never determine eligibility or scoring.
export const domains: Record<string, RegExp> = {
  运动功能: /运动|步行|肌力|关节|Fugl|\b(FMA|FAC|MMT)\b/i,
  平衡能力: /平衡|跌倒|Berg|\b(BBS|TUG)\b/i,
  日常生活: /日常|生活能力|自理|Barthel|\b(ADL|MBI)\b/i,
  疼痛评定: /痛|\b(VAS|NRS)\b/i,
  认知言语: /认知|语言|言语|失语|MoCA|MMSE/i,
};

export function scaleDomains(scale: Scale) {
  return Object.keys(domains).filter((k) =>
    domains[k].test(scale.label + ' ' + scale.value),
  );
}

export const priorScales = '本次就诊已评';

export function catalogView(
  catalog: Catalog | undefined,
  context: Context,
  stage: Stage,
  filter: string,
  search: string,
) {
  const visit = context.visit.row;
  const earlier = new Map<string, string>();
  // A prior result is a lookup shortcut only. No prior score or order is copied.
  if (stage !== 'Initial') {
    for (const row of context.assessment_history || []) {
      const origin =
        visit.kind === 'outpatient'
          ? row.patient_encounter
          : row.inpatient_record;
      if (!origin || origin !== visit.name || row.status !== 'Completed')
        continue;
      const id = row.assessment_template;
      if (stage === 'Final' && row.stage === 'Interim')
        earlier.set(id, '中期评估');
      if (row.stage === 'Initial' && !earlier.has(id))
        earlier.set(id, '初期评估');
    }
  }
  const scales = catalog?.scales || [];
  const byId = new Map(scales.map((s) => [s.value, s]));
  const term = search.trim().toLowerCase();
  const matches = (...fields: (string | undefined)[]) =>
    !term || fields.some((s) => s?.toLowerCase().includes(term));
  const matchesScale = (s: Scale) => matches(s.label, s.value, s.search_code);
  const personal = (catalog?.bundles || []).filter(
    (b) =>
      matches(b.title) ||
      b.projects.some((id) => matches(id, byId.get(id)?.label)),
  );
  const shared = (catalog?.packages || []).filter(
    (p) =>
      p.stages.includes(stage) &&
      (matches(p.title, p.indication, p.department) ||
        p.items.some((i) => matches(i.template, byId.get(i.template)?.label))),
  );
  const results = scales.filter(matchesScale);
  const groups: Record<string, Scale[]> = {
    全部量表: results,
    我的常用: results.filter((s) => catalog?.favorites.includes(s.value)),
    最近使用: (catalog?.recent || [])
      .map((id) => byId.get(id))
      .filter((s): s is Scale => !!s && matchesScale(s)),
    [priorScales]: results.filter((s) => earlier.has(s.value)),
  };
  const list = groups[filter] || [];
  const names = Object.keys(domains);
  const counts = Object.fromEntries(
    names.map((name) => [
      name,
      list.filter((s) => domains[name].test(s.label + ' ' + s.value)).length,
    ]),
  );
  return { earlier, shared, personal, groups, counts, list };
}
