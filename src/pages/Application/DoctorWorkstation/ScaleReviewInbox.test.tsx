import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ScaleReviewInbox from './ScaleReviewInbox';

const api = vi.hoisted(() => ({
  myPendingReviews: vi.fn(),
  version: vi.fn(),
  review: vi.fn(),
}));
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('../ScaleBank/service', async (original) => ({
  ...(await original<typeof import('../ScaleBank/service')>()),
  ...api,
}));
const row = {
  name: 'SIM-1',
  title: '云桥模拟量表',
  modified: '2026-12-22 10:00:00',
  version: 1,
};
const pending = { eligible: true, items: [row] };
const detail = {
  profile: { ...row, status: 'Pending Review', created_by: '编制员' },
  content: { title: row.title, items: [], source_reference: '模拟测试' },
  can_review: true,
  can_withdraw: false,
  source_current: true,
  versions: [],
  events: [],
};
const enter = () =>
  page.getByRole('button', { name: /待我审核的量表/ }).click();
const inspect = () => page.getByRole('button', { name: '查看并审核' }).click();
const mount = () =>
  render(
    <App>
      <ScaleReviewInbox disabled={false} />
    </App>,
  );

beforeEach(() => {
  vi.resetAllMocks();
  api.myPendingReviews.mockResolvedValue(pending);
  api.version.mockResolvedValue(detail);
});

it('does not offer scale review to ineligible staff', async () => {
  api.myPendingReviews.mockResolvedValue({ eligible: false, items: [] });
  await mount();
  await expect
    .poll(() => api.myPendingReviews.mock.calls.length)
    .toBeGreaterThan(0);
  await expect
    .element(page.getByRole('button', { name: /待我审核的量表/ }))
    .not.toBeInTheDocument();
});

it('discards a changed or reassigned revision and refreshes the queue', async () => {
  await page.viewport(390, 844);
  api.version.mockResolvedValue({ ...detail, can_review: false });
  await mount();
  await enter();
  await expect.element(page.getByText(row.title)).toBeVisible();
  api.myPendingReviews.mockResolvedValue({ eligible: true, items: [] });
  await inspect();
  await expect.element(page.getByText('暂无待我审核的量表')).toBeVisible();
  await expect.element(page.getByText('审核量表修订')).not.toBeInTheDocument();
  expect(api.review).not.toHaveBeenCalled();
});

it('keeps the version checks and removes reviewed items without navigating away', async () => {
  await page.viewport(1366, 768);
  api.review.mockResolvedValue({
    ...detail,
    can_review: false,
    profile: { ...detail.profile, status: 'Published' },
  });
  await mount();
  await enter();
  await inspect();
  await page.getByRole('textbox', { name: '审核意见' }).fill('测试内容已核对');
  await page.getByRole('checkbox', { name: /题目、逐项评分/ }).click();
  await page.getByRole('checkbox', { name: /评分依据与内容权属/ }).click();
  api.myPendingReviews.mockResolvedValue({ eligible: true, items: [] });
  await page.getByRole('button', { name: '审核通过' }).click();
  await page.getByRole('button', { name: /确\s*认$/ }).click();
  await expect.element(page.getByText('暂无待我审核的量表')).toBeVisible();
  expect(api.review).toHaveBeenCalledWith(
    expect.objectContaining({
      name: row.name,
      modified: row.modified,
      decision: 'approve',
    }),
  );
});
