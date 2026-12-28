import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import Trial from './Trial';

const preview = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('./service', () => ({ preview }));

it('distinguishes blank, partial, fully answered zero and full marks', async () => {
  const item = {
    parameter: '模拟',
    description: '填 0 或 1',
    kind: 'Range' as const,
    minimum: 0,
    maximum: 1,
    options: [],
  };
  preview
    .mockResolvedValueOnce({ answered: 1, count: 2, total: 0, range: [0, 2] })
    .mockResolvedValueOnce({ answered: 2, count: 2, total: 0, range: [0, 2] })
    .mockResolvedValueOnce({ answered: 2, count: 2, total: 2, range: [0, 2] });
  await render(
    <Trial
      items={[item, { ...item, parameter: '模拟二' }]}
      source={{ name: 'T' }}
    />,
  );
  const calculate = page.getByRole('button', { name: '计算得分' });
  const first = page.getByLabelText('第 1 题试算分值');
  const second = page.getByLabelText('第 2 题试算分值');
  await calculate.click();
  expect(preview).not.toHaveBeenCalled();
  await expect.element(page.getByText(/请至少填写一道题/)).toBeVisible();
  await first.fill('0');
  await calculate.click();
  await expect.element(page.getByText(/部分作答合计 0 分/)).toBeVisible();
  await second.fill('0');
  await calculate.click();
  await expect.element(page.getByText('试算得分 0 分')).toBeVisible();
  await first.fill('1');
  await second.fill('1');
  await calculate.click();
  await expect.element(page.getByText('试算得分 2 分')).toBeVisible();
  await page.getByRole('button', { name: '清空试算' }).click();
  await expect.element(page.getByText(/试算得分/)).not.toBeInTheDocument();
  expect(preview).toHaveBeenCalledTimes(3);
});
