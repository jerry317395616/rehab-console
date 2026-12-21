import type { OrderItem, OrderRow, OrderSummary } from './service';

export type Conflict = {
  source: string;
  detail: string;
  pending: boolean;
  exact: boolean;
  later?: boolean;
};
const active = new Set(['Pending Review', 'Awaiting Signature', 'Authorized']);
export function checkOrders(
  current: OrderSummary,
  pending: OrderItem[] = [],
  records: Pick<OrderRow, 'name' | 'status' | 'order_items'>[] = [],
  editingIndex = -1,
): Conflict[] {
  const hits: Conflict[] = [];
  const compare = (
    other: OrderSummary,
    source: string,
    local: boolean,
    later = false,
  ) => {
    if (other.kind !== current.kind) return;
    if (current.kind === 'Assessment') {
      if (
        current.template &&
        current.stage &&
        current.template === other.template &&
        current.stage === other.stage
      )
        hits.push({
          source,
          pending: local,
          exact: true,
          detail: `同量表、同阶段${other.due_date ? ` · ${other.due_date}` : ''}`,
        });
      return;
    }
    if (!current.therapy_type || other.therapy_type !== current.therapy_type)
      return;
    const { start_date: start, end_date: end } = current;
    if (
      !start ||
      !end ||
      end < start ||
      !other.start_date ||
      !other.end_date ||
      other.start_date > end ||
      other.end_date < start
    )
      return;
    const exact =
      !!current.order_item &&
      current.order_item === other.order_item &&
      current.sessions === other.sessions &&
      start === other.start_date &&
      end === other.end_date;
    hits.push({
      source,
      pending: local,
      exact,
      ...(later ? { later: true } : {}),
      detail: [
        other.order_item,
        `${other.start_date} 至 ${other.end_date}`,
        other.sessions && `${other.sessions} 次`,
      ]
        .filter(Boolean)
        .join(' · '),
    });
  };
  pending.forEach((other, i) => {
    compare(
      other,
      `待开清单第 ${i + (editingIndex >= 0 && i >= editingIndex ? 2 : 1)} 项`,
      true,
      editingIndex >= 0 && i >= editingIndex,
    );
  });
  for (const record of records) {
    if (
      !active.has(record.status) ||
      (current.kind === 'Assessment' && record.status !== 'Pending Review')
    )
      continue;
    for (const item of record.order_items ?? [])
      compare(item, record.name, false);
  }
  return hits;
}

export function queueChecks(items: OrderItem[], records: OrderRow[] = []) {
  return items.map((item, index) => {
    const previous = items.slice(0, index);
    const conflicts = checkOrders(item, previous, records);
    const ref = item.plan_ref;
    const repeated = ref
      ? previous.findIndex(
          (r) => r.plan_ref?.plan === ref.plan && r.plan_ref?.line === ref.line,
        )
      : -1;
    if (repeated >= 0)
      return {
        block: true,
        note: `与第 ${repeated + 1} 项来自同一方案行，请保留一项`,
      };
    if (!conflicts.length) return null;
    const duplicate = conflicts.find((r) => r.pending && r.exact);
    if (duplicate)
      return { block: true, note: `与${duplicate.source}重复，请核对或移除` };
    if (item.kind === 'Assessment')
      return {
        block: true,
        note: `已有同量表、同阶段的待复核申请 · ${conflicts[0].source}`,
      };
    const reason = item.overlap_reason?.trim();
    const needsBasis = !item.reuse_order && (!reason || reason.length > 2000);
    return {
      block: needsBasis,
      note: `与${conflicts.map((c) => c.source).join('、')}时段重叠 · ${needsBasis ? '请编辑并填写新开依据' : item.reuse_order ? '核对原医嘱' : '已填写新开依据'}`,
    };
  });
}
