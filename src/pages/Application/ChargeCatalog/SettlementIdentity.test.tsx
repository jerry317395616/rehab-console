import { App, ConfigProvider } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ChargeInvoice from './ChargeInvoice';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('./service', () => ({
  get,
  post,
  searchPriceOptions: async () => [{ value: 'LIST-1', label: '隔离价目表' }],
}));

const session = 'TEST-RECORD-0002';
const invoice = 'TEST-INVOICE-0002';
const person = '同名患者甲';
const item = '合成治疗项目乙';
const row = {
  name: session,
  patient_name: person,
  therapy_type: item,
  rehab_order: 'ORD-B',
  start_date: '2026-12-10',
  start_time: '11:12:13.10000',
  company: '隔离医院',
  practitioner_name: '执行乙',
  duration: 20,
  state: 'Pending',
  can_review: true,
};
const code = `CODE-${'X'.repeat(52)}`;
const pricing = {
  pricing_date: '2026-12-28',
  price_periods: {
    标准目录: { valid_from: '2026-12-22', valid_upto: '2026-12-31' },
  },
};
const detail = {
  ...pricing,
  invoice: {
    name: invoice,
    customer: '隔离客户甲',
    selling_price_list: 'Standard Selling',
    total: '36.00',
    outstanding: '20.00',
    received: '16.00',
    currency: 'CNY',
    balance_currency: 'CNY',
    posting_date: '2026-12-10',
    refunded: '0',
    credited: '0',
    refundable: '0',
    docstatus: 1,
    version: 'v1',
  },
  actions: ['receive'],
  items: [
    {
      name: 'LINE-2',
      item_code: code,
      qty: '2',
      uom: 'Nos',
      rate: '18.00',
      amount: '36.00',
      price_reference: '标准目录',
    },
  ],
  history: [
    {
      id: 'H2',
      actor: '收费员乙',
      action: 'receive',
      at: '2026-12-11',
      reference: 'PAY-ID-001',
      reason: '部分收款',
    },
  ],
  payments: [
    {
      name: 'PAY-ID-001',
      kind: 'Receive',
      amount: '16.00',
      date: '2026-12-11',
    },
  ],
  today: '2026-12-11',
  credits: [],
  refund_sources: [],
  offset_sources: [],
  modes: [{ value: 'Cash', label: '现金' }],
};
beforeEach(() => {
  post.mockReset().mockResolvedValue({
    ...pricing,
    confirmation: 'PREVIEW',
    rows: [
      {
        rehab_charge_line: 'L2',
        rehab_charge_price: '标准目录',
        item_code: code,
        qty: '2',
        uom: 'Nos',
        rate: 18,
        currency: 'CNY',
      },
    ],
  });
  get.mockReset().mockImplementation(async (_, method, params) => {
    if (method === 'get_queue') {
      const data =
        params.view === 'Billed'
          ? [
              {
                ...row,
                invoice,
                can_review: false,
                state: 'Invoiced',
                settlement: 'PartlyPaid',
              },
            ]
          : [
              {
                ...row,
                name: 'TEST-RECORD-0001',
                therapy_type: '合成治疗项目甲',
              },
              row,
            ];
      return { data, total: data.length, success: true };
    }
    if (method === 'get_session_lines') {
      expect(params.session).toBe(session);
      return {
        lines: [
          {
            key: 'L2',
            item_code: code,
            default_qty: '2',
            uom: '次',
            requirement: 'Required',
            quantity_mode: 'Fixed',
          },
        ],
      };
    }
    if (method === 'detail') {
      expect(params).toEqual({ session, name: invoice });
      return detail;
    }
    throw Error('unexpected request');
  });
});

async function open(width: number) {
  await page.viewport(width, 810);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App style={{ height: '96dvh' }}>
        <ChargeInvoice />
      </App>
    </ConfigProvider>,
  );
}

async function assertRecord(title: string) {
  const dialog = page
    .getByRole('dialog')
    .filter({ has: page.getByText(title, { exact: true }) })
    .last();
  const context = dialog.getByRole('region', { name: '患者核对' });
  await expect.element(context.getByText(person)).toBeVisible();
  await expect.element(context.getByText(item)).toBeVisible();
  await expect.element(context.getByText(`治疗记录 ${session}`)).toBeVisible();
  expect(context.element().textContent).not.toMatch(
    /患者编号|TEST-RECORD-0001|隔离客户甲/,
  );
  expect(dialog.element().scrollWidth).toBeLessThanOrEqual(
    window.innerWidth + 1,
  );
  for (const body of dialog.element().querySelectorAll('.ant-table-content')) {
    expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
  }
  return dialog;
}
it.each([390, 1366])(
  'preserves selected therapy record after choosing one of two same-name patients at %i px',
  async (width) => {
    await open(width);
    await page
      .getByRole('row')
      .filter({ hasText: item })
      .getByRole('button', { name: '核对收费' })
      .click();
    await expect.element(page.getByText(code)).toBeVisible();
    await assertRecord('执行收费核对');
    await page.getByRole('combobox', { name: '销售价目表' }).click();
    await page.getByText('隔离价目表', { exact: true }).last().click();
    await page.getByRole('button', { name: '预览收费' }).click();
    const dialog = await assertRecord('确认生成收费草稿');
    await expect.element(dialog.getByText('18 CNY')).toBeVisible();
    await expect
      .element(dialog.getByText('价格有效期 2026-12-22 至 2026-12-31'))
      .toBeVisible();
    await expect.element(dialog.getByText('个', { exact: true })).toBeVisible();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      'charge_billing',
      'preview_session',
      expect.objectContaining({ session }),
    );
  },
);
it('keeps the patient, record, customer and server balances distinct when recording a payment', async () => {
  await open(390);
  await page.getByRole('tab', { name: '收费记录' }).click();
  await page.getByRole('button', { name: '查看详情' }).click();
  await expect.element(page.getByText('价格编号 标准目录')).toBeVisible();
  await expect
    .element(page.getByText('当前目录有效期 2026-12-22 至 2026-12-31'))
    .toBeVisible();
  await expect
    .element(page.getByText('标准销售', { exact: true }).first())
    .toBeVisible();
  const drawer = await assertRecord('执行收费核对');
  await expect.element(drawer.getByText('36.00 CNY').first()).toBeVisible();
  await drawer.getByRole('button', { name: '登记收款', exact: true }).click();
  const dialog = await assertRecord('登记收款');
  await expect.element(dialog.getByText('隔离客户甲')).toBeVisible();
  await expect
    .element(dialog.getByText('20.00 CNY', { exact: true }))
    .toBeVisible();
  expect(post).not.toHaveBeenCalled();
});
