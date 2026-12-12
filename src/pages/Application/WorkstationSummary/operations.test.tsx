import dayjs from 'dayjs';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import WorkstationSummary from './index';

const read = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: read }));
const summary = (can_view_operations: unknown = true) => ({
  message: {
    can_view_operations,
    jobs: ['康复科室负责人'],
    as_of: '2026-12-12 09:20',
    timezone: 'Asia/Shanghai',
    cards: [{ key: 'booking', item_id: 'order', state: 'ok', count: 5 }],
    checks: [],
  },
});
const options = {
  companies: ['测试医院'],
  departments: ['运动康复科', '神经康复科'],
  timezone: 'Asia/Shanghai',
  today: '2026-12-12',
};
function report(days = 7, company = '测试医院', department = '', amount = 3) {
  const start = dayjs(options.today).subtract(days - 1, 'day');
  return {
    message: {
      company,
      department,
      start: start.format('YYYY-MM-DD'),
      end: options.today,
      as_of: '2026-12-12 09:40',
      timezone: options.timezone,
      patients: amount ? 1 : 0,
      encounters: amount ? 2 : 0,
      executions: amount,
      outpatient: amount ? 1 : 0,
      inpatient: amount ? amount - 1 : 0,
      trend: Array.from({ length: days }, (_, i) => ({
        date: start.add(i, 'day').format('YYYY-MM-DD'),
        count: i === days - 1 ? amount : 0,
      })),
    },
  };
}
async function open(view: 'home' | 'drawer' = 'home') {
  await render(
    <div style={{ padding: 20 }}>
      <WorkstationSummary variant={view} onOpen={vi.fn()} />
    </div>,
  );
  await expect
    .element(page.getByRole('button', { name: /待预约/ }))
    .toBeVisible();
  expect(read).toHaveBeenCalledOnce();
  await page.getByText('运营看板', { exact: true }).click();
}
const metrics = () => page.getByText('治疗人数', { exact: true });
const endpoint = '/api/method/rehab.workstation_summary.';
beforeEach(async () => {
  read.mockReset();
  await page.viewport(1100, 770);
});
it.each([false, 'true', 1, null])(
  'does not show operations without explicit authorization (%s)',
  async (value) => {
    read.mockResolvedValueOnce(summary(value));
    await render(<WorkstationSummary variant="drawer" onOpen={vi.fn()} />);
    await expect
      .element(page.getByRole('button', { name: /待预约/ }))
      .toBeVisible();
    expect(page.getByText('运营看板').elements()).toHaveLength(0);
    expect(read).toHaveBeenCalledOnce();
  },
);
it('loads the dashboard on demand, reports the effective department and restores the queue', async () => {
  read
    .mockResolvedValueOnce(summary())
    .mockResolvedValueOnce({ message: options })
    .mockResolvedValueOnce(report(7, '测试医院', '运动康复科'));
  await open();
  await expect.element(metrics()).toBeVisible();
  expect(read).toHaveBeenNthCalledWith(
    2,
    `${endpoint}operations_options`,
    expect.objectContaining({ method: 'GET', skipErrorHandler: true }),
  );
  expect(read).toHaveBeenNthCalledWith(
    3,
    `${endpoint}get_operations`,
    expect.objectContaining({
      method: 'GET',
      params: { company: '测试医院', department: '', days: 7 },
      skipErrorHandler: true,
    }),
  );
  await expect.element(page.getByText('测试医院 · 运动康复科')).toBeVisible();
  await expect
    .element(page.getByText('2026-12-06 至 2026-12-12'))
    .toBeVisible();
  await expect
    .element(page.getByText('更新于 2026-12-12 09:40 · Asia/Shanghai'))
    .toBeVisible();
  await expect.element(page.getByText(/按实际治疗结束日统计/)).toBeVisible();
  const distribution = page
    .getByRole('region', { name: '治疗场景分布' })
    .element().textContent;
  expect(distribution).toContain('门诊 1 次');
  expect(distribution).toContain('住院 2 次');
  await expect.element(page.getByText('2026-12-12 · 3 次')).toBeVisible();
  await page.getByRole('button', { name: '前一天' }).click();
  await expect.element(page.getByText('2026-12-11 · 0 次')).toBeVisible();
  await page.getByText('岗位待办', { exact: true }).click();
  await expect
    .element(page.getByRole('button', { name: /待预约/ }))
    .toBeVisible();
  expect(metrics().elements()).toHaveLength(0);
  expect(read).toHaveBeenCalledTimes(3);
});
it('waits for a company, resets the department on company switches and discards late results', async () => {
  let resolveLate!: (value: unknown) => void;
  read
    .mockResolvedValueOnce(summary())
    .mockResolvedValueOnce({
      message: { ...options, companies: ['甲机构', '乙机构'] },
    })
    .mockResolvedValueOnce(report(7, '甲机构'))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLate = resolve;
        }),
    )
    .mockResolvedValueOnce(report(7, '乙机构', '', 8));
  await open('drawer');
  await expect.element(page.getByText(/请选择统计机构/)).toBeVisible();
  expect(read).toHaveBeenCalledTimes(2);
  const company = page.getByRole('combobox', { name: '统计机构' });
  await company.click();
  await page.getByText('甲机构', { exact: true }).last().click();
  await expect.element(metrics()).toBeVisible();
  await page.getByRole('combobox', { name: '统计科室' }).click();
  await page.getByText('运动康复科', { exact: true }).last().click();
  await expect.element(metrics()).not.toBeInTheDocument();
  expect(read.mock.calls[3][1].params).toEqual({
    company: '甲机构',
    department: '运动康复科',
    days: 7,
  });
  await company.click();
  await page.getByText('乙机构', { exact: true }).last().click();
  await expect.element(page.getByText('2026-12-12 · 8 次')).toBeVisible();
  expect(read.mock.calls[3][1].signal.aborted).toBe(true);
  expect(read.mock.calls[4][1].params).toEqual({
    company: '乙机构',
    department: '',
    days: 7,
  });
  resolveLate(report(7, '甲机构', '运动康复科', 16));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await expect.element(page.getByText('2026-12-12 · 8 次')).toBeVisible();
  expect(page.getByText('2026-12-12 · 16 次').elements()).toHaveLength(0);
});
it('clears stale numbers on failure, rejects out-of-scope and missing counts and retries 14 days', async () => {
  read
    .mockResolvedValueOnce(summary())
    .mockResolvedValueOnce({ message: options })
    .mockResolvedValueOnce(report())
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(report(14, '错误机构'))
    .mockResolvedValueOnce({
      message: { ...report(14).message, executions: null },
    })
    .mockResolvedValueOnce(report(14, '测试医院', '', 0))
    .mockRejectedValueOnce({ response: { status: 403 } });
  await open();
  await expect.element(metrics()).toBeVisible();
  await page.getByText('近14天').click();
  const retry = page.getByRole('button', { name: '重试运营统计' });
  await expect.element(retry).toBeVisible();
  expect(metrics().elements()).toHaveLength(0);
  await retry.click();
  await expect.element(page.getByText('暂时无法加载运营统计')).toBeVisible();
  expect(page.getByText(/错误机构/).elements()).toHaveLength(0);
  await retry.click();
  await expect.element(page.getByText('暂时无法加载运营统计')).toBeVisible();
  expect(metrics().elements()).toHaveLength(0);
  await retry.click();
  await expect
    .element(page.getByText('所选范围内暂无已完成的治疗'))
    .toBeVisible();
  expect(read.mock.calls.at(-1)?.[1].params.days).toBe(14);
  await page.getByRole('button', { name: '刷新运营看板' }).click();
  await expect
    .element(page.getByText('当前账号无法查看此范围的运营统计'))
    .toBeVisible();
  expect(metrics().elements()).toHaveLength(0);
});
it('distinguishes access denial and empty options without a data request', async () => {
  read
    .mockResolvedValueOnce(summary())
    .mockRejectedValueOnce({ response: { status: 403 } })
    .mockResolvedValueOnce({ message: { ...options, companies: [] } });
  await open('drawer');
  await expect
    .element(page.getByText('当前账号无法查看此范围的运营统计'))
    .toBeVisible();
  await page.getByRole('button', { name: '重试运营统计' }).click();
  await expect.element(page.getByText(/暂无可查看的机构/)).toBeVisible();
  expect(read).toHaveBeenCalledTimes(3);
  expect(read.mock.calls.at(-1)?.[0]).toBe(`${endpoint}operations_options`);
});
it('ignores a late unauthorized response after closing and handles a live session expiry once', async () => {
  const expired = vi.fn();
  let rejectLate!: (value: unknown) => void;
  read
    .mockResolvedValueOnce(summary())
    .mockResolvedValueOnce({ message: options })
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectLate = reject;
        }),
    )
    .mockRejectedValueOnce({ response: { status: 401 } });
  window.addEventListener('rehab:session-expired', expired);
  try {
    await open();
    await expect.poll(() => read.mock.calls.length).toBe(3);
    await page.getByText('岗位待办').click();
    expect(read.mock.calls[2][1].signal.aborted).toBe(true);
    rejectLate({ response: { status: 401 } });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(expired).not.toHaveBeenCalled();
    await page.getByText('运营看板').click();
    await expect.poll(() => expired.mock.calls.length).toBe(1);
    expect(metrics().elements()).toHaveLength(0);
  } finally {
    window.removeEventListener('rehab:session-expired', expired);
  }
});
it.each([320, 390, 650, 1180])(
  'renders a 30-day report at %i px without horizontal overflow',
  async (width) => {
    await page.viewport(width, 840);
    read
      .mockResolvedValueOnce(summary())
      .mockResolvedValueOnce({ message: options })
      .mockResolvedValueOnce(report())
      .mockResolvedValueOnce(report(30, '测试医院', '', 123456));
    await open(width === 1180 ? 'home' : 'drawer');
    await expect.element(metrics()).toBeVisible();
    await page.getByText('近30天').click();
    await expect
      .element(page.getByText('2026-11-13 至 2026-12-12'))
      .toBeVisible();
    expect(read.mock.calls.at(-1)?.[1].params.days).toBe(30);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
    for (const dayLabel of ['近7天', '近14天', '近30天']) {
      const item = page.getByText(dayLabel, { exact: true }).element();
      expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth + 1);
    }
    expect(
      page
        .getByRole('slider', { name: '查看每日治疗次数' })
        .element()
        .getBoundingClientRect().width,
    ).toBeGreaterThan(180);
  },
);
