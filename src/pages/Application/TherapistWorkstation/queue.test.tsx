import { App, ConfigProvider } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TherapistWorkstation from './index';
import type { TaskRow } from './service';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));

function task(index: number): TaskRow {
  return {
    name: `TASK-${index}`,
    patient_name: `模拟患者${index}`,
    therapy_type: '日常生活活动能力康复训练（个体）',
    rehab_order: `RHB-ORD-2026-000${index}`,
    starts_at: '2026-12-12 10:00',
    ends_at: '2026-12-12 10:30',
    assigned_to_name: '模拟治疗师',
    phase: 'Review',
    execution:
      index === 0
        ? { label: '待核对', reason: '请核实医嘱状态', order_ready: false }
        : undefined,
  };
}

const query = vi.fn();
beforeEach(() => {
  query.mockReset().mockImplementation(async () => ({
    success: true,
    data: Array.from({ length: 20 }, (_, i) => task(i)),
    total: 20,
  }));
  api.mockReset().mockImplementation(async (url: string, config) => {
    if (url.endsWith('.options'))
      return {
        message: {
          date: '2026-12-12',
          timezone: 'Asia/Shanghai',
          scope: 'mine',
        },
      };
    expect(url).toMatch(/\.queue$/);
    return { message: await query(config.params) };
  });
});

async function mount(initialTab: string, initialDate?: string) {
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App style={{ height: '100dvh' }}>
        <TherapistWorkstation
          initialTab={initialTab}
          initialDate={initialDate}
        />
      </App>
    </ConfigProvider>,
  );
}

it.each([1366, 820, 390, 320])(
  'keeps filters, status and pagination in place at %i px',
  async (width) => {
    await page.viewport(width, 768);
    await mount('Review', '2026-12-14');
    await expect
      .element(page.getByText('模拟患者0', { exact: true }))
      .toBeVisible();
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-12-14',
        tab: 'Review',
        scope: 'mine',
      }),
    );
    await expect.element(page.getByText('请核实医嘱状态')).toBeVisible();
    const body = page
      .getByText('模拟患者0', { exact: true })
      .element()
      .closest('.ant-table-body');
    if (!body) throw new Error('Expected an internally scrolling task list');
    const top = page
      .getByLabelText('任务日期')
      .element()
      .getBoundingClientRect().top;
    const pager = document.querySelector('.ant-table-pagination');
    if (!pager) throw new Error('Expected a fixed pager');
    await vi.waitFor(() => {
      expect(body.clientHeight).toBeGreaterThan(300);
      expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
      expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        width + 1,
      );
      expect(pager.getBoundingClientRect().bottom).toBeLessThanOrEqual(768);
      expect(body.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        pager.getBoundingClientRect().top + 1,
      );
    });
    const bottom = pager.getBoundingClientRect().top;
    body.scrollTop = body.scrollHeight;
    await expect
      .element(page.getByText('模拟患者19', { exact: true }))
      .toBeVisible();
    expect(
      page.getByLabelText('任务日期').element().getBoundingClientRect().top,
    ).toBe(top);
    expect(pager.getBoundingClientRect().top).toBe(bottom);
    expect(body.scrollTop).toBeGreaterThan(0);
  },
);

