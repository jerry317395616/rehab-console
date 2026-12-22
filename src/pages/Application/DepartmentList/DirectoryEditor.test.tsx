import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import DepartmentEditorDrawer from './DepartmentEditorDrawer';

const request = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request }));
const caps = {
  staff: true,
  can_manage_scope: true,
  can_read_map: true,
  can_map: true,
  can_default: true,
};
const fields = [
  'department_name',
  'company',
  'parent_department',
  'disabled',
  'is_group',
];
const node = {
  company: '一院',
  name: '康复部 - QA',
  department_name: '康复部',
  parent_department: null,
  is_group: 0,
  disabled: 0,
  modified: 'version',
};
const dialog = page.getByRole('dialog').first();
const payload = (method: string) =>
  request.mock.calls.find((r) => r[0].endsWith(`.${method}`))?.[1]?.data?.data;
beforeEach(async () => {
  await page.viewport(1366, 768);
  request.mockReset();
  request.mockImplementation(async (url: string) => {
    const methods: Record<string, unknown> = {
      get_options: { can_create: true, create_fields: fields },
      search_companies: [{ label: '一院', value: '一院' }],
      search_parents: [],
      detail: {
        ...caps,
        department: node,
        profile: {
          code: 'BM-00001',
          category: '临床',
          short_name: '康复',
          established: '2025-06-01',
          direct: 2,
          medical: ['康复科'],
          default_medical: '康复科',
        },
        can_edit: true,
        read_fields: fields,
        write_fields: ['parent_department', 'disabled', 'is_group'],
      },
      staff_options: [],
      medical_choices: {
        first: true,
        options: [{ value: '康复科', label: '康复科' }],
      },
      create: { name: '康复部' },
      preview: { reasons: [], token: null },
      save: { name: '康复部' },
    };
    return { message: methods[url.split('.').at(-1) || ''] };
  });
});
it('创建部门连同医疗科室一起保存，首次启用必须明确核对', async () => {
  await render(
    <App>
      <DepartmentEditorDrawer
        editor={{ kind: 'create', company: '一院' }}
        caps={caps}
        nodes={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </App>,
  );
  await dialog.getByRole('textbox', { name: '部门名称' }).fill('康复部');
  await dialog.getByRole('textbox', { name: '部门简称' }).fill('康复');
  await dialog.getByRole('combobox', { name: /同时关联科室/ }).click();
  await page.getByText('康复科', { exact: true }).last().click();
  await dialog.getByText('这是该机构的首批关联').click();
  await dialog.getByRole('button', { name: '创建部门' }).click();
  await expect.element(dialog.getByText('请确认关联影响')).toBeVisible();
  expect(payload('create')).toBeUndefined();
  await dialog
    .getByRole('checkbox', { name: '已核对本机构的科室可选范围' })
    .click();
  await dialog.getByRole('button', { name: '创建部门' }).click();
  await expect
    .poll(() => payload('create'))
    .toMatchObject({
      profile: { short_name: '康复', default_medical: '康复科' },
      medical: ['康复科'],
      first_confirmed: true,
    });
});
it('仅提交更新的管理资料，保留日期、医疗科室和只读信息', async () => {
  await render(
    <App>
      <DepartmentEditorDrawer
        editor={{ kind: 'edit', department: node.name }}
        caps={caps}
        nodes={[node]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </App>,
  );
  await dialog.getByRole('textbox', { name: '部门简称' }).fill('康复中心');
  await dialog.getByRole('button', { name: /保\s*存/ }).click();
  await expect
    .poll(() => payload('save')?.profile)
    .toEqual({ short_name: '康复中心' });
});
it('康复治疗默认开通医疗业务，首条关联须明确确认，一次提交', async () => {
  await render(
    <App>
      <DepartmentEditorDrawer
        unified
        editor={{ kind: 'create', company: '一院' }}
        caps={{ ...caps, can_create_medical: true }}
        nodes={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </App>,
  );
  await dialog.getByRole('textbox', { name: '部门名称' }).fill('儿童康复科');
  await dialog.getByRole('combobox', { name: '部门分类' }).click();
  await page.getByText('康复治疗', { exact: true }).last().click();
  await expect
    .element(dialog.getByText(/将同步创建「儿童康复科」/))
    .toBeVisible();
  await dialog.getByRole('button', { name: '创建科室' }).click();
  await expect.element(dialog.getByText('请确认关联影响')).toBeVisible();
  expect(payload('create')).toBeUndefined();
  await dialog
    .getByRole('checkbox', { name: '已核对本机构的科室可选范围' })
    .click();
  await dialog.getByRole('button', { name: '创建科室' }).click();
  await expect
    .poll(() => payload('create'))
    .toMatchObject({
      new_medical: true,
      first_confirmed: true,
      profile: { category: '康复治疗' },
      values: { department_name: '儿童康复科' },
    });
});
it('切换为行政科室不保留旧的医疗关联或默认值', async () => {
  await render(
    <App>
      <DepartmentEditorDrawer
        unified
        editor={{ kind: 'create', company: '一院' }}
        caps={{ ...caps, can_create_medical: true }}
        nodes={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </App>,
  );
  await dialog.getByRole('textbox', { name: '部门名称' }).fill('行政科');
  await dialog.getByText('关联已有科室', { exact: true }).click();
  await dialog.getByRole('combobox', { name: /同时关联科室/ }).click();
  await page.getByText('康复科', { exact: true }).last().click();
  await dialog.getByText('这是该机构的首批关联').click();
  await dialog.getByRole('combobox', { name: '部门分类' }).click();
  await page.getByText('行政', { exact: true }).last().click();
  await expect
    .element(dialog.getByRole('radio', { name: '暂不开通' }))
    .toBeChecked();
  await expect
    .element(dialog.getByRole('combobox', { name: /同时关联科室/ }))
    .not.toBeInTheDocument();
  await expect
    .element(dialog.getByText('这是该机构的首批关联'))
    .not.toBeInTheDocument();
  await dialog.getByRole('button', { name: '创建科室' }).click();
  await expect
    .poll(() => payload('create'))
    .toMatchObject({ profile: { category: '行政' } });
  const body = payload('create');
  expect(body.new_medical).toBeUndefined();
  expect(body.medical).toBeUndefined();
  expect(body.profile.default_medical).toBeUndefined();
});
