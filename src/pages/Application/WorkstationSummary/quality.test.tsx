import dayjs from 'dayjs';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import WorkstationSummary from './index';

const read = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: read }));
const home = (enabled: unknown = true) => ({
  message: {
    can_view_order_quality: enabled,
    can_view_operations: false,
    jobs: ['康复科负责人'],
    as_of: '2026-12-21 08:00',
    timezone: 'Asia/Shanghai',
    cards: [
      { key: 'dispatch', item_id: '123', state: 'ok', count: 1 },
      { key: 'returned', item_id: '123', state: 'ok', count: 0 },
    ],
    checks: [],
  },
});
const choices = {
  message: {
    companies: ['甲机构'],
    departments: ['康复科'],
    projects: ['运动训练', '作业治疗'],
    pinned: true,
  },
};
function board(days = 7, analytics = false) {
  const end = '2026-12-21';
  const first = dayjs(end).subtract(days - 1, 'day');
  const row = {
    start: end,
    end,
    department: '康复科',
    name: 'RHB-A',
    project: '运动训练',
    stop: null,
    dispatch: 'pending',
    status: 'Authorized',
    completed: 0,
    reserved: 0,
    remaining: 1,
    planned: 1,
    flags: ['expiring', 'unassigned'],
  };
  return {
    message: {
      company: '甲机构',
      department: '康复科',
      project: '',
      start: first.format('YYYY-MM-DD'),
      end,
      as_of: end + ' 08:00',
      timezone: 'Asia/Shanghai',
      rows: [
        row,
        {
          ...row,
          name: 'RHB-B',
          project: '作业治疗',
          completed: 1,
          remaining: 0,
          flags: [],
          dispatch: 'assigned',
        },
      ],
      analysis: analytics
        ? {
            carry: 0,
            trend: Array.from({ length: days }, (_, i) => ({
              date: first.add(i, 'day').format('YYYY-MM-DD'),
              total: i === days - 1 ? 2 : 0,
              flagged: i === days - 1 ? 1 : 0,
            })),
            projects: [
              { project: '运动训练', total: 1, flagged: 1 },
              { project: '作业治疗', total: 1, flagged: 0 },
            ],
          }
        : null,
    },
  };
}
beforeEach(async () => {
  read.mockReset();
  await page.viewport(1100, 740);
});
async function open() {
  const go = vi.fn();
  await render(<WorkstationSummary variant="drawer" onOpen={go} />);
  await expect
    .element(page.getByText('医嘱质控', { exact: true }))
    .toBeVisible();
  expect(read).toHaveBeenCalledOnce();
  await page.getByText('医嘱质控', { exact: true }).click();
  return go;
}
it('requires explicit quality access in addition to a dispatch item', async () => {
  read.mockResolvedValueOnce(home('true'));
  await render(<WorkstationSummary variant="home" onOpen={vi.fn()} />);
  await expect
    .element(page.getByRole('button', { name: /待分派/ }))
    .toBeVisible();
  expect(page.getByText('医嘱质控').elements()).toHaveLength(0);
  expect(read).toHaveBeenCalledOnce();
});
it('pins the department, counts orders once, filters and opens the authorized dispatch queue', async () => {
  await page.viewport(390, 800);
  read
    .mockResolvedValueOnce(home())
    .mockResolvedValueOnce(choices)
    .mockResolvedValueOnce(board());
  const go = await open();
  const first = page.getByText('RHB-A · 康复科');
  await expect.element(first).toBeVisible();
  expect(read).toHaveBeenNthCalledWith(
    3,
    '/api/method/rehab.order_quality.get_board',
    expect.objectContaining({
      method: 'GET',
      params: { company: '甲机构', department: '康复科', project: '', days: 7 },
    }),
  );
  expect(page.getByText(/开始日期分布/).elements()).toHaveLength(0);
  expect(page.getByText('RHB-B · 康复科').elements()).toHaveLength(0);
  await expect
    .element(page.getByRole('button', { name: /待核对\s*1/ }))
    .toBeVisible();
  await page.getByRole('button', { name: /全部医嘱/ }).click();
  await expect.element(page.getByText('RHB-B · 康复科')).toBeVisible();
  await page.getByRole('textbox', { name: '查找医嘱' }).fill('rhb-a');
  expect(page.getByText('RHB-B · 康复科').elements()).toHaveLength(0);
  await first.click();
  await expect.element(page.getByText(/尚未落实责任治疗师/)).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: '前往治疗分派' }).click();
  expect(go).toHaveBeenCalledWith('123', 'dispatch');
  expect(read).toHaveBeenCalledTimes(3);
});
it('drills from separately authorized trends to rows and clears them when access changes', async () => {
  read
    .mockResolvedValueOnce(home())
    .mockResolvedValueOnce(choices)
    .mockResolvedValueOnce(board(7, true))
    .mockRejectedValueOnce({ response: { status: 403 } });
  await open();
  await page.getByText(/开始日期分布/).click();
  await page.getByRole('button', { name: /2026-12-21 · 2 条/ }).click();
  await expect.element(page.getByText('RHB-B · 康复科')).toBeVisible();
  await page.getByRole('button', { name: /作业治疗.*0 \/ 1/ }).click();
  expect(page.getByText('RHB-A · 康复科').elements()).toHaveLength(0);
  await page.getByRole('button', { name: '刷新医嘱质控' }).click();
  await expect
    .element(page.getByText('当前账号无法查看此范围的医嘱'))
    .toBeVisible();
  expect(page.getByText('RHB-B · 康复科').elements()).toHaveLength(0);
});
it('rejects stale or mismatched scopes, avoids partial totals and retries', async () => {
  const wrong = board(14);
  wrong.message.department = '其他科室';
  let late!: (data: ReturnType<typeof board>) => void;
  read
    .mockResolvedValueOnce(home())
    .mockResolvedValueOnce(choices)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          late = resolve;
        }),
    )
    .mockResolvedValueOnce(wrong)
    .mockResolvedValueOnce({ message: { limit_exceeded: true } })
    .mockResolvedValueOnce(board(1));
  await open();
  await page.getByText('近14天').click();
  await expect.element(page.getByText('暂时无法加载医嘱质控')).toBeVisible();
  expect(read.mock.calls[2][1].signal.aborted).toBe(true);
  late(board());
  await page.getByRole('button', { name: '重试医嘱质控' }).click();
  await expect.element(page.getByText('查询范围超过 200 条')).toBeVisible();
  expect(page.getByText('RHB-A · 康复科').elements()).toHaveLength(0);
  await page.getByText('今天', { exact: true }).click();
  await expect.element(page.getByText('RHB-A · 康复科')).toBeVisible();
});
