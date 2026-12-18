import { useState } from 'react';
import type { Workspace } from './chartService';

type Item = NonNullable<Workspace['templates']>[number];
type Memory = { stars: string[]; recent: string[] };
const id = (row: Item) => row.family || row.value;
const blank = () => ({ stars: [], recent: [] });
function load(key?: string): Memory {
  if (!key) return blank();
  try {
    const previous = JSON.parse(localStorage.getItem(key) || 'null');
    const valid = (v: unknown) =>
      Array.isArray(v) && v.every((i) => typeof i === 'string');
    if (valid(previous?.stars) && valid(previous?.recent)) return previous;
  } catch {}
  return blank();
}
export function recommendations(rows: Item[], context: string, prefs: Memory) {
  const match = context === 'inpatient' ? '住院' : '门诊';
  const exclude = context === 'inpatient' ? '门诊' : '住院';
  return rows
    .map((item) => {
      const label = item.label + ' ' + (item.category || '');
      const visit = label.includes(match);
      const other = label.includes(exclude) && !visit;
      const star = prefs.stars.includes(id(item));
      const recent = prefs.recent.indexOf(id(item));
      const score =
        (other ? -100 : 0) +
        (visit ? 50 : 0) +
        (star ? 24 : 0) +
        (recent < 0 ? 0 : 12 - recent) +
        (item.kind === 'Chart' ? 5 : 0) +
        (item.scope === 'Department' ? 2 : 0);
      return {
        ...item,
        score,
        star,
        recent,
        reason: visit
          ? match + '匹配'
          : other
            ? ''
            : item.kind === 'Chart' && item.scope === 'Department'
              ? '本科室病历'
              : '',
      };
    })
    .sort((a, b) => b.score - a.score);
}
export function useChartTemplates(initial: Workspace) {
  const key = initial.preference_key
    ? 'rehab.template-picks.v1.' + initial.preference_key
    : undefined;
  const [memory, set] = useState(() => load(key));
  const [rows, refresh] = useState(initial.templates);
  const [filter, change] = useState('all');
  const ranked = recommendations(rows || [], initial.identity.kind, memory);
  const visible =
    filter === 'stars'
      ? ranked.filter((r) => r.star)
      : filter === 'recent'
        ? ranked
            .filter((r) => r.recent >= 0)
            .sort((a, b) => a.recent - b.recent)
        : ranked;
  function remember(item: Item, favorite = false) {
    const name = id(item);
    const list = favorite ? 'stars' : 'recent';
    const rest = memory[list].filter((code) => code !== name);
    const updated = {
      ...memory,
      [list]:
        favorite && memory.stars.includes(name)
          ? rest
          : [name, ...rest].slice(0, favorite ? 100 : 10),
    };
    set(updated);
    if (key)
      try {
        localStorage.setItem(key, JSON.stringify(updated));
      } catch {}
  }
  return { ranked, visible, filter, change, remember, rows, refresh };
}
