import { App } from 'antd';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ChargeQueue from './ChargeQueue';

const read = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('./service', () => ({ get: read }));

function fixture(index: number, billed: boolean) {
  return {
    name: `SESSION-2026-00${index}`,
    patient_name: `示例患者${index}`,
    therapy_type: '运动功能康复训练（个体）',
    practitioner_name: '示例治疗师',
    start_date: '2026-12-12',
    start_time: '10:30:00.324100',
    duration: 30,
    state: billed ? 'Draft' : index === 1 ? 'Blocked' : 'Pending',
    invoice: billed ? 'INV-12345' : undefined,
    settlement: billed ? 'Draft' : undefined,
    reason: !billed && index === 1 ? '请补齐收费项目对照' : undefined,
    can_review: !billed && index !== 1,
  };
}

beforeEach(() => {
  read.mockReset().mockImplementation(async (_app, _method, query) => {
    const billed = query.view === 'Billed';
    const total = query.keyword === 'INV-12345' ? 1 : 20;
    return {
      data: Array.from({ length: total }, (_, i) => fixture(i, billed)),
      total,
      success: true,
    };
  });
});

it.each(['Draft', 'Unpaid', 'PartlyPaid'] as const)(
  'opens the %s collection queue from the overview',
  async (state) => {
    await render(
      <App>
        <ChargeQueue onOpen={vi.fn()} initialSettlement={state} />
      </App>,
    );
    await expect
      .element(page.getByRole('tab', { name: '收费记录' }))
      .toHaveAttribute('aria-selected', 'true');
    await vi.waitFor(() =>
      expect(read).toHaveBeenLastCalledWith(
        'execution_charging',
        'get_queue',
        expect.objectContaining({
          view: 'Billed',
          settlement: state,
          current: 1,
        }),
      ),
    );
  },
);

it.each([1366, 390])(
  'keeps billing controls fixed while scrolling at %i px',
  async (width) => {
    await page.viewport(width, 768);
    const open = vi.fn();
    await render(
      <App style={{ height: '100dvh' }}>
        <ChargeQueue onOpen={open} />
      </App>,
    );
    await expect.element(page.getByText('示例患者0')).toBeVisible();
    const row = page.getByText('示例患者0').element().closest('tr');
    const body = row?.closest('.ant-table-body');
    if (!row || !body) throw new Error('Expected the scrollable billing queue');
    await vi.waitFor(() => {
      expect(body.clientHeight).toBeGreaterThan(300);
      expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
      expect(body.getBoundingClientRect().bottom).toBeLessThanOrEqual(768);
      expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        width + 1,
      );
    });
    await expect.element(page.getByText('请补齐收费项目对照')).toBeVisible();
    await page.getByRole('button', { name: '核对收费' }).first().click();
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'SESSION-2026-000' }),
    );
    const top = page
      .getByRole('tab', { name: '待收费' })
      .element()
      .getBoundingClientRect().top;
    body.scrollTop = body.scrollHeight;
    await expect.element(page.getByText('示例患者19')).toBeVisible();
    expect(
      page
        .getByRole('tab', { name: '待收费' })
        .element()
        .getBoundingClientRect().top,
    ).toEqual(top);
  },
);

function Harness() {
  const [receipt, setReceipt] = useState<{
    message: string;
    draft?: string;
    withdrawn?: boolean;
  }>();
  return (
    <App style={{ height: '85dvh' }}>
      <button
        type="button"
        onClick={() => setReceipt({ message: '草稿生成', draft: 'INV-12345' })}
      >
        测试生成
      </button>
      <button
        type="button"
        onClick={() => setReceipt({ message: '草稿撤回', withdrawn: true })}
      >
        测试撤回
      </button>
      <ChargeQueue receipt={receipt} onOpen={vi.fn()} />
    </App>
  );
}

it('locates just-created drafts, clears stale filters and returns withdrawn drafts to pending', async () => {
  await page.viewport(1280, 820);
  await render(<Harness />);
  await page.getByRole('tab', { name: '收费记录' }).click();
  await page.getByRole('combobox', { name: '结算状态' }).click();
  await page.getByText('待收款', { exact: true }).last().click();
  await vi.waitFor(() =>
    expect(read).toHaveBeenLastCalledWith(
      'execution_charging',
      'get_queue',
      expect.objectContaining({ view: 'Billed', settlement: 'Unpaid' }),
    ),
  );
  await page.getByText('测试生成').click();
  await vi.waitFor(() =>
    expect(read).toHaveBeenLastCalledWith(
      'execution_charging',
      'get_queue',
      expect.objectContaining({
        view: 'Billed',
        keyword: 'INV-12345',
        current: 1,
      }),
    ),
  );
  expect(read.mock.calls.at(-1)?.[2].settlement).toBeUndefined();
  await expect
    .element(page.getByText('INV-12345', { exact: true }))
    .toBeVisible();
  await page.getByText('测试撤回').click();
  await vi.waitFor(() =>
    expect(read).toHaveBeenLastCalledWith(
      'execution_charging',
      'get_queue',
      expect.objectContaining({ view: 'Pending', keyword: '' }),
    ),
  );
  await expect.element(page.getByText('草稿撤回')).toBeVisible();
});

it('only reports an empty queue after the current query confirms it', async () => {
  let finish!: (value: unknown) => void;
  const delayed = new Promise((resolve) => {
    finish = resolve;
  });
  read.mockResolvedValueOnce({ data: [], total: 0, success: true });
  read.mockReturnValueOnce(delayed);
  await render(
    <App>
      <ChargeQueue onOpen={vi.fn()} />
    </App>,
  );
  await expect.element(page.getByText('暂无待收费的治疗记录')).toBeVisible();
  await page.getByRole('tab', { name: '收费记录' }).click();
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  await expect.element(page.getByText('正在查询收费记录…')).toBeInTheDocument();
  expect(document.body.textContent).not.toContain('暂无收费记录');
  finish({ data: [fixture(0, true)], total: 1, success: true });
  await expect
    .element(page.getByText('INV-12345', { exact: true }))
    .toBeVisible();
  expect(document.body.textContent).not.toContain('正在查询收费记录');
});

it('does not treat an incomplete reply as a confirmed empty queue', async () => {
  read.mockResolvedValueOnce({ data: [], total: 1, success: true });
  await render(
    <App>
      <ChargeQueue onOpen={vi.fn()} />
    </App>,
  );
  await expect
    .element(page.getByRole('button', { name: '重新查询' }))
    .toBeVisible();
  expect(document.body.textContent).not.toContain('暂无待收费的治疗记录');
});

it('hides stale rows on a failed refresh and retries the same queue', async () => {
  await page.viewport(1280, 820);
  await render(
    <App style={{ height: '100dvh' }}>
      <ChargeQueue onOpen={vi.fn()} />
    </App>,
  );
  const review = page.getByRole('button', { name: '核对收费' }).first();
  await expect.element(review).toBeVisible();
  read.mockRejectedValueOnce(new Error('unavailable'));
  await page.getByRole('button', { name: '刷新收费清单' }).click();
  const retry = page.getByRole('button', { name: '重新查询' });
  await expect.element(retry).toBeVisible();
  await expect.element(review).not.toBeInTheDocument();
  await retry.click();
  await expect.element(review).toBeVisible();
  await expect.element(retry).not.toBeInTheDocument();
});
