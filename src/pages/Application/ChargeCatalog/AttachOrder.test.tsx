import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import AttachOrder from './AttachOrder';

const api = vi.hoisted(() => ({
  getOrderItems: vi.fn(),
  getOrderItem: vi.fn(),
  post: vi.fn(),
}));
vi.mock('./service', () => api);
vi.mock('./feedback', () => ({ errorMessage: String }));
it('保留既有明细，核对后按原版本补充一项', async () => {
  const item = {
    name: 'YZ-01',
    modified: 'v1',
    item_name: '运动康复',
    disabled: 0,
  };
  const fields = [
    'item_code',
    'default_qty',
    'quantity_mode',
    'requirement',
    'enabled',
  ];
  const line = {
    name: 'old',
    item_code: 'SF-1',
    default_qty: 2,
    quantity_mode: 'Actual',
    requirement: 'Optional',
    enabled: 1,
  };
  api.getOrderItems.mockResolvedValue({ data: [item] });
  api.getOrderItem.mockResolvedValue({
    item,
    can_edit: true,
    use_direct_charges: true,
    charge_items: [line],
    read_fields: ['charge_items'],
    write_fields: ['charge_items'],
    charge_read_fields: fields,
    charge_write_fields: fields,
  });
  const done = vi.fn();
  await render(
    <App>
      <AttachOrder code="SF-2" label="上肢训练" unit="次" onSaved={done} />
    </App>,
  );
  await page.getByText('关联医嘱项目', { exact: true }).click();
  await page.getByRole('dialog').getByRole('combobox').first().click();
  await page.getByText('运动康复 · YZ-01', { exact: true }).last().click();
  await page.getByText('核对关联', { exact: true }).click();
  await expect
    .element(page.getByText('1 项 → 2 项', { exact: true }))
    .toBeVisible();
  expect(api.post).not.toHaveBeenCalled();
  await page.getByText('确认关联', { exact: true }).click();
  await vi.waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  expect(api.post).toHaveBeenCalledWith(
    'charge_order_item',
    'save_order_item',
    {
      name: item.name,
      modified: 'v1',
      values: {
        charge_items: [
          line,
          {
            item_code: 'SF-2',
            default_qty: 1,
            quantity_mode: 'Fixed',
            requirement: 'Required',
            enabled: 1,
          },
        ],
      },
    },
  );
});
