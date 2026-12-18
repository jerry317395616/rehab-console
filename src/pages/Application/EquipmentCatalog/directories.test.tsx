import { App, ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import StaffProjects from '../StaffProjects';
import TherapyTeams from '../TherapyTeams';
import TreatmentResources from '../TreatmentResources';
import InspectionPlans from './InspectionPlans';
import InspectionRecords from './InspectionRecords';
import EquipmentCatalog from './index';
import TypeList from './TypeList';

const server = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn(), history: { push: vi.fn() } }));
vi.mock('../ChargeCatalog/service', async (original) => ({
  ...(await original<typeof import('../ChargeCatalog/service')>()),
  ...server,
}));

const options = {
  site_today: '2026-12-18',
  can_create: false,
  can_write: false,
  can_create_plans: false,
  can_read_holds: false,
  companies: [{ label: '模拟医院', value: '模拟医院' }],
  departments: [{ label: '运动康复科', value: '运动康复科' }],
  read_fields: [
    'company',
    'department',
    'resource_name',
    'display_label',
    'equipment_category',
    'enabled',
    'area',
  ],
  link_fields: [],
  write_fields: [],
  plan_fields: [
    'company',
    'plan_title',
    'assigned_to',
    'interval_days',
    'status',
  ],
};
const restriction = '当天巡检未完成，请在巡检计划核对上次合格时间和检查结果。';
const device = {
  name: 'DEVICE-01',
  resource_name: '下肢康复训练设备',
  display_label: 'EQ-001',
  company: '模拟医院',
  department: '运动康复科',
  equipment_category: '训练设备',
  enabled: 1,
  modified: '2026-12-03 10:00:00',
  health: { state: 'blocked', reasons: [restriction] },
  can_edit: true,
};

function data(row: object, read_fields?: string[]) {
  return { data: [row], read_fields, total: 1, success: true };
}

