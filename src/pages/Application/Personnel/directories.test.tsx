import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import EmployeeList from '../EmployeeList';
import MedicalDepartments from '../MedicalDepartments';
import MedicalStaff from '../MedicalStaff';
import UserList from '../UserList';
import Personnel from './index';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  options: vi.fn(async () => []),
  get: vi.fn(),
  creation: vi.fn(async () => ({
    can_create: true,
    can_assign_roles: false,
    roles: [],
  })),
}));
vi.mock('@umijs/max', () => ({ Link: () => null, request: vi.fn() }));
vi.mock('../ChargeCatalog/feedback', () => ({ errorMessage: String }));
vi.mock('../ChargeCatalog/service', async (original) => ({
  ...(await original<typeof import('../ChargeCatalog/service')>()),
  get: api.get,
  post: vi.fn(),
}));
vi.mock('../EmployeeList/service', async (original) => ({
  ...(await original<typeof import('../EmployeeList/service')>()),
  get: api.list,
  choices: api.options,
}));
vi.mock('../MedicalStaff/service', async (original) => ({
  ...(await original<typeof import('../MedicalStaff/service')>()),
  list: api.list,
  options: api.options,
}));
vi.mock('../UserList/service', async (original) => ({
  ...(await original<typeof import('../UserList/service')>()),
  getUsers: api.list,
  getRoleAccess: async () => ({ can_view: true, can_edit: true }),
  getCreationOptions: api.creation,
}));
vi.mock('./service', async (original) => ({
  ...(await original<typeof import('./service')>()),
  listPeople: api.list,
  getMappedDepartments: api.options,
  getPersonnelCreationOptions: api.creation,
}));

const email = `unit.${'clinical'.repeat(7)}@example.invalid`;
const name = `专业人员${'重名'.repeat(6)}`;
const row = {
  name: 'sample-34',
  key: 'sample-34',
  display_name: name,
  full_name: name,
  employee_name: name,
  practitioner_name: name,
  employee_number: 'A012345678901234',
  company: `测试机构${'BRANCH'.repeat(9)}`,
  department: '测试部门',
  designation: '治疗师',
  rehab_staff_company: '测试机构',
  rehab_staff_kind: 'Therapist',
  status: 'Active',
  can_edit: true,
  user: email,
  username: `account${'alpha'.repeat(9)}`,
  email,
  enabled: 1,
  user_type: 'System User',
  modified: '2026-09-02 12:30:00',
};
const fields = [
  'name',
  'first_name',
  'employee_number',
  'company',
  'department',
  'designation',
  'status',
  'rehab_staff_company',
  'rehab_staff_kind',
  'date_of_joining',
  'rehab_disabled',
  'patient_care_type',
];
const access = {
  can_create: true,
  can_edit: true,
  can_status: true,
  can_search_code: true,
  read_fields: fields,
  write_fields: fields,
  rights: {
    can_read_user: true,
    can_read_employee: true,
    can_read_practitioner: true,
    can_edit_user_roles: true,
    can_create_employee: true,
    can_create_user: true,
    can_create_practitioner: true,
    employee_write_fields: fields,
    practitioner_write_fields: fields,
  },
};
const medical = `医疗科室${'PT'.repeat(30)}`;
const directories = [
  [
    '人员名册',
    <Personnel key="people" initialView="all" renderDirectory={() => null} />,
    '新增人员',
    '查看档案',
  ],
  ['登录账号', <UserList key="users" />, '添加用户', '角色与权限'],
  ['员工档案', <EmployeeList key="employees" />, '新增员工', '变更状态'],
  [
    '医务人员',
    <MedicalStaff key="staff" links={{}} />,
    '新增医务人员',
    /停\s*用/,
  ],
  ['医疗科室', <MedicalDepartments key="medical" />, '新增医疗科室', /编\s*辑/],
] as const;

it.each(directories)(
  '窄屏下%s长值、操作和新增表单均可用',
  async (label, component, create, action) => {
    await page.viewport(320, 740);
    api.list.mockResolvedValue({
      ...access,
      data: [row],
      success: true,
      total: 1,
    });
    api.get.mockImplementation(async (_module, method) =>
      method === 'get_entries'
        ? {
            ...access,
            data: [
              {
                name: medical,
                rehab_disabled: 0,
                can_edit: true,
                can_state: true,
              },
            ],
            success: true,
            total: 1,
          }
        : [],
    );
    await render(<App>{component}</App>);
    const target = page.getByRole('button', { name: action });
    await expect.element(target).toBeVisible();
    const bounds = target.element().getBoundingClientRect();
    expect(document.documentElement.scrollWidth, label).toBeLessThanOrEqual(
      321,
    );
    expect(bounds.right, label).toBeLessThanOrEqual(321);
    expect(bounds.left, label).toBeGreaterThanOrEqual(0);
    const container = document.querySelector<HTMLElement>('.ant-table-content');
    if (!container) throw new Error('未找到名录表格');
    expect(container.scrollWidth, label).toBeLessThanOrEqual(
      container.clientWidth + 1,
    );
    if (label === '登录账号') {
      await page.getByRole('button', { name: '账号排序' }).click();
      await page.getByText('姓名升序', { exact: true }).click();
      await expect
        .poll(() => api.list.mock.lastCall?.[1])
        .toEqual({ full_name: 'ascend' });
      expect(api.list.mock.lastCall?.[0]).not.toHaveProperty('mobileSort');
    }
    await page.getByRole('button', { name: create }).click();
    const drawer = page.getByRole('dialog');
    await expect.element(drawer).toBeVisible();
    const body = drawer
      .element()
      .querySelector<HTMLElement>('.ant-drawer-body');
    if (!body) throw new Error('未找到新增表单');
    expect(body.scrollWidth, label).toBeLessThanOrEqual(body.clientWidth + 1);
  },
);
