import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import OrderManagement from './OrderCatalog';
import type { OrderEditorState } from './OrderDirectory';
import OrderItemChargesBatch from './OrderItemChargesBatch';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  getOrderItem: vi.fn(),
  post: vi.fn(),
  push: vi.fn(),
  history: vi.fn(),
}));
vi.mock('@umijs/max', () => ({
  request: vi.fn(),
  history: { push: api.push },
}));
vi.mock('./service', async (original) => ({
  ...(await original<typeof import('./service')>()),
  ...api,
}));
vi.mock('./OrderDirectory', () => ({
  default: ({ onOpen }: { onOpen: (arg: OrderEditorState) => void }) => (
    <>
      <button
        type="button"
        onClick={() =>
          onOpen({ kind: 'create', order_type: 'T-1', order_category: 'C-1' })
        }
      >
        分类下新增
      </button>
      <button
        type="button"
        onClick={() => onOpen({ kind: 'edit', name: 'YZ-000011' })}
      >
        编辑样例
      </button>
      <button
        type="button"
        onClick={() => onOpen({ kind: 'schemes', name: 'YZ-000011' })}
      >
        收费关联入口
      </button>
      <button
        type="button"
        onClick={() => onOpen({ kind: 'therapies', name: 'YZ-000011' })}
      >
        治疗关联入口
      </button>
      <button
        type="button"
        onClick={() => onOpen({ kind: 'history', name: 'YZ-000011' })}
      >
        记录入口
      </button>
    </>
  ),
}));
const fields = [
  'item_name',
  'code',
  'order_type',
  'order_category',
  'order_term',
  'default_sessions',
  'disabled',
  'description',
  'charge_items',
];
const lines = [
  'item_code',
  'default_qty',
  'enabled',
  'uom',
  'quantity_mode',
  'requirement',
];
const rights = {
  can_create: true,
  can_select_items: true,
  can_read_prices: false,
  read_fields: fields,
  write_fields: fields.filter((f) => f !== 'code'),
  charge_read_fields: lines,
  charge_write_fields: lines,
};
const detail = {
  ...rights,
  can_edit: true,
  can_read_treatments: true,
  use_direct_charges: true,
  item: {
    name: 'YZ-000011',
    code: 'YZ-000011',
    item_name: '康复训练样例',
    order_type: 'T-1',
    order_category: 'C-1',
    disabled: 0,
    default_sessions: 2,
    modified: '2026-12-13 10:00:00',
  },
  charge_items: [
    {
      item_code: 'SF-1',
      item_name: '基础服务',
      name: 'old',
      default_qty: 1,
      enabled: 0,
      quantity_mode: 'Fixed',
      requirement: 'Required',
    },
  ],
};
const options = [
  { value: 'SF-1', label: '基础服务', uom: '次' },
  { value: 'SF-2', label: '运动训练', uom: '组' },
  { value: 'SF-2', label: '运动训练', uom: '组' },
  { value: 'SF-3', label: '作业训练', uom: '次' },
];
beforeEach(() => {
  vi.resetAllMocks();
  api.get.mockImplementation(async (module, method, params) => {
    if (method === 'get_options')
      return module === 'charge_order_item'
        ? rights
        : { type: { can_read: true }, category: { can_read: true } };
    if (method === 'link_options')
      return params.kind === 'type'
        ? [{ value: 'T-1', label: '康复医嘱' }]
        : [{ value: 'C-1', label: '运动康复' }];
    if (method === 'search_items')
      return options.filter((item) => item.label.includes(params.keyword));
    if (method === 'get_history') return api.history();
    if (method === 'get_order_treatments')
      return {
        success: true,
        total: 1,
        can_read_state: true,
        read_fields: [
          'rehab_display_label',
          'rehab_treatment_code',
          'default_duration',
          'rehab_allow_outpatient',
        ],
        data: [
          {
            name: 'PT-1',
            rehab_treatment_code: 'PT-1',
            rehab_display_label: '平衡训练项目样例',
            default_duration: 30,
            rehab_allow_outpatient: 1,
            enabled: 1,
          },
        ],
      };
    throw new Error(method);
  });
  api.getOrderItem.mockResolvedValue(detail);
  api.post.mockResolvedValue({ name: 'YZ-000012' });
});
async function open(
  name: string,
  width = 1280,
  route: string | undefined = '/therapy',
) {
  await page.viewport(width, 810);
  await render(
    <App>
      <OrderManagement therapyRoute={route} />
    </App>,
  );
  await page.getByRole('button', { name }).click();
}
function checkWidth(selector: string) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw Error('没有找到对应弹层');
  expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
}
it('按分类带入类型和分类，新增时启用，不上传自动编码或展示字段', async () => {
  await open('分类下新增', 360);
  await expect.element(page.getByLabelText('医嘱项目编码')).toBeDisabled();
  await expect
    .element(page.getByRole('combobox', { name: '医嘱分类' }))
    .toBeEnabled();
  await expect
    .element(page.getByRole('switch', { name: '启用医嘱项目' }))
    .toBeChecked();
  await page
    .getByRole('textbox', { name: '医嘱项目名称' })
    .fill('平衡训练样例');
  checkWidth('.ant-drawer-body');
  await page.getByRole('button', { name: '保存医嘱项目' }).click();
  await expect
    .poll(() => api.post.mock.lastCall?.[2]?.values)
    .toMatchObject({
      item_name: '平衡训练样例',
      disabled: 0,
      order_type: 'T-1',
      order_category: 'C-1',
      default_sessions: 1,
    });
  const payload = api.post.mock.lastCall?.[2]?.values;
  expect(payload).not.toHaveProperty('code');
  expect(payload).not.toHaveProperty('enabled');
});
it('停用必须输入完整医嘱项目编码确认，原有收费配置保持不变', async () => {
  await open('编辑样例');
  await expect
    .element(page.getByRole('switch', { name: '启用医嘱项目' }))
    .toBeChecked();
  await expect
    .poll(() =>
      Math.round(
        page.getByRole('dialog').element().getBoundingClientRect().right,
      ),
    )
    .toEqual(1280);
  await expect
    .element(page.getByRole('combobox', { name: '医嘱分类' }))
    .toBeEnabled();
  await page.getByRole('switch', { name: '启用医嘱项目' }).click();
  await page.getByRole('button', { name: '保存医嘱项目' }).click();
  const submit = page.getByRole('button', { name: '确认变更' });
  await expect.element(submit).toBeDisabled();
  await page.getByLabelText('确认医嘱项目编码').fill('YZ-000011');
  await submit.click();
  await expect
    .poll(() => api.post.mock.lastCall?.[2]?.values?.disabled)
    .toBe(1);
  expect(api.post.mock.lastCall?.[2]?.values).not.toHaveProperty(
    'charge_items',
  );
});
it('批量选择跨搜索保留勾选，停用关联和同编码返回值都不能重复新增', async () => {
  await open('收费关联入口', 360);
  await page.getByRole('button', { name: '批量添加' }).click();
  await expect
    .element(page.getByRole('checkbox', { name: /基础服务/ }))
    .toBeDisabled();
  checkWidth('.ant-modal-body');
  await page.getByRole('checkbox', { name: /运动训练/ }).click();
  await page.getByLabelText('批量搜索收费项目').fill('作业');
  await page.getByRole('checkbox', { name: /作业训练/ }).click();
  await page.getByRole('button', { name: '加入明细（2）' }).click();
  await expect
    .element(page.getByRole('region', { name: '运动训练' }))
    .toBeVisible();
  await page.getByRole('tab', { name: '基本资料' }).click();
  await expect
    .element(page.getByRole('textbox', { name: '医嘱项目名称' }))
    .toHaveValue('康复训练样例');
  await page.getByRole('tab', { name: '关联收费项目' }).click();
  await expect
    .element(page.getByRole('region', { name: '作业训练' }))
    .toBeVisible();
  expect(api.post).not.toHaveBeenCalled();
  await page.getByRole('button', { name: '保存医嘱项目' }).click();
  await expect
    .poll(() => api.post.mock.lastCall?.[2]?.values?.charge_items)
    .toMatchObject([
      { item_code: 'SF-1', name: 'old', enabled: 0 },
      { item_code: 'SF-2', enabled: 1, default_qty: 1 },
      { item_code: 'SF-3', enabled: 1, default_qty: 1 },
    ]);
});
it('批量勾选只占用剩余数量，取消不回写外层', async () => {
  await page.viewport(320, 740);
  const onCancel = vi.fn(),
    onAdd = vi.fn();
  await render(
    <App>
      <OrderItemChargesBatch
        existing={new Set(['SF-1'])}
        remaining={1}
        showUnit={false}
        onCancel={onCancel}
        onAdd={onAdd}
      />
    </App>,
  );
  await expect
    .element(page.getByRole('checkbox', { name: /基础服务/ }))
    .toBeDisabled();
  await page.getByRole('checkbox', { name: '全选当前结果' }).click();
  await expect
    .element(page.getByRole('checkbox', { name: /作业训练/ }))
    .toBeDisabled();
  await expect
    .element(page.getByRole('button', { name: '加入明细（1）' }))
    .toBeEnabled();
  await page.getByRole('button', { name: /取\s*消/ }).click();
  expect(onCancel).toHaveBeenCalled();
  expect(onAdd).not.toHaveBeenCalled();
});
it('操作记录出错可在本页重试，长用户名不会产生横向溢出', async () => {
  api.history.mockRejectedValueOnce(new Error('请求失败')).mockResolvedValue({
    success: true,
    total: 2,
    data: [
      {
        name: 'v2',
        actor: `${'long'.repeat(24)}@example.invalid`,
        creation: '2026-12-13 10:40:00',
        fields: ['item_name', 'charge_items'],
        action: '修改',
      },
      {
        name: 'v1',
        actor: '示例用户',
        creation: '2026-12-12 09:00:00',
        fields: [],
        action: '创建',
      },
    ],
  });
  await open('记录入口', 320);
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect.element(page.getByText('名称、关联收费项目')).toBeVisible();
  await expect.element(page.getByText('创建医嘱项目')).toBeVisible();
  checkWidth('.ant-drawer-body .ant-tabs-nav-wrap');
  checkWidth('.ant-drawer-body');
  expect(api.getOrderItem).toHaveBeenCalledTimes(1);
});
it('已有项目按权限显示关联治疗项目并带医嘱编号跳转', async () => {
  await open('治疗关联入口', 320);
  await expect.element(page.getByText('平衡训练项目样例')).toBeVisible();
  expect(api.get).toHaveBeenCalledWith(
    'therapy_properties',
    'get_order_treatments',
    expect.objectContaining({ order_item: 'YZ-000011' }),
  );
  checkWidth('.ant-drawer-body');
  await page.getByRole('button', { name: '前往治疗项目管理' }).click();
  expect(api.push).toHaveBeenCalledWith('/therapy', { orderItem: 'YZ-000011' });
});
it('关联治疗跳转前确认放弃，选择继续编辑会保留未保存的表单', async () => {
  await open('编辑样例');
  const name = page.getByRole('textbox', { name: '医嘱项目名称' });
  await name.fill('改名样例');
  await page.getByRole('tab', { name: '关联治疗项目' }).click();
  await page.getByRole('button', { name: '前往治疗项目管理' }).click();
  await page.getByRole('button', { name: '继续编辑' }).click();
  expect(api.push).not.toHaveBeenCalled();
  await page.getByRole('tab', { name: '基本资料' }).click();
  await expect.element(name).toHaveValue('改名样例');
  expect(api.post).not.toHaveBeenCalled();
});
it('无治疗项目与收费编辑权限时，外部入口不会显示受限信息和批量操作', async () => {
  api.getOrderItem.mockResolvedValue({
    ...detail,
    can_read_treatments: false,
    can_edit: false,
  });
  await open('治疗关联入口');
  await expect
    .element(page.getByRole('textbox', { name: '医嘱项目名称' }))
    .toBeDisabled();
  expect(
    page.getByRole('tab', { name: '关联治疗项目' }).elements(),
  ).toHaveLength(0);
  expect(api.get).not.toHaveBeenCalledWith(
    'therapy_properties',
    'get_order_treatments',
    expect.anything(),
  );
  await page.getByRole('tab', { name: '关联收费项目' }).click();
  expect(
    page.getByRole('button', { name: '批量添加' }).elements(),
  ).toHaveLength(0);
  expect(api.post).not.toHaveBeenCalled();
});
it('收费搜索失败可以重试，不修改之前勾选的明细', async () => {
  await page.viewport(390, 740);
  const onAdd = vi.fn();
  await render(
    <App>
      <OrderItemChargesBatch
        existing={new Set()}
        remaining={10}
        showUnit
        onCancel={vi.fn()}
        onAdd={onAdd}
      />
    </App>,
  );
  await page.getByRole('checkbox', { name: /运动训练/ }).click();
  api.get.mockRejectedValueOnce(new Error('查询失败'));
  await page.getByLabelText('批量搜索收费项目').fill('作业');
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await page.getByRole('checkbox', { name: /作业训练/ }).click();
  await page.getByRole('button', { name: '加入明细（2）' }).click();
  expect(onAdd).toHaveBeenCalledWith([options[1], options[3]]);
});
