import { menuItemRoute } from '@/services/rehab/apps';

const destinations = {
  visits: { kind: 'outpatient' },
  myVisits: { picker: true },
  dispatch: { view: 'pending' },
  returned: { view: 'returned' },
  plans: {},
  booking: {},
  tasks: {},
  Review: { tab: 'Review' },
  assess: {},
  pending: {},
  Draft: { settlement: 'Draft' },
  Unpaid: { settlement: 'Unpaid' },
  PartlyPaid: { settlement: 'PartlyPaid' },
} as const;

type Handoff = {
  kind?: 'outpatient';
  picker?: true;
  view?: 'pending' | 'returned';
  tab?: 'Review';
  settlement?: 'Draft' | 'Unpaid' | 'PartlyPaid';
};

export function summaryRoute(itemId: string, key: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(itemId) || !Object.hasOwn(destinations, key))
    return undefined;
  return `${menuItemRoute('rehab', 'Rehab', itemId)}?handoff=${key}`;
}

export function summaryFilter(key: string | null): Handoff {
  return key && Object.hasOwn(destinations, key)
    ? destinations[key as keyof typeof destinations]
    : {};
}
