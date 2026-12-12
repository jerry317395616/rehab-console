import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ChangeModal from './ChangeModal';
import RosterSlots from './index';
import type { Options, Row } from './service';

const server = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn(), history: { push: vi.fn() } }));
vi.mock('../ChargeCatalog/service', async (original) => ({
  ...(await original<typeof import('../ChargeCatalog/service')>()),
  ...server,
}));

const options: Options = {
  starts_on: '2026-11-30',
  ends_on: '2026-12-06',
  site_today: '2026-12-03',
  site_timezone: 'Asia/Shanghai',
  can_write: true,
  can_create: false,
  companies: [{ value: '康复医院', label: '康复医院' }],
  departments: [{ value: '康复科', label: '康复科' }],
};
const row: Row = {
  name: 'SLOT-1203',
  modified: 'original',
  company: '康复医院',
  department: '康复科',
  therapist: 'staff@example.invalid',
  person: '康复治疗师林晓',
  original_person: '康复治疗师林晓',
  work_date: '2026-12-03',
  starts_at: '2026-12-03 09:00:00',
  ends_at: '2026-12-03 16:30:00',
  plan: 'PLAN-33',
  plan_title: '日间治疗常规班',
  plan_revision: 3,
  work_kind: 'Work',
  enabled: 1,
  progress: 'Pending',
  can_edit: true,
  projects: [{ value: 'T1', label: '运动功能训练' }],
  hr_impacts: [],
  available_periods: [],
  available_minutes: 450,
};

const slotParams = () =>
  server.get.mock.calls.filter(([, m]) => m === 'get_slots').at(-1)?.[2];
beforeEach(async () => {
  await page.viewport(1366, 768);
  server.get.mockReset();
  server.post.mockReset();
  server.get.mockImplementation(async (_module, method, params) => {
    if (method === 'get_options') return options;
    if (method === 'get_slots')
      return { data: [{ ...row, can_edit: false }], total: 41, success: true };
    if (method === 'get_detail')
      return {
        row,
        can_view_plan: false,
        history: [],
        related: { has_occupancy: false, records: [] },
      };
    throw Error(`Unexpected method ${method}${JSON.stringify(params)}`);
  });
});

