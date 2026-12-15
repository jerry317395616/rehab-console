import type { OrderItem, OrderRow, OrderSummary } from './service';

export type Conflict = {
  source: string;
  detail: string;
  pending: boolean;
  exact: boolean;
};
const active = new Set(['Pending Review', 'Awaiting Signature', 'Authorized']);
export function checkOrders(
  current: OrderSummary,
  pending: OrderItem[] = [],
  records: Pick<OrderRow, 'name' | 'status' | 'order_items'>[] = [],
): Conflict[] {
  const hits: Conflict[] = [];
  const compare = (other: OrderSummary, source: string, local: boolean) => {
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
    compare(other, `待开清单第 ${i + 1} 项`, true);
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
