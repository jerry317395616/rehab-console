import { expect, it, vi } from 'vitest';
import { planExpiry } from './PlanOverview';

vi.mock('@umijs/max', () => ({ request: vi.fn() }));
it('evaluates enabled plans at the site year boundary', () => {
  const plan = { site_today: '2026-12-28', enabled: 1, ends_on: '2026-12-31' };
  expect(planExpiry(plan)).toContain('3 天后到期');
  expect(planExpiry({ ...plan, enabled: 0 })).toBe('');
  expect(planExpiry({ ...plan, ends_on: '2027-01-20' })).toBe('');
  expect(planExpiry({ ...plan, site_today: '2026-12-31' })).toContain(
    '今日到期',
  );
  expect(planExpiry({ ...plan, site_today: '2027-01-01' })).toContain('已结束');
});
