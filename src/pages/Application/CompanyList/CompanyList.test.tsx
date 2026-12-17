import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import CompanyList from './index';
import type { CompanySearch } from './service';

const api = vi.hoisted(() => ({
  getCompanyOptions: vi.fn(),
  getCompanies: vi.fn(),
  getCompany: vi.fn(),
  searchCompanyOptions: vi.fn(),
  createCompany: vi.fn(),
  saveCompany: vi.fn(),
  reviewOrg: vi.fn(),
  saveOrg: vi.fn(),
  orgPeople: vi.fn(),
  orgHistory: vi.fn(),
}));
vi.mock('./service', async (original) => ({
  ...(await original<typeof import('./service')>()),
  ...api,
}));
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
const fields = [
  'company_name',
  'abbr',
  'default_currency',
  'country',
  'is_group',
  'parent_company',
  'phone_no',
  'valuation_method',
];
const defaults = {
  country: 'China',
  default_currency: 'CNY',
  valuation_method: 'FIFO',
};
const row = {
  ...defaults,
  name: '康复医院',
  company_name: '康复医院',
  abbr: 'KF',
  is_group: 0,
  phone_no: '020-12345678',
  modified: '2026-12-01 08:00:00',
  can_edit: true,
};
beforeEach(() => {
  vi.resetAllMocks();
  api.getCompanyOptions.mockResolvedValue({
    can_read: true,
    can_create: true,
    read_fields: fields,
    create_fields: fields,
    defaults,
    valuation_methods: ['FIFO'],
  });
  api.getCompanies.mockImplementation(async (p: CompanySearch) => {
    const data =
      (p.keyword && !row.name.includes(p.keyword)) || p.is_group === '1'
        ? []
        : [row];
    return { data, total: data.length, success: true };
  });
  api.getCompany.mockResolvedValue({
    company: row,
    can_edit: true,
    write_fields: ['phone_no'],
    read_fields: fields,
    valuation_methods: ['FIFO'],
  });
  api.searchCompanyOptions.mockImplementation(async (field: string) => {
    const value = defaults[field as keyof typeof defaults];
    return value ? [{ value, label: value }] : [];
  });
  api.createCompany.mockResolvedValue({ name: '青禾医院' });
  api.saveCompany.mockResolvedValue({ name: row.name });
});
async function mount() {
  await render(
    <App>
      <CompanyList />
    </App>,
  );
}
const dialog = page.getByRole('dialog');
it('filters by institution type and keyword, then edits with the original ID and version', async () => {
  await page.viewport(1280, 800);
  await mount();
  await page.getByRole('textbox', { name: '搜索机构' }).fill('康复');
  await expect
    .poll(() => api.getCompanies.mock.lastCall?.[0].keyword)
    .toBe('康复');
  await page.getByText('集团机构', { exact: true }).click();
  await expect.element(page.getByText('未找到符合条件的机构')).toBeVisible();
  await page.getByRole('button', { name: '清除筛选' }).click();
  await page.getByRole('button', { name: /编\s*辑/ }).click();
  await expect
    .element(dialog.getByRole('textbox', { name: '机构名称' }))
    .toBeDisabled();
  await dialog.getByRole('textbox', { name: '联系电话' }).fill('010-12345678');
  await dialog.getByRole('button', { name: /保\s*存/ }).click();
  await expect
    .poll(() => api.saveCompany.mock.calls)
    .toEqual([['康复医院', row.modified, { phone_no: '010-12345678' }]]);
});
it('creates from scoped fields and native defaults', async () => {
  await mount();
  await page.getByRole('button', { name: '新增机构' }).click();
  await dialog.getByRole('button', { name: '创建机构' }).click();
  await expect
    .element(dialog.getByText('请输入机构名称', { exact: true }))
    .toBeVisible();
  expect(api.createCompany).not.toHaveBeenCalled();
  await dialog.getByRole('textbox', { name: '机构名称' }).fill(' 青禾医院 ');
  await dialog.getByRole('textbox', { name: '机构简称' }).fill('QH');
  await dialog.getByText('集团机构', { exact: true }).click();
  await dialog.getByRole('button', { name: '创建机构' }).click();
  await expect
    .poll(() => api.createCompany.mock.calls[0]?.[0])
    .toMatchObject({
      ...defaults,
      company_name: '青禾医院',
      abbr: 'QH',
      is_group: 1,
    });
});
it('shows permitted details and keeps the directory inside a phone viewport', async () => {
  await page.viewport(390, 844);
  api.getCompanyOptions.mockResolvedValue({
    can_read: true,
    can_create: false,
    read_fields: ['company_name'],
    defaults: {},
  });
  api.getCompanies.mockResolvedValue({
    data: [{ name: row.name, modified: row.modified, can_edit: false }],
    total: 1,
    success: true,
  });
  api.getCompany.mockResolvedValue({
    company: { name: row.name, company_name: row.name },
    read_fields: ['company_name'],
    write_fields: [],
    can_edit: false,
    valuation_methods: [],
  });
  await mount();
  await page.getByRole('button', { name: '康复医院' }).click();
  await expect
    .element(page.getByRole('dialog', { name: /机构详情/ }))
    .toBeVisible();
  await expect
    .element(dialog.getByText('机构名称', { exact: true }))
    .toBeVisible();
  await expect.element(dialog.getByText('联系方式')).not.toBeInTheDocument();
  await expect
    .element(page.getByRole('button', { name: '新增机构' }))
    .not.toBeInTheDocument();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
});

