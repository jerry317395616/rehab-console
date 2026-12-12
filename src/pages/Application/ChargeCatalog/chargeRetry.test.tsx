import { App, ConfigProvider } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ChargeInvoice from './ChargeInvoice';
import { chargeReadError, chargeRetryNotice } from './chargeRetry';
import SettlementPanel from './SettlementPanel';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('./service', () => ({
  get,
  post,
  searchPriceOptions: async () => [{ value: 'Standard', label: '示例价目表' }],
}));

const session = 'TR-retry-1';
const invoice = 'INV-retry-1';
const row = {
  name: session,
  patient_name: '示例患者',
  company: '示例医院',
  therapy_type: '运动训练',
  rehab_order: 'ORD-1',
  start_date: '2026-12-12',
  state: 'Pending',
  can_review: true,
};
const line = {
  key: 'L1',
  item_code: 'EX01',
  uom: '次',
  default_qty: '1',
  requirement: 'Required',
  quantity_mode: 'Fixed',
};
const preview = {
  confirmation: 'preview-1',
  rows: [
    {
      rehab_charge_line: 'L1',
      item_code: 'EX01',
      qty: '1',
      uom: '次',
      rate: 20,
      currency: 'CNY',
    },
  ],
};
const detail = {
  invoice: {
    name: invoice,
    total: '20',
    docstatus: 1,
    currency: 'CNY',
    balance_currency: 'CNY',
    outstanding: '20',
    received: '0',
    refundable: '0',
    version: 'v1',
  },
  items: [],
  actions: ['receive'],
  history: [],
  payments: [],
  credits: [],
  refund_sources: [],
  offset_sources: [],
  modes: [{ value: 'Cash', label: '现金', needs_reference: false }],
  today: '2026-12-12',
};

beforeEach(() => {
  post.mockReset();
  get.mockReset().mockImplementation(async (_, method, options) => {
    if (method === 'get_queue') {
      const data =
        options.view === 'Billed'
          ? [
              {
                ...row,
                invoice,
                state: 'Draft',
                settlement: 'Draft',
                can_review: false,
              },
            ]
          : [row];
      return { data, total: 1, success: true };
    }
    if (method === 'get_session_lines') return { lines: [line] };
    if (method === 'detail') return detail;
    throw new Error(`未预期的请求 ${method}`);
  });
});

function dbError(exc_type: string) {
  return { response: { status: 417, data: { exc_type } } };
}

async function openDraft() {
  await page.viewport(1280, 820);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App style={{ height: '90dvh' }}>
        <ChargeInvoice />
      </App>
    </ConfigProvider>,
  );
  await page.getByRole('button', { name: '核对收费' }).click();
  await page.getByRole('combobox', { name: '销售价目表' }).click();
  await page.getByText('示例价目表', { exact: true }).last().click();
  await page.getByRole('button', { name: '预览收费' }).click();
  await page.getByRole('button', { name: '生成收费草稿' }).click();
}

it('keeps the original draft request on timeout and deadlock, and never re-previews or posts twice while busy', async () => {
  const waiting = Promise.withResolvers<{ name: string }>();
  post
    .mockResolvedValueOnce(preview)
    .mockRejectedValueOnce(new Error('timeout'))
    .mockRejectedValueOnce(dbError('QueryDeadlockError'))
    .mockReturnValueOnce(waiting.promise);
  await openDraft();
  await expect.element(page.getByText(/请求超时或未收到/)).toBeVisible();
  const retry = page.getByRole('button', { name: '按原请求重试' });
  expect(post).toHaveBeenCalledTimes(2);
  const original = structuredClone(post.mock.calls[1]);
  expect(original).toEqual([
    'charge_billing',
    'create_session_invoice',
    expect.objectContaining({
      session,
      confirmation: preview.confirmation,
      execution_queue: true,
      price_list: 'Standard',
      request_id: expect.any(String),
    }),
  ]);
  await retry.click();
  await expect
    .element(page.getByText(/收费数据正由其他操作处理/))
    .toBeVisible();
  expect(post.mock.calls[2]).toEqual(original);
  const button = retry.element() as HTMLButtonElement;
  button.click();
  button.click();
  await expect.poll(() => post.mock.calls.length).toBe(4);
  expect(post.mock.calls[3]).toEqual(original);
  waiting.resolve({ name: invoice });
  await expect.element(page.getByText(/已生成收费草稿/)).toBeVisible();
  expect(post).toHaveBeenCalledTimes(4);
});

