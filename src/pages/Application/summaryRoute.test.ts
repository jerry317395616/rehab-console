import { expect, it, vi } from 'vitest';
import { summaryFilter, summaryRoute } from './summaryRoute';

vi.mock('@umijs/max', () => ({ request: vi.fn() }));

it.each([
  ['myVisits', { picker: true }],
  ['visits', { kind: 'outpatient' }],
  ['returned', { view: 'returned' }],
  ['dispatch', { view: 'pending' }],
  ['Review', { tab: 'Review' }],
  ['Draft', { settlement: 'Draft' }],
  ['Unpaid', { settlement: 'Unpaid' }],
  ['PartlyPaid', { settlement: 'PartlyPaid' }],
  ['tasks', {}],
  ['booking', {}],
  ['assess', {}],
  ['plans', {}],
  ['pending', {}],
] as const)(
  'routes %s to an authorized item with the matching queue',
  (key, params) => {
    const route = summaryRoute('abc123', key);
    expect(route).toBe(`/apps/rehab/Rehab/abc123?handoff=${key}`);
    expect(
      summaryFilter(
        new URL(route ?? '', 'https://example.invalid').searchParams.get(
          'handoff',
        ),
      ),
    ).toEqual(params);
  },
);
it('rejects unexpected app paths and handoff filters', () => {
  for (const item of ['..', '//invalid', '../admin', '', 'id?x'])
    expect(summaryRoute(item, 'pending')).toBeUndefined();
  for (const key of ['__proto__', 'refund', 'constructor']) {
    expect(summaryRoute('abc123', key)).toBeUndefined();
    expect(summaryFilter(key)).toEqual({});
  }
});