it.each([1366, 390])(
  'keeps dates and controls visible when scrolling same-day shifts at %ipx',
  async (width) => {
    await page.viewport(width, 768);
    server.get.mockImplementation(async (_module, method) =>
      method === 'get_options'
        ? options
        : {
            data: Array.from({ length: 20 }, (_, i) => ({
              ...row,
              name: `SLOT-${i}`,
              person: `治疗师${i}`,
            })),
            total: 46,
            success: true,
          },
    );
    await render(
      <App
        style={{
          paddingTop: 128,
          marginInlineStart: width > 800 ? 270 : 12,
          marginInlineEnd: 12,
        }}
      >
        <RosterSlots />
      </App>,
    );
    const list = page.getByRole('region', { name: '人员班次列表' });
    await expect.element(list).toBeVisible();
    const body = list.element();
    const pager = document.querySelector('.ant-pagination');
    if (!pager) throw new Error('Missing fixed pager');
    const top = pager.getBoundingClientRect().top;
    expect(pager.getBoundingClientRect().bottom).toBeLessThanOrEqual(768);
    expect(body.clientHeight).toBeGreaterThan(260);
    expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
    body.scrollTop = body.scrollHeight;
    expect(body.scrollTop).toBeGreaterThan(0);
    const last = list.getByRole('article').last();
    await expect.element(last.getByText('12.03')).toBeVisible();
    expect(
      last
        .getByRole('button', { name: '变更班次' })
        .element()
        .getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(top + 1);
    expect(pager.getBoundingClientRect().top).toBe(top);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
  },
);

it('offers project changes on an ongoing shift and submits the original and added projects', async () => {
  await page.viewport(430, 900);
  const ongoing = {
    ...row,
    progress: 'Ongoing',
    can_edit: false,
    can_edit_projects: true,
  };
  const project = { value: 'T2', label: '生活技能训练' };
  server.get.mockImplementation(async (_module, method) => {
    if (method === 'get_options') return options;
    if (method === 'get_slots')
      return { data: [ongoing], total: 1, success: true };
    if (method === 'project_options') return [project];
    throw Error(`Unexpected method ${method}`);
  });
  server.post.mockImplementation(async (_module, method) => {
    if (method === 'confirm_change') return {};
    if (method === 'preview_change')
      return {
        action: 'projects',
        action_label: '调整可安排项目',
        token: 'project-change',
        can_confirm: true,
        issues: [],
        changes: [
          {
            name: row.name,
            before: ongoing,
            after: { ...ongoing, projects: [...row.projects, project] },
          },
        ],
        project_change: {
          added: [project],
          removed: [],
          effective_from: null,
          ends_at: row.ends_at,
          affected_tasks: 0,
          native_occupancy: false,
        },
      };
    throw Error(`Unexpected method ${method}`);
  });
  await render(
    <App>
      <RosterSlots />
    </App>,
  );
  await page.getByRole('button', { name: '变更班次', exact: true }).click();
  await page.getByRole('menuitem', { name: '调整可安排项目' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: '追加治疗项目' }).click();
  await page.getByText(project.label, { exact: true }).click();
  await dialog
    .getByRole('textbox', { name: /新增项目资质核验依据/ })
    .fill('科室已核验');
  await dialog.getByRole('textbox', { name: /变更原因/ }).fill('追加临时项目');
  await dialog.getByRole('button', { name: '预览变更' }).click();
  await expect
    .element(dialog.getByText(/生效时段 · 确认后首个整分钟/))
    .toBeVisible();
  expect(server.post).toHaveBeenCalledWith(
    'roster_detail_console',
    'preview_change',
    {
      name: row.name,
      modified: row.modified,
      action: 'projects',
      projects: ['T1', 'T2'],
      evidence: '科室已核验',
      reason: '追加临时项目',
    },
  );
  await dialog.getByRole('button', { name: '确认变更' }).click();
  expect(server.post).toHaveBeenLastCalledWith(
    'roster_detail_console',
    'confirm_change',
    { token: 'project-change' },
  );
});

it('paginates on the server and returns to the first page when the date or status changes', async () => {
  await render(
    <App>
      <RosterSlots />
    </App>,
  );
  await expect.poll(slotParams).toMatchObject({
    starts_on: options.starts_on,
    ends_on: options.ends_on,
    current: 1,
  });
  const pageTwo = page.getByTitle('2', { exact: true });
  await pageTwo.click();
  await expect.poll(slotParams).toMatchObject({ current: 2 });
  await page
    .getByRole('button', { name: '查看 2026-12-03 的班次', exact: true })
    .click();
  await expect.poll(slotParams).toMatchObject({
    starts_on: '2026-12-03',
    ends_on: '2026-12-03',
    current: 1,
  });
  await page.getByRole('button', { name: '整周', exact: true }).click();
  await expect.poll(slotParams).toMatchObject({
    starts_on: options.starts_on,
    ends_on: options.ends_on,
    current: 1,
  });
  await page.getByText('停用', { exact: true }).first().click();
  await expect.poll(() => String(slotParams()?.enabled)).toBe('0');
  expect(server.post).not.toHaveBeenCalled();
});

it('opens a deep-linked day and person, keeps read-only controls and submits a new search on a phone', async () => {
  await page.viewport(390, 844);
  await render(
    <App>
      <RosterSlots initialDay="2027-01-04" initialKeyword="林晓" />
    </App>,
  );
  await expect.poll(slotParams).toMatchObject({
    starts_on: '2027-01-04',
    ends_on: '2027-01-04',
    keyword: '林晓',
  });
  const search = page.getByRole('textbox', { name: '人员姓名或账号' });
  await expect.element(search).toHaveValue('林晓');
  await search.fill('护理组');
  await userEvent.keyboard('{Enter}');
  await expect
    .poll(slotParams)
    .toMatchObject({ keyword: '护理组', current: 1 });
  await expect
    .element(page.getByRole('button', { name: /^变\s*更$/ }))
    .not.toBeInTheDocument();
  const view = page.getByRole('button', { name: /^查\s*看$/ }).first();
  await expect.element(view).toBeVisible();
  expect(view.element().getBoundingClientRect().right).toBeLessThanOrEqual(391);
  await view.click();
  await expect
    .element(page.getByRole('dialog').getByRole('tab', { name: '班次信息' }))
    .toBeVisible();
  expect(server.get).toHaveBeenCalledWith(
    'roster_detail_console',
    'get_detail',
    { name: row.name },
  );
  expect(server.post).not.toHaveBeenCalled();
});

it('queries advanced filters only when applied and preserves the day, keyword and status', async () => {
  await render(
    <App>
      <RosterSlots initialDay="2026-12-03" initialKeyword="林晓" />
    </App>,
  );
  await page
    .getByRole('radiogroup', { name: '筛选启停状态' })
    .getByText('启用', { exact: true })
    .click();
  await expect.poll(() => String(slotParams()?.enabled)).toBe('1');
  await page.getByRole('button', { name: '更多筛选' }).click();
  const filters = page.getByRole('dialog');
  await filters.getByRole('textbox', { name: /来源计划编号/ }).fill('PLAN-33');
  expect(slotParams()?.plan).toBeUndefined();
  await filters.getByRole('button', { name: '应用筛选' }).click();
  await expect.poll(slotParams).toMatchObject({
    current: 1,
    plan: 'PLAN-33',
    enabled: '1',
    keyword: '林晓',
    starts_on: '2026-12-03',
    ends_on: '2026-12-03',
  });
  await expect.element(filters).not.toBeInTheDocument();
  expect(server.post).not.toHaveBeenCalled();
});

it('requires a fresh successful preview and confirms only its token', async () => {
  const saved = vi.fn();
  let attempt = 0;
  server.post.mockImplementation(async (_module, method) => {
    if (method === 'preview_change') {
      attempt++;
      return {
        action: 'disable',
        action_label: '停用',
        token: `preview-${attempt}`,
        can_confirm: attempt > 1,
        issues:
          attempt === 1 ? [{ name: 'busy', message: '班次存在占用' }] : [],
        changes: [
          { name: row.name, before: row, after: { ...row, enabled: 0 } },
        ],
      };
    }
    if (method === 'confirm_change') return {};
    throw Error(`Unexpected method ${method}`);
  });
  await render(
    <App>
      <ChangeModal
        row={row}
        action="disable"
        timezone="Asia/Shanghai"
        onClose={() => {}}
        onSaved={saved}
      />
    </App>,
  );
  const dialog = page.getByRole('dialog'),
    reason = dialog.getByRole('textbox', { name: /变更原因/ });
  await reason.fill('设备维护期间临时停班');
  await dialog.getByRole('button', { name: '预览变更' }).click();
  const confirm = dialog.getByRole('button', { name: '确认变更' });
  await expect.element(confirm).toBeDisabled();
  await expect.element(dialog.getByText('班次存在占用')).toBeVisible();
  await dialog.getByRole('button', { name: '返回修改' }).click();
  await expect.element(reason).toHaveValue('设备维护期间临时停班');
  await reason.fill('复核后调整当日工作安排');
  await dialog.getByRole('button', { name: '预览变更' }).click();
  await expect.element(confirm).toBeEnabled();
  await confirm.click();
  expect(server.post).toHaveBeenCalledWith(
    'roster_detail_console',
    'preview_change',
    {
      name: row.name,
      modified: row.modified,
      action: 'disable',
      reason: '复核后调整当日工作安排',
    },
  );
  expect(server.post).toHaveBeenLastCalledWith(
    'roster_detail_console',
    'confirm_change',
    { token: 'preview-2' },
  );
  expect(saved).toHaveBeenCalledOnce();
});

it('selects a cross-year swap candidate range on a phone', async () => {
  await page.viewport(390, 844);
  server.get.mockResolvedValue([]);
  await render(
    <App>
      <ChangeModal
        row={row}
        action="swap"
        timezone="Asia/Shanghai"
        onClose={() => {}}
        onSaved={() => {}}
      />
    </App>,
  );
  const dialog = page.getByRole('dialog');
  const range = dialog
    .element()
    .querySelectorAll<HTMLInputElement>('.ant-picker-range input');
  await userEvent.click(range[0]);
  await page.getByTitle('2026-12-08', { exact: true }).first().click();
  await userEvent.click(range[1]);
  const element = (root: ParentNode, selector: string) => {
    const found = root.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`Missing date picker control ${selector}`);
    return found;
  };
  const popup = element(
    document,
    '.ant-picker-range-wrapper:not(.ant-picker-dropdown-hidden)',
  );
  await vi.waitFor(() => {
    expect(popup.getBoundingClientRect().x).toBeGreaterThanOrEqual(0);
    expect(popup.getBoundingClientRect().right).toBeLessThanOrEqual(391);
  });
  const visiblePanel = element(popup, '.ant-picker-panel');
  const next = element(visiblePanel, '.ant-picker-header-next-btn');
  const previous = element(visiblePanel, '.ant-picker-header-prev-btn');
  expect(getComputedStyle(next).visibility).toBe('visible');
  expect(getComputedStyle(previous).visibility).toBe('visible');
  const cellSelector = 'td.ant-picker-cell-in-view[title="2027-03-12"]';
  for (
    let step = 0;
    step < 4 && !visiblePanel.querySelector(cellSelector);
    step++
  ) {
    await userEvent.click(next);
  }
  const day = element(visiblePanel, cellSelector);
  await userEvent.click(day);
  await vi.waitFor(() => expect(range[1].value).toBe('2027-03-12'));
  expect(range[0].value).toBe('2026-12-08');
  await dialog.getByRole('combobox', { name: /交换的另一班次/ }).click();
  await expect
    .poll(() =>
      server.get.mock.calls.some(
        ([, method, params]) =>
          method === 'swap_options' &&
          params.starts_on === '2026-12-08' &&
          params.ends_on === '2027-03-12',
      ),
    )
    .toBe(true);
  expect(server.post).not.toHaveBeenCalled();
});
