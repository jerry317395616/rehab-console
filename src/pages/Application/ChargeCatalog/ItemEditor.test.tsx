import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ItemEditor from './ItemEditor';

const api = vi.hoisted(() => ({ post: vi.fn(), searchItemOptions: vi.fn() }));
vi.mock('./service', async (original) => ({
  ...(await original<typeof import('./service')>()),
  searchPriceOptions: async () => [{ label: '标准价', value: '标准价' }],
  ...api,
}));
vi.mock('@umijs/max', () => ({ request: vi.fn(), Link: () => null }));

it('creates without a client-supplied Item code and shows the assigned code', async () => {
  const fields = [
    'item_name',
    'item_group',
    'stock_uom',
    'rehab_his_code',
    'rehab_insurance_code',
  ];
  const capability = {
    can_read: true,
    can_write: true,
    can_create: true,
    can_delete: false,
    read_fields: ['item_code', ...fields],
    write_fields: fields,
  };
  api.post.mockResolvedValue({ name: 'SF-000042' });
  api.searchItemOptions.mockImplementation(async (field: string) => {
    const value = field === 'item_group' ? '治疗服务' : '次';
    return [{ value, label: value }];
  });
  await render(
    <App>
      <ItemEditor
        editor={{ kind: 'create' }}
        options={{
          item: capability,
          price: capability,
          can_read_groups: true,
          can_read_therapies: false,
          can_read_schemes: false,
          can_read_order_items: false,
        }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </App>,
  );
  const drawer = page.getByRole('dialog');
  await expect
    .element(drawer.getByPlaceholder('保存后自动生成'))
    .toBeDisabled();
  await drawer.getByRole('textbox', { name: '收费项目名称' }).fill('功能训练');
  await drawer.getByRole('combobox', { name: '项目分组' }).click();
  await page.getByText('治疗服务', { exact: true }).last().click();
  await drawer.getByRole('combobox', { name: '基本计价单位' }).click();
  await page.getByText('次', { exact: true }).last().click();
  await drawer.getByRole('textbox', { name: 'HIS 项目编码' }).fill('0007');
  await drawer.getByRole('button', { name: '创建收费项目' }).click();
  await expect
    .element(page.getByText('已创建收费项目：功能训练（SF-000042）'))
    .toBeVisible();
  expect(api.post.mock.calls).toEqual([
    [
      'charge_catalog_api',
      'create_item',
      {
        values: {
          item_name: '功能训练',
          item_group: '治疗服务',
          stock_uom: '次',
          rehab_his_code: '0007',
          rehab_insurance_code: undefined,
        },
      },
    ],
  ]);
});
it('四步向导预检通过后才提交，保留零元和前导零编码', async () => {
  api.post
    .mockReset()
    .mockResolvedValueOnce({
      token: 'receipt',
      count: 1,
      rows: [
        {
          index: 1,
          label: '训练',
          unit: '次',
          rate: '0',
          currency: 'CNY',
          start: '2026-12-17',
        },
      ],
    })
    .mockResolvedValueOnce({ names: ['SF-000023'] });
  api.searchItemOptions.mockImplementation(async (field: string) => {
    const value = field === 'item_group' ? '治疗服务' : '次';
    return [{ value, label: value }];
  });
  const fields = [
    'item_name',
    'item_group',
    'stock_uom',
    'disabled',
    'rehab_national_code',
  ];
  const capability = {
    can_read: true,
    can_create: true,
    can_write: true,
    can_delete: false,
    read_fields: fields,
    write_fields: fields,
  };
  const saved = vi.fn();
  await render(
    <App>
      <ItemEditor
        editor={{ kind: 'create', group: '治疗服务' }}
        options={{
          workspace: true,
          site_date: '2026-12-17',
          item: capability,
          price: capability,
          can_read_groups: true,
          can_read_therapies: true,
          can_read_order_items: true,
          can_read_schemes: false,
        }}
        onSaved={saved}
        onClose={() => {}}
        scope={{ priceList: '标准价' }}
      />
    </App>,
  );
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: '收费项目名称' }).fill('训练');
  await dlg.getByRole('combobox', { name: '基本计价单位' }).click();
  await page.getByText('次', { exact: true }).last().click();
  await dlg.getByText('下一步', { exact: true }).click();
  await dlg.getByText('现在定价').click();
  await dlg.getByRole('spinbutton').fill('0');
  await dlg.getByText('下一步', { exact: true }).click();
  await dlg
    .getByRole('textbox', { name: '国家医疗服务价格项目编码' })
    .fill('0012');
  await dlg.getByText('核对资料', { exact: true }).click();
  await expect
    .element(dlg.getByText('将同时保存收费项目与首条价格'))
    .toBeVisible();
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post.mock.calls[0][2].rows[0]).toMatchObject({
    item_name: '训练',
    price_list: '标准价',
    valid_from: '2026-12-17',
    rehab_national_code: '0012',
    price_list_rate: 0,
  });
  await dlg.getByText('创建收费项目', { exact: true }).click();
  await vi.waitFor(() =>
    expect(saved).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'SF-000023' }),
    ),
  );
  expect(api.post.mock.calls[1][2]).toEqual({
    ...api.post.mock.calls[0][2],
    token: 'receipt',
  });
});
