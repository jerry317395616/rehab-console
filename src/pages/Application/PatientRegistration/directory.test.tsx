import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import PatientRegistration from './index';
import * as S from './service';

vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('./service', () => ({
  options: vi.fn(),
  patients: vi.fn(),
  detail: vi.fn(),
}));

async function showDirectory(width: number, readFields: string[]) {
  await page.viewport(width, 768);
  const first: S.Patient = {
    name: 'P-00194',
    patient_name: '林安',
    sex: 'Male',
    age: 0,
    mobile: '***0126',
    identity_state: '已登记，待核实',
    status: 'Active',
    can_edit: true,
    can_reveal: false,
    modified: '2026-12-10',
  };
  const second: S.Patient = {
    ...first,
    name: 'P-00193',
    age: 62,
    mobile: '',
    identity_state: '未提供证件',
    status: 'Disabled',
    can_edit: false,
  };
  vi.mocked(S.options).mockResolvedValue({
    read_fields: readFields,
    write_fields: [],
    can_create: false,
    can_read_visits: false,
    genders: [{ value: 'Male', label: '男' }],
    countries: [],
    identity_types: [],
    sources: [],
    site_today: '2026-12-10',
  });
  vi.mocked(S.patients).mockResolvedValue({
    success: true,
    total: 2,
    data: [first, second],
  });
  vi.mocked(S.detail).mockResolvedValue({
    row: second,
    visits: [],
    history: [],
    notice: '',
  });
  await render(
    <App>
      <PatientRegistration />
    </App>,
  );
  return page.getByRole('row').filter({ hasText: second.name });
}

it('distinguishes same-name patients, shows registration and archive state separately and opens the chosen record', async () => {
  const second = await showDirectory(1366, ['sex', 'dob', 'mobile', 'uid']);
  await expect.element(second.getByText('停用／待办理')).toBeVisible();
  expect(
    Array.from(document.querySelectorAll('thead th'), (th) => th.textContent),
  ).toEqual([
    '患者姓名',
    '患者编号',
    '性别／年龄',
    '手机号',
    '证件登记情况',
    '档案状态',
    '操作',
  ]);
  const first = page.getByRole('row').filter({ hasText: 'P-00194' });
  await expect.element(first.getByText('男／0岁')).toBeVisible();
  await expect.element(first.getByText('***0126')).toBeVisible();
  await expect.element(first.getByText('已登记，待核实')).toBeVisible();
  await expect
    .element(first.getByRole('button', { name: '修改' }))
    .toBeVisible();
  await expect.element(second.getByText('未记录')).toBeVisible();
  await expect.element(second.getByText('未提供证件')).toBeVisible();
  await expect
    .element(second.getByRole('button', { name: '修改' }))
    .not.toBeInTheDocument();
  await second.getByRole('button', { name: '查看' }).click();
  await expect
    .element(page.getByRole('dialog').getByText('患者编号 P-00193'))
    .toBeVisible();
  expect(S.detail).toHaveBeenCalledWith('P-00193');
});

it('respects field permissions at desktop and phone widths while keeping the local patient ID available', async () => {
  const second = await showDirectory(1366, ['dob']);
  await expect.element(second.getByText('62岁')).toBeVisible();
  await expect
    .element(page.getByRole('columnheader', { name: '年龄', exact: true }))
    .toBeVisible();
  for (const title of ['手机号', '证件登记情况']) {
    await expect
      .element(page.getByRole('columnheader', { name: title }))
      .not.toBeInTheDocument();
  }
  await page.viewport(390, 844);
  await expect.element(second.getByText('患者编号 P-00193')).toBeVisible();
  await expect.element(second.getByText('62岁')).toBeVisible();
  await expect.element(second.getByText('停用／待办理')).toBeVisible();
  await expect.element(page.getByText('***0126')).not.toBeInTheDocument();
  await expect.element(page.getByText('男／62岁')).not.toBeInTheDocument();
  await expect
    .element(page.getByRole('button', { name: '新增患者' }))
    .not.toBeInTheDocument();
  expect(
    second
      .getByRole('button', { name: '查看' })
      .element()
      .getBoundingClientRect().right,
  ).toBeLessThanOrEqual(window.innerWidth);
});
