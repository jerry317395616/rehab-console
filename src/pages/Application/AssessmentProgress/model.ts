export const stages: Record<string, string> = {
  Initial: '初评',
  Interim: '中评',
  Final: '终评',
};
export const directions = {
  HigherBetter: '分值越高越好',
  HigherWorse: '分值越低越好',
  Descriptive: '未指定改善方向',
};
export const decisions: Record<string, string> = {
  Achieved: '已达成',
  'Partially Achieved': '部分达成',
  'Not Achieved': '未达成',
};
export type Point = {
  name: string;
  stage: string;
  at: string;
  score: number;
  grade?: string;
  worker: string;
  conclusion: string;
  advice: string;
  items: { value: number | null; label?: string; state: string }[];
  dimensions: (number | null)[];
};
export type Goal = {
  name: string;
  title: string;
  baseline: string;
  target: string;
  observation: string;
  outcome?: string;
  observed?: string;
  due: string;
  episode: string;
};
export type Series = {
  id: string;
  visit: string;
  episode?: string;
  title: string;
  fingerprint: string;
  version?: number;
  direction: keyof typeof directions;
  points: Point[];
  items: string[];
  axes: { label: string; low: number; high: number }[];
  baseline: number;
  delta: number | null;
  change: string;
  warning?: string;
  goals: Goal[];
  summary: string;
  printable: boolean;
  stamp: string;
};
export type Bound = {
  patient: string;
  key?: string;
  anchor?: string;
  episode?: string;
};
export type Dataset = Bound & {
  company: string;
  patient_name: string;
  groups: Series[];
  notice?: string;
};
export const signed = (v: number) => (v > 0 ? '+' + v : String(v));
export const diff = (a: number | null, b: number | null) =>
  a === null || b === null ? '—' : signed(Number((b - a).toFixed(6)));
export const date = (p: Point) => (p.at ? p.at.slice(5, 16) : '时间未核实');
export function checked(d: Dataset, b: Bound) {
  if (
    !d ||
    d.patient !== b.patient ||
    d.key !== b.key ||
    d.anchor !== b.anchor ||
    d.episode !== b.episode ||
    !Array.isArray(d.groups) ||
    d.groups.some(
      (g) =>
        !g.points?.length ||
        !g.points[g.baseline] ||
        !g.stamp ||
        !g.id ||
        !g.visit ||
        g.points.some((p) => !Number.isFinite(p.score)) ||
        (b.key && g.visit !== b.key) ||
        (b.episode && g.episode !== b.episode),
    )
  )
    throw Error('无法核对患者、就诊或评估范围，请刷新。');
  return d;
}
