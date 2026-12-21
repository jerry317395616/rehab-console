import type { Handoff } from './service';

/** Pass only the order and the earliest relevant date. Booking verifies eligibility again. */
export function bookingPath(route: string | undefined, row: Handoff) {
  if (
    !route ||
    row.can_book !== true ||
    (row.booking_stage && !['first', 'followup'].includes(row.booking_stage))
  )
    return;
  const [path, search] = route.split('?');
  const params = new URLSearchParams(search);
  params.set('order', row.name);
  const effective = row.effective_from?.slice(0, 10);
  params.set(
    'date',
    row.booking_date ||
      (effective && effective > row.starts_on ? effective : row.starts_on),
  );
  return `${path}?${params}`;
}