it('在 320 像素下可核对长机构名称并打开编辑', async () => {
  await page.viewport(320, 740);
  const companyName = `康复中心${'Branch'.repeat(14)}`;
  const entry = { ...row, name: companyName, company_name: companyName };
  api.getCompanies.mockResolvedValue({
    data: [entry],
    total: 1,
    success: true,
  });
  api.getCompany.mockResolvedValue({
    company: entry,
    can_edit: true,
    write_fields: ['phone_no'],
    read_fields: fields,
    valuation_methods: ['FIFO'],
  });
  await mount();
  const edit = page.getByRole('button', { name: /编\s*辑/ });
  await expect.element(edit).toBeVisible();
  expect(edit.element().getBoundingClientRect().right).toBeLessThanOrEqual(320);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(321);
  await edit.click();
  await expect
    .element(dialog.getByRole('textbox', { name: '机构名称' }))
    .toHaveValue(companyName);
  const body = dialog.element().querySelector<HTMLElement>('.ant-drawer-body');
  if (!body) throw new Error('未找到抽屉内容');
  expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
});
const summary = {
  code: 'JG-00001',
  category: '康复医院',
  departments: 1,
  staff: 2,
  medical: ['运动科'],
  checks: [{ tab: 'basic', label: '未填写机构负责人' }],
  enabled: 1,
};
function upgrade() {
  const auth = {
    read_fields: fields,
    write_fields: ['phone_no'],
    create_fields: fields,
    org_enabled: true,
    manage: true,
    can_edit: true,
    can_create: true,
    valuation_methods: ['FIFO'],
    defaults,
  };
  api.getCompanyOptions.mockResolvedValue(auth);
  api.getCompanies.mockResolvedValue({
    data: [{ ...row, summary }],
    organizations: [{ name: row.name }],
    totals: { count: 1, departments: 1, staff: 2, medical: 1, issues: 1 },
    total: 1,
    success: true,
  });
  api.getCompany.mockResolvedValue({
    ...auth,
    company: row,
    version: 'v1',
    org: {
      ...summary,
      caps: { can_clinical: true },
      nodes: [],
      profile: { category: '康复医院' },
      settings: { enabled: 1, expiry_days: 30, booking_step: 15 },
    },
  });
  api.reviewOrg.mockResolvedValue({
    token: 't1',
    high: false,
    blocked: [],
    impact: {},
    changes: [
      { key: 'director', label: '机构负责人', before: '', after: '示例人员' },
    ],
  });
  api.saveOrg.mockResolvedValue({ code: summary.code, name: row.name });
}
it('检查项定位到机构资料，修改时保留未展示的设置并确认原始版本', async () => {
  await page.viewport(1366, 768);
  upgrade();
  await mount();
  await page.getByRole('button', { name: row.name, exact: true }).click();
  await dialog.getByText('未填写机构负责人').click();
  await dialog.getByText('编辑资料').click();
  await dialog.getByRole('textbox', { name: '机构负责人' }).fill('示例人员');
  await dialog
    .getByRole('textbox', { name: '办理依据' })
    .fill('医院负责人变更');
  await dialog.getByText('核对并预览').click();
  await expect.element(dialog.getByText('确认保存')).toBeVisible();
  expect(api.saveOrg).not.toHaveBeenCalled();
  expect(api.reviewOrg.mock.calls[0][0]).toMatchObject({
    company: row.name,
    version: 'v1',
    profile: { director: '示例人员' },
    values: {},
    settings: {},
  });
  await dialog.getByText('确认保存').click();
  await vi.waitFor(() =>
    expect(api.saveOrg).toHaveBeenCalledWith(
      api.reviewOrg.mock.calls[0][0],
      't1',
    ),
  );
});
it('新增机构依次验证信息、业务设置和最终核对', async () => {
  await page.viewport(1440, 900);
  upgrade();
  await mount();
  await page.getByRole('button', { name: '新增机构' }).click();
  await dialog.getByText('下一步', { exact: true }).click();
  await expect
    .element(dialog.getByText('请输入机构名称', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('textbox', { name: '机构名称' }).fill('青禾中心');
  await dialog.getByRole('textbox', { name: '机构简称' }).fill('QH');
  await dialog.getByText('下一步', { exact: true }).click();
  await dialog.getByRole('combobox', { name: '医疗机构类别' }).click();
  await page.getByText('康复中心', { exact: true }).click();
  await dialog.getByText('下一步', { exact: true }).click();
  await dialog.getByText('核对并预览').click();
  await expect.element(dialog.getByText('确认创建')).toBeVisible();
  expect(api.reviewOrg.mock.calls[0][0]).toMatchObject({
    values: { company_name: '青禾中心', abbr: 'QH', default_currency: 'CNY' },
    profile: { category: '康复中心' },
    settings: { booking_step: 15 },
  });
  expect(api.saveOrg).not.toHaveBeenCalled();
  await dialog.getByText('确认创建').click();
  await vi.waitFor(() => expect(api.saveOrg).toHaveBeenCalledOnce());
});
it('暂停前存在业务阻断时禁止确认且可返回修改', async () => {
  await page.viewport(390, 844);
  upgrade();
  api.reviewOrg.mockResolvedValue({
    blocked: ['有效排班计划'],
    changes: [],
    impact: {},
    token: '',
  });
  await mount();
  await page.getByRole('button', { name: /编\s*辑/ }).click();
  await dialog.getByRole('tab', { name: '业务设置' }).click();
  await dialog.getByText('暂停', { exact: true }).click();
  await dialog.getByRole('textbox', { name: '办理依据' }).fill('暂停业务检查');
  await dialog.getByText('核对并预览').click();
  await expect.element(dialog.getByText('有效排班计划')).toBeVisible();
  await expect
    .element(dialog.getByRole('button', { name: '确认保存' }))
    .toBeDisabled();
  await dialog.getByText('上一步', { exact: true }).click();
  expect(api.saveOrg).not.toHaveBeenCalled();
});
it('机构人员可切换到独立授权的医务人员视图', async () => {
  await page.viewport(1440, 900);
  upgrade();
  api.orgPeople.mockImplementation(async (_name, _page, _keyword, view) => ({
    data: [
      {
        name: 'PX-01',
        employee_name: view === 'clinical' ? '示例医师' : '人事员工',
        medical_department: '运动科',
      },
    ],
    total: 1,
  }));
  await mount();
  await page.getByRole('button', { name: '查看机构人员' }).click();
  await expect
    .element(dialog.getByText('人事员工', { exact: true }))
    .toBeVisible();
  await dialog.getByText('医务人员', { exact: true }).click();
  await expect.element(dialog.getByText('示例医师')).toBeVisible();
  expect(api.orgPeople.mock.calls.at(-1)).toEqual([
    row.name,
    1,
    '',
    'clinical',
  ]);
});