it('locates the affected session in billed records after an incomplete receipt without another write', async () => {
  post.mockResolvedValueOnce(preview).mockResolvedValueOnce({});
  await openDraft();
  await page.getByRole('button', { name: '核对收费记录' }).click();
  await expect.element(page.getByText(/上次办理结果待核对/)).toBeVisible();
  await expect
    .poll(() => get.mock.calls.at(-1)?.[2])
    .toMatchObject({ keyword: session, view: 'Billed' });
  await expect.element(page.getByText(invoice, { exact: true })).toBeVisible();
  expect(post).toHaveBeenCalledTimes(2);
});

async function collect() {
  const complete = vi.fn();
  const review = vi.fn();
  await render(
    <App>
      <SettlementPanel
        name={invoice}
        session={session}
        onComplete={complete}
        onReview={review}
      />
    </App>,
  );
  await page.getByRole('button', { name: '登记收款' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: '收付款方式' }).click();
  await page.getByText('现金', { exact: true }).last().click();
  const amount = dialog.getByRole('spinbutton', { name: '金额（CNY）' });
  await amount.fill('12');
  await dialog.getByRole('button', { name: '登记收款' }).click();
  return { complete, review, amount, dialog };
}

it('keeps payment amount, version and identifier fixed across database retries', async () => {
  post
    .mockRejectedValueOnce(dbError('QueryTimeoutError'))
    .mockRejectedValueOnce(dbError('BillingRetryError'))
    .mockResolvedValueOnce({ document: 'PAY-1' });
  const { complete, review, amount, dialog } = await collect();
  await expect.element(dialog.getByText(/等待收费数据超时/)).toBeVisible();
  await expect.element(amount).toBeDisabled();
  expect(complete).not.toHaveBeenCalled();
  const first = structuredClone(post.mock.calls[0]);
  expect(first).toEqual([
    'execution_settlement',
    'command',
    expect.objectContaining({
      action: 'receive',
      request_id: expect.any(String),
      session,
      version: 'v1',
      amount: 12,
    }),
  ]);
  const retry = dialog.getByRole('button', { name: '按原请求重试' });
  await retry.click();
  await expect
    .element(dialog.getByText(/收费数据正由其他操作处理/))
    .toBeVisible();
  await retry.click();
  await expect
    .poll(() => complete.mock.calls)
    .toEqual([['登记收款成功 PAY-1', 'receive']]);
  expect(post.mock.calls).toEqual([first, first, first]);
  expect(review).not.toHaveBeenCalled();
});

it('lets the cashier check the ledger without repeating a payment', async () => {
  post.mockRejectedValueOnce({ response: { status: 504 } });
  const { complete, review, dialog } = await collect();
  await dialog.getByRole('button', { name: '核对收费记录' }).click();
  expect(review).toHaveBeenCalledWith(session);
  expect(complete).not.toHaveBeenCalled();
  expect(post).toHaveBeenCalledTimes(1);
});

it('distinguishes temporary read failures and preserves explicit authorization and validation errors', () => {
  expect(chargeReadError(dbError('QueryTimeoutError'))).toContain(
    '请稍后重新查询',
  );
  expect(chargeRetryNotice({ response: { status: 403 } })).toBeUndefined();
  expect(chargeRetryNotice(dbError('ValidationError'))).toBeUndefined();
});