it('ignores unsupported landing tabs and dates and protects the latest filter from slower requests', async () => {
  await page.viewport(1366, 768);
  await mount('constructor', '2026-02-30');
  await expect
    .element(page.getByText('模拟患者0', { exact: true }))
    .toBeVisible();
  expect(query).toHaveBeenCalledWith(
    expect.objectContaining({ date: '2026-12-12', tab: '' }),
  );
  let rejectLate: ((reason: Error) => void) | undefined;
  query.mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectLate = reject;
      }),
  );
  await page.getByRole('button', { name: '后一天' }).click();
  await expect.poll(() => query.mock.calls.at(-1)?.[0].date).toBe('2026-12-13');
  await expect
    .element(page.getByText('模拟患者0', { exact: true }))
    .not.toBeInTheDocument();
  await page.getByLabelText('搜索治疗任务').fill(' 训练 ');
  await page.getByRole('tab', { name: '待接单' }).click();
  await expect
    .element(page.getByText('模拟患者0', { exact: true }))
    .toBeVisible();
  expect(query).toHaveBeenLastCalledWith(
    expect.objectContaining({
      date: '2026-12-13',
      keyword: '训练',
      tab: 'Claim',
      current: 1,
    }),
  );
  rejectLate?.(new Error('late'));
  await page.getByRole('combobox', { name: '责任范围' }).click();
  await expect.element(page.getByText('重新查询')).not.toBeInTheDocument();
  await page.getByText('权限内任务', { exact: true }).last().click();
  await expect
    .poll(() => query.mock.calls.at(-1)?.[0])
    .toMatchObject({
      date: '2026-12-13',
      keyword: '训练',
      tab: 'Claim',
      scope: 'visible',
    });
});

it('moves back to the last populated page after the final pending task is removed', async () => {
  await page.viewport(1366, 768);
  let total = 21;
  query.mockImplementation(async ({ current, page_size }) => {
    const offset = (current - 1) * page_size;
    return {
      success: true,
      total,
      data: Array.from(
        { length: Math.min(total - offset, page_size) },
        (_, i) => task(i + offset),
      ),
    };
  });
  await mount('Review');
  await expect
    .element(page.getByText('模拟患者0', { exact: true }))
    .toBeVisible();
  await page.getByText('2', { exact: true }).click();
  await expect
    .element(page.getByText('模拟患者20', { exact: true }))
    .toBeVisible();
  total = 20;
  await page.getByRole('button', { name: '刷新任务队列' }).click();
  await expect
    .element(page.getByText('模拟患者0', { exact: true }))
    .toBeVisible();
  expect(query).toHaveBeenLastCalledWith(
    expect.objectContaining({ tab: 'Review', current: 1, page_size: 20 }),
  );
  await expect
    .element(page.getByText('模拟患者20', { exact: true }))
    .not.toBeInTheDocument();
});

it('hides stale actions after failed refresh and retries the same query', async () => {
  await page.viewport(390, 768);
  await mount('Review');
  await page.getByLabelText('搜索治疗任务').fill('患者');
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => query.mock.calls.at(-1)?.[0].keyword).toBe('患者');
  const open = page.getByRole('button', { name: '核对记录' }).first();
  await expect.element(open).toBeVisible();
  query.mockRejectedValueOnce(new Error('offline'));
  await page.getByRole('button', { name: '刷新任务队列' }).click();
  const retry = page.getByRole('button', { name: '重新查询' });
  await expect.element(retry).toBeVisible();
  await expect.element(open).not.toBeInTheDocument();
  await retry.click();
  await expect.element(open).toBeVisible();
  expect(query).toHaveBeenLastCalledWith(
    expect.objectContaining({ keyword: '患者', tab: 'Review' }),
  );
  await expect.element(retry).not.toBeInTheDocument();
});

it('filters exceptions across the scoped queue while keeping their original phase', async () => {
  await page.viewport(1366, 768);
  query.mockImplementation(async () => ({
    success: true,
    total: 1,
    data: [{ ...task(0), flag: '已过预约时段', attention: true }],
    counts: { all: 42, Attention: 1, Review: 1 },
  }));
  await mount('');
  const tab = page.getByRole('tab', { name: '待关注' });
  await expect.element(tab).toHaveTextContent('待关注1');
  await tab.click();
  await expect.element(page.getByText('已过预约时段')).toBeVisible();
  expect(query).toHaveBeenLastCalledWith(
    expect.objectContaining({ tab: 'Attention', current: 1 }),
  );
  await expect
    .element(page.getByRole('tab', { name: '全部' }))
    .toHaveTextContent('全部42');
});
