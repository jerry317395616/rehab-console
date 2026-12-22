import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import PlanReviewInbox from './PlanReviewInbox';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../ChargeCatalog/service', () => api);
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
const row = {
  name: 'plan-one',
  author: '送审人',
  company: '模拟机构',
  submitted: '12-22',
};
const packet = {
  ...row,
  title: '模拟动作任务',
  revision: 1,
  modified: 'v1',
  encounter: 'E01',
  reports: [{ name: 'R-1', title: '评估样例', score: 0 }],
  goals: [],
  items: [],
};
const button = (name: string | RegExp) => page.getByRole('button', { name });
const mount = () =>
  render(
    <App>
      <PlanReviewInbox disabled={false} />
    </App>,
  );
const open = async () => {
  await mount();
  await button(/待我复核的方案/).click();
  await button('查看并复核').click();
};
beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockImplementation(async (_api, method) =>
    method === 'pending' ? [row] : packet,
  );
});
it('does not show contents before choosing the assigned version, then requires explicit confirmation', async () => {
  await mount();
  await button(/待我复核的方案/).click();
  await expect.element(button('查看并复核')).toBeVisible();
  await expect.element(page.getByText('模拟动作任务')).not.toBeInTheDocument();
  await button('查看并复核').click();
  await expect.element(page.getByText('0 分')).toBeVisible();
  await page.getByText('同意并生效', { exact: true }).click();
  await page.getByRole('textbox', { name: '复核意见' }).fill('模拟方案已核对');
  await expect.element(button('确认同意并生效')).toBeDisabled();
  await page.getByRole('checkbox').click();
  api.post.mockResolvedValue({ name: row.name, status: 'Effective' });
  api.get.mockResolvedValue([]);
  await button('确认同意并生效').click();
  await expect.element(page.getByText('暂无待我复核的方案')).toBeVisible();
  expect(api.post).toHaveBeenCalledWith(
    'plan_review_inbox',
    'review',
    expect.objectContaining({
      name: 'plan-one',
      modified: 'v1',
      decision: 'approve',
      confirmed: true,
      request: expect.any(String),
    }),
  );
});
it('does not display a mismatched version', async () => {
  api.get.mockImplementation(async (_api, method) =>
    method === 'pending' ? [row] : { ...packet, name: 'other' },
  );
  await open();
  await expect.element(page.getByText(/请重新核对方案版本/)).toBeVisible();
  await expect.element(page.getByText('模拟动作任务')).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
it('requires reconfirmation after edits and keeps the return request on a transient failure', async () => {
  await open();
  await page.getByText('退回修改', { exact: true }).click();
  const note = page.getByRole('textbox', { name: '复核意见' });
  await note.fill('补充目的');
  await page.getByRole('checkbox').click();
  await note.fill('补充项目目的');
  await expect.element(button('确认退回修改')).toBeDisabled();
  await page.getByRole('checkbox').click();
  api.post
    .mockRejectedValueOnce(new Error('连接失败'))
    .mockResolvedValueOnce({ name: row.name, status: 'Returned' });
  await button('确认退回修改').click();
  await expect.element(page.getByText(/请重新核对方案版本/)).toBeVisible();
  await button('确认退回修改').click();
  await expect.poll(() => api.post.mock.calls.length).toBe(2);
  expect(api.post.mock.calls[0][2]).toEqual(api.post.mock.calls[1][2]);
});