beforeEach(() => {
  server.get.mockReset();
  server.post.mockReset();
  server.get.mockImplementation(async (_module, method) => {
    switch (method) {
      case 'get_options':
        return options;
      case 'search_devices':
      case 'search_options':
        return [];
      case 'get_devices':
        return data(device);
      case 'get_device':
        return {
          device,
          health: device.health,
          can_change_state: false,
          can_read_inspections: true,
        };
      case 'list_rooms':
        return data({
          ...device,
          resource_name: '康复训练室',
          display_label: 'ROOM-01',
          can_edit: false,
        });
      case 'get_types':
        return data(
          {
            name: 'TYPE-01',
            equipment_type_name: '训练设备',
            disabled: 1,
            can_edit: false,
          },
          ['equipment_type_name', 'disabled'],
        );
      case 'get_plans':
        return data({
          name: 'PLAN-01',
          plan_title: '每日设备巡检计划',
          assigned_to: 'staff@example.invalid',
          company: device.company,
          interval_days: 7,
          resource: device.resource_name,
          status: 'Active',
          due_state: 'overdue',
          next_due: '2026-12-01',
          last_passed_at: '2026-11-24 09:00:00',
        });
      case 'get_inspections':
        return data(
          {
            name: 'INSP-01',
            result: 'Failed',
            resource: device.resource_name,
            inspection_plan: 'PLAN-01',
            performed_by: '测试人员',
            performed_at: '2026-12-01 10:00:00',
          },
          ['result', 'inspection_plan', 'performed_by', 'performed_at'],
        );
      case 'get_profiles':
        return data({
          name: 'PROFILE-01',
          person: '模拟治疗师',
          therapist: 'therapist@example.invalid',
          departments: ['运动康复科'],
          scope_mode: 'Restricted',
          projects: [
            { value: 'project', label: '神经发育障碍康复训练（个体）' },
          ],
          hidden_links: true,
        });
      case 'overview':
        return {
          team: {
            name: 'TEAM-01',
            team_name: '上肢运动治疗组',
            members: [],
            leader: '测试组长',
            can_edit: false,
          },
          date: options.site_today,
          stats: {},
          alerts: [],
          slots: [],
          projects: [],
          can_load: false,
        };
      case 'get_teams':
        return data({
          name: 'TEAM-01',
          team_name: '上肢运动治疗组',
          company: device.company,
          department: device.department,
          leader: '测试组长',
          enabled: 1,
          member_count: 4,
          can_edit: false,
        });
      default:
        throw Error(`Unexpected method ${method}`);
    }
  });
});
async function openDirectory(child: ReactNode, width: number) {
  await page.viewport(width, 768);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App
        style={{
          paddingTop: 128,
          marginInlineStart: width > 1000 ? 270 : 12,
          marginInlineEnd: width > 1000 ? 30 : 12,
        }}
      >
        {child}
      </App>
    </ConfigProvider>,
  );
}
function expectRowFits(element: Element, width: number) {
  const row = element.closest('tr');
  if (!row) throw Error('Expected a directory row');
  expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
  for (const cell of row.cells) {
    expect(cell.scrollWidth, cell.dataset.field).toBeLessThanOrEqual(
      cell.clientWidth + 1,
    );
  }
}
it.each([1366, 390])(
  'wraps equipment restrictions and blocks unauthorized state changes at %ipx',
  async (width) => {
    await openDirectory(<EquipmentCatalog />, width);
    const note = page.getByText(restriction, { exact: true });
    await expect.element(note).toBeVisible();
    await vi.waitFor(() => expectRowFits(note.element(), width));
    await page.getByRole('button', { name: /^停\s*用$/ }).click();
    const modal = page.getByRole('dialog');
    await expect
      .element(modal.getByText('当前账号缺少设备启停或验收来源读取权限'))
      .toBeVisible();
    await expect
      .element(modal.getByText(/下肢康复训练设备 · EQ-001 · 运动康复科/))
      .toBeVisible();
    const confirm = modal.getByRole('button', { name: '确认停用设备' });
    await expect.element(confirm).toBeDisabled();
    expect(
      confirm.element().getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(768);
    expect(server.post).not.toHaveBeenCalled();
  },
);
it('recovers room fields explicitly and never shows a restricted room label', async () => {
  server.get.mockRejectedValueOnce(new Error('offline'));
  server.get.mockResolvedValueOnce({
    options: {
      ...options,
      companies: ['模拟医院'],
      choices: {},
      areas: [],
      read_fields: ['resource_name', 'enabled'],
    },
    now: '2026-12-18 08:00:00',
    today: '2026-12-18',
    date: '2026-12-18',
    rows: [
      {
        ...device,
        profile: {},
        resource_type: 'Room',
        state: '空闲',
        reasons: [],
        events: [],
        resource_name: '康复训练室',
        display_label: 'ROOM-01',
        can_edit: false,
      },
      {
        ...device,
        name: 'device2',
        profile: {},
        resource_type: 'Equipment',
        state: '受限',
        reasons: [restriction],
        events: [],
        can_edit: false,
      },
    ],
  });
  await openDirectory(<TreatmentResources />, 390);
  await expect.element(page.getByText('无法加载治疗资源')).toBeVisible();
  expect(server.get).toHaveBeenCalledTimes(1);
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect
    .element(page.getByRole('button', { name: '康复训练室' }))
    .toBeVisible();
  expect(page.getByText('ROOM-01').query()).toBeNull();
  expect(page.getByRole('button', { name: /编\s*辑/ }).query()).toBeNull();
  await page.getByRole('tab', { name: '治疗设备' }).click();
  await expect.element(page.getByText(restriction)).toBeVisible();
  expect(server.post).not.toHaveBeenCalled();
});
it.each([
  {
    entry: <InspectionPlans />,
    text: '2026-12-01',
    status: '已逾期',
    width: 1366,
  },
  {
    entry: <InspectionRecords />,
    text: 'INSP-01',
    status: '不合格',
    width: 390,
  },
  { entry: <TypeList />, text: '训练设备', status: '停用', width: 390 },
  {
    entry: <StaffProjects />,
    text: '神经发育障碍康复训练（个体）',
    status: '部分项目无权查看',
    width: 390,
  },
])(
  'keeps $status visible with long labels and scoped actions at $width px',
  async ({ entry, text, status, width }) => {
    await openDirectory(entry, width);
    const identity = page.getByText(text, { exact: true });
    await expect.element(identity).toBeVisible();
    await vi.waitFor(() => {
      expect(identity.element().closest('tr')?.textContent).toContain(status);
      expectRowFits(identity.element(), width);
    });
    expect(
      page
        .getByRole('button', { name: /编\s*辑|新增|解除对照|执行巡检/ })
        .elements(),
    ).toHaveLength(0);
    expect(server.post).not.toHaveBeenCalled();
  },
);
it('keeps the selected therapy team and its leader visible without write actions', async () => {
  await openDirectory(<TherapyTeams />, 1366);
  const identity = page.getByRole('button', { name: '上肢运动治疗组' });
  await expect.element(identity).toBeVisible();
  expect(identity.element().textContent).toContain('测试组长');
  expect(identity.element().getBoundingClientRect().right).toBeLessThan(1366);
  await expect
    .element(page.getByRole('heading', { name: '上肢运动治疗组' }))
    .toBeVisible();
  expect(
    page
      .getByRole('button', { name: /编辑治疗组|新增治疗组|管理成员/ })
      .elements(),
  ).toHaveLength(0);
  expect(server.post).not.toHaveBeenCalled();
});
