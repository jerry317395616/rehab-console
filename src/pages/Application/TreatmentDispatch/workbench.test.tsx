import { history } from '@umijs/max';
import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { AssignmentReceipt } from './AssignmentReceipt';
import TreatmentDispatch from './index';
import type { Row } from './service';

const server = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn(), history: { push: vi.fn() } }));
vi.mock('../ChargeCatalog/service', async (original) => ({
  ...(await original<typeof import('../ChargeCatalog/service')>()),
  ...server,
}));

const sample: Row = {
  name: 'RHB-ORD-TEST-001',
  modified: 'v1',
  patient: 'P-01',
  patient_name: '测试患者',
  company: '示例康复医院',
  clinical_department: '神经康复治疗科',
  care_setting: 'Outpatient',
  therapy_type: '上肢运动功能训练',
  status: 'Authorized',
  frequency: '每日 1 次',
  starts_on: '2026-12-02',
  ends_on: '2026-12-09',
  dispatch_status: 'Unassigned',
  responsibility: '未分派',
  team_label: '未指定',
  assignment_token: 'revision-1',
  counts: { planned: 3, used: 0, completed: 0, reserved: 0, remaining: 3 },
  can_assign: true,
  can_clear: false,
  can_enqueue: true,
  can_withdraw: false,
  can_book: false,
};

beforeEach(() => {
  vi.mocked(history.push).mockClear();
  server.get.mockReset();
  server.post.mockReset();
  server.get.mockImplementation(async (_app, method, params) => {
    switch (method) {
      case 'get_options':
        return {
          companies: [],
          departments: [],
          timezone: 'Asia/Shanghai',
          site_now: '2026-12-02 10:00:00',
          can_write: true,
        };
      case 'get_orders':
        return {
          data: params.view === 'pending' ? [sample] : [],
          total: params.view === 'pending' ? 1 : 0,
        };
      case 'teams':
        return [{ value: 'team-test', label: '上肢治疗组' }];
      case 'people':
        return [
          {
            value: 't1',
            label: '王治疗师',
            availability: 'gap',
            first_gap: '2026-12-02 10:30:00',
            from_date: '2026-12-02',
            through_date: '2026-12-08',
            visible_booked_minutes: 120,
            duration: 30,
          },
          { value: 't2', label: '林治疗师', availability: 'occupied' },
          { value: 't3', label: '张治疗师', availability: 'unknown' },
        ];
      case 'get_detail':
        return {
          row: sample,
          clinical_notes: '测试就诊注意事项',
          history: [],
          tasks: [
            'Scheduled',
            'Accepted',
            'Completed',
            'Not Completed',
            'Cancelled',
          ].map((status, index) => ({
            name: `TASK-${index}`,
            status,
          })),
          queue: [],
        };
      default:
        return [];
    }
  });
});

function overrideOrders(read: (params: Record<string, unknown>) => unknown) {
  const previous = server.get.getMockImplementation();
  server.get.mockImplementation(async (app, method, params) =>
    method === 'get_orders' ? read(params) : previous?.(app, method, params),
  );
}

it('stops before loading orders when the department is missing and retries the selected view', async () => {
  const notice = '请维护本人有效的机构与医疗科室档案。';
  server.get.mockResolvedValueOnce({ scope_notice: notice });
  await render(
    <App>
      <TreatmentDispatch initialView="returned" />
    </App>,
  );
  await expect.element(page.getByText(notice)).toBeVisible();
  await expect
    .element(page.getByRole('tab', { name: '退回待处理' }))
    .not.toBeInTheDocument();
  expect(server.get.mock.calls.map(([, method]) => method)).toEqual([
    'get_options',
  ]);
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect.element(page.getByText('暂无退回待处理的医嘱')).toBeVisible();
  await expect.element(page.getByText(notice)).not.toBeInTheDocument();
  expect(
    server.get.mock.calls.filter(([, method]) => method === 'get_options'),
  ).toHaveLength(2);
  expect(
    server.get.mock.calls.filter(([, method]) => method === 'get_orders'),
  ).toEqual([
    [
      'dispatch_console',
      'get_orders',
      expect.objectContaining({ view: 'returned' }),
    ],
  ]);
});

it.each([1366, 760, 390, 320])(
  'keeps filters and pagination fixed when scrolling the dispatch queue at %i px',
  async (width) => {
    await page.viewport(width, 768);
    overrideOrders(() => ({
      total: 54,
      data: Array.from({ length: 20 }, (_, i) => ({
        ...sample,
        name: `RHB-ORD-TEST-${i}`,
        patient_name: `测试患者${i}`,
        therapy_type: '神经发育障碍康复训练（个体）',
        notice: '原待分派治疗组已停用，请重新分派或撤回待办。',
      })),
    }));
    await render(
      <App style={{ height: '92dvh' }}>
        <TreatmentDispatch />
      </App>,
    );
    const first = page.getByRole('button', { name: '测试患者0' });
    await expect.element(first).toBeVisible();
    const body = first.element().closest('.ant-table-body');
    const pager = document.querySelector('.ant-table-pagination');
    const search = page.getByRole('textbox', { name: '患者或医嘱' }).element();
    if (!body || !pager) throw Error('Expected scrolling results and a pager');
    await vi.waitFor(() => {
      expect(body.clientHeight).toBeGreaterThan(350);
      expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
      expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        width + 1,
      );
      expect(pager.getBoundingClientRect().bottom).toBeLessThanOrEqual(768);
      expect(body.getBoundingClientRect().top).toBeLessThan(190);
    });
    const controls = [search, pager];
    const before = controls.map((el) => el.getBoundingClientRect().top);
    body.scrollTop = body.scrollHeight;
    const last = page.getByRole('button', { name: '测试患者19' }).element();
    expect(last.getBoundingClientRect().top).toBeGreaterThan(
      body.getBoundingClientRect().top,
    );
    expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      body.getBoundingClientRect().bottom,
    );
    expect(controls.map((el) => el.getBoundingClientRect().top)).toEqual(
      before,
    );
  },
);

it('opens returned work directly, clears stale rows on failure and retries the same view', async () => {
  await page.viewport(1280, 800);
  let failed = false;
  const views: string[] = [];
  overrideOrders(({ view }) => {
    views.push(String(view));
    if (failed) throw Error('offline');
    return { total: 1, data: [{ ...sample, dispatch_status: 'Returned' }] };
  });
  await render(
    <App>
      <TreatmentDispatch initialView="returned" bookingRoute="/booking" />
    </App>,
  );
  const patient = page.getByRole('button', { name: sample.patient_name });
  await expect.element(patient).toBeVisible();
  expect(views).toEqual(['returned']);
  await expect
    .element(page.getByRole('tab', { name: '退回待处理' }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(page.getByRole('button', { name: '去预约' }))
    .not.toBeInTheDocument();
  failed = true;
  await page.getByRole('button', { name: '刷新分派队列' }).click();
  await expect.element(page.getByText('无法查询医嘱')).toBeVisible();
  await expect.element(patient).not.toBeInTheDocument();
  failed = false;
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect.element(patient).toBeVisible();
  expect(views).toEqual(['returned', 'returned', 'returned']);
});

it('keeps handoff inside the authorized booking menu, with the order and assignment date', async () => {
  await page.viewport(1280, 800);
  overrideOrders(({ view }) => ({
    data:
      view === 'assigned'
        ? [
            {
              ...sample,
              dispatch_status: 'Assigned',
              responsibility: '王治疗师',
              team_label: '上肢治疗组',
              can_book: true,
              pending_effect: true,
              effective_from: '2026-12-04 12:00:00',
              can_enqueue: false,
            },
          ]
        : [],
    total: view === 'assigned' ? 1 : 0,
  }));
  await render(
    <App>
      <TreatmentDispatch
        initialView="all"
        bookingRoute="/booking?node=allowed"
      />
    </App>,
  );
  await expect
    .element(page.getByRole('tab', { name: '待分派' }))
    .toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: '已分派' }).click();
  await page.getByRole('button', { name: '去预约' }).click();
  expect(history.push).toHaveBeenCalledWith(
    '/booking?node=allowed&order=RHB-ORD-TEST-001&date=2026-12-04',
  );
  expect(server.post).not.toHaveBeenCalled();
});

it('keeps extra filters in the drawer until applied and clears them from an empty queue', async () => {
  await page.viewport(390, 780);
  const reads: Record<string, unknown>[] = [];
  overrideOrders((params) => {
    reads.push(params);
    return params.care_setting
      ? { data: [], total: 0 }
      : { data: [sample], total: 1 };
  });
  await render(
    <App>
      <TreatmentDispatch />
    </App>,
  );
  const input = page.getByRole('textbox', { name: '患者或医嘱' });
  await input.fill('  TEST  ');
  await page.getByRole('button', { name: '更多筛选' }).click();
  await page.getByRole('combobox', { name: '就诊场景' }).click();
  await page.getByText('住院', { exact: true }).click();
  expect(reads).toHaveLength(1);
  await page.getByRole('button', { name: '应用筛选' }).click();
  const clear = page.getByRole('button', { name: '清空筛选' });
  await expect.element(clear).toBeVisible();
  expect(reads.at(-1)).toMatchObject({
    care_setting: 'Inpatient',
    keyword: 'TEST',
    view: 'pending',
  });
  await clear.click();
  await expect
    .element(page.getByRole('button', { name: sample.patient_name }))
    .toBeVisible();
  expect(reads.at(-1)).toEqual({ view: 'pending', current: 1, page_size: 20 });
  await expect.element(input).toHaveValue('');
});

it.each([1440, 390])(
  'fits the queue and opens the correct row and primary action at %i px',
  async (width) => {
    await page.viewport(width, 880);
    await render(
      <App>
        <TreatmentDispatch />
      </App>,
    );
    const identity = page.getByRole('button', { name: sample.patient_name });
    await expect.element(identity).toBeVisible();
    const row = identity.element().closest('tr');
    if (!row) throw new Error('Expected a dispatch record');
    expect(getComputedStyle(row).display).toBe(
      width < 500 ? 'grid' : 'table-row',
    );
    expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
    for (const cell of row.cells) {
      expect(cell.scrollWidth).toBeLessThanOrEqual(cell.clientWidth + 1);
    }
    await identity.click();
    const detail = page.getByRole('dialog', { name: '治疗分派详情' });
    await expect.element(detail.getByText('测试就诊注意事项')).toBeVisible();
    await detail.getByRole('tab', { name: '预约与任务' }).click();
    const tasks = detail.getByRole('tabpanel', { name: '预约与任务' });
    for (const state of ['已预约', '已接单', '已完成', '未执行', '已取消']) {
      await expect
        .element(tasks.getByText(state, { exact: true }))
        .toBeVisible();
    }
    await detail.getByRole('tab', { name: '分派历史' }).click();
    await expect
      .element(detail.getByRole('tab', { name: '分派历史' }))
      .toHaveAttribute('aria-selected', 'true');
    await detail
      .getByRole('button', { name: /^关\s*闭$/ })
      .last()
      .click();
    const assign = page.getByRole('button', { name: /^分\s*派$/ });
    await assign.click();
    const form = page.getByRole('dialog', { name: '分派', exact: true });
    await expect.element(form.getByText('测试患者')).toBeVisible();
    await expect
      .element(form.getByRole('button', { name: '确认变更' }))
      .toBeDisabled();
    expect(server.post).not.toHaveBeenCalled();
  },
);

it('recovers a team lookup failure without hiding validity or the mobile confirmation footer', async () => {
  await page.viewport(390, 768);
  const original = server.get.getMockImplementation();
  let fail = true;
  server.get.mockImplementation(async (...args) => {
    if (args[1] === 'teams' && fail) throw new Error('temporary outage');
    return original?.(...args);
  });
  await render(
    <App style={{ height: '100dvh' }}>
      <TreatmentDispatch />
    </App>,
  );
  await page.getByRole('button', { name: /^分\s*派$/ }).click();
  const form = page.getByRole('dialog', { name: '分派', exact: true });
  await expect
    .element(form.getByText('医嘱有效期 2026-12-02 至 2026-12-09'))
    .toBeVisible();
  await expect.element(form.getByText('无法查询治疗组')).toBeVisible();
  fail = false;
  await form.getByRole('button', { name: '重新查询治疗组' }).click();
  await expect
    .element(form.getByText('无法查询治疗组'))
    .not.toBeInTheDocument();
  await form.getByRole('combobox', { name: '治疗组' }).click();
  await page.getByText('上肢治疗组').click();
  const confirm = form.getByRole('button', { name: '确认变更' });
  await expect.element(confirm).toBeDisabled();
  expect(confirm.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    768,
  );
  expect(form.element().getBoundingClientRect().right).toBeLessThanOrEqual(391);
  expect(server.post).not.toHaveBeenCalled();
});

it('compares staff before selection without booking or preselecting a person', async () => {
  await page.viewport(1280, 840);
  await render(
    <App>
      <TreatmentDispatch />
    </App>,
  );
  await page.getByRole('button', { name: /^分\s*派$/ }).click();
  const form = page.getByRole('dialog', { name: '分派', exact: true });
  await form.getByRole('combobox', { name: '治疗组' }).click();
  await page.getByText('上肢治疗组').click();
  await form.getByRole('combobox', { name: '责任治疗师' }).click();
  await expect.element(page.getByText('预计空档 12-02 10:30')).toBeVisible();
  await expect.element(page.getByText('患者或治疗师时段不可用')).toBeVisible();
  await expect.element(page.getByText('当前未能核实班次和占用')).toBeVisible();
  await page.getByText('王治疗师').click();
  await expect.element(form.getByText('单次 30 分钟')).toBeVisible();
  await expect.element(form.getByText('可见主责预约 120 分钟')).toBeVisible();
  await expect
    .element(form.getByText('2026-12-02 至 2026-12-08'))
    .toBeVisible();
  expect(
    server.get.mock.calls.find(([, method]) => method === 'people')?.[2],
  ).toMatchObject({
    team: 'team-test',
    effective_from: '2026-12-02 10:05:00',
  });
  expect(server.post).not.toHaveBeenCalled();
});

it('retains the applied search when switching queues and resets the server filters', async () => {
  await page.viewport(1300, 850);
  await render(
    <App>
      <TreatmentDispatch />
    </App>,
  );
  await expect
    .element(page.getByRole('button', { name: sample.patient_name }))
    .toBeVisible();
  const keyword = page.getByRole('textbox', { name: '患者或医嘱' });
  await keyword.fill('  RHB-ORD-TEST  ');
  await page.getByRole('button', { name: /^查\s*询$/ }).click();
  const lastOrderQuery = () =>
    server.get.mock.calls
      .filter(([, method]) => method === 'get_orders')
      .at(-1)?.[2];
  await expect.poll(lastOrderQuery).toMatchObject({
    keyword: 'RHB-ORD-TEST',
    view: 'pending',
    current: 1,
    page_size: 20,
  });
  await page.getByRole('tab', { name: '已分派' }).click();
  await expect.element(page.getByText('没有符合筛选条件的医嘱')).toBeVisible();
  expect(lastOrderQuery()).toMatchObject({
    keyword: 'RHB-ORD-TEST',
    view: 'assigned',
    current: 1,
  });
  await page.getByRole('button', { name: /^重\s*置$/ }).click();
  await expect.element(page.getByText('暂无已分派的医嘱')).toBeVisible();
  await page.getByRole('button', { name: '查看全部医嘱' }).click();
  await expect
    .poll(lastOrderQuery)
    .toEqual({ view: 'all', current: 1, page_size: 20 });
});

it('uses the server handoff date and requires booking access on the fresh assignment', async () => {
  const row = {
    ...sample,
    booking_stage: 'first',
    booking_date: '2026-12-07',
    responsibility: '王治疗师',
  };
  server.get.mockResolvedValueOnce(row);
  const view = await render(
    <AssignmentReceipt
      name={row.name}
      action="assign"
      bookingRoute="/booking?node=allow"
      onDetail={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await expect.element(page.getByText(/请由登记与预约员/)).toBeVisible();
  expect(
    page.getByRole('button', { name: '办理本单预约' }).elements(),
  ).toHaveLength(0);
  expect(server.get).toHaveBeenCalledWith(
    'dispatch_console',
    'get_booking_handoff',
    { name: row.name },
  );
  await view.unmount();
  server.get.mockResolvedValueOnce({ ...row, can_book: true });
  await render(
    <AssignmentReceipt
      name={row.name}
      action="adjust"
      bookingRoute="/booking?node=allow"
      onDetail={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await page.getByRole('button', { name: '办理本单预约' }).click();
  expect(history.push).toHaveBeenCalledWith(
    '/booking?node=allow&order=' + row.name + '&date=2026-12-07',
  );
  expect(server.post).not.toHaveBeenCalled();
});
it('will not route to another order from a delayed response or submit the change twice', async () => {
  server.get
    .mockResolvedValueOnce({
      ...sample,
      booking_stage: 'followup',
      can_book: true,
      name: 'other',
    })
    .mockResolvedValueOnce({
      ...sample,
      booking_stage: 'blocked',
      booking_notice: '需要重新核对分派',
    });
  await render(
    <AssignmentReceipt
      name={sample.name}
      action="assign"
      bookingRoute="/booking"
      onDetail={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  await page.getByRole('button', { name: '重新核对' }).click();
  await expect.element(page.getByText('需要重新核对分派')).toBeVisible();
  expect(
    page.getByRole('button', { name: '办理本单预约' }).elements(),
  ).toHaveLength(0);
  expect(server.post).not.toHaveBeenCalled();
});

it('allows choosing a verified suggested therapist without sending a change', async () => {
  await page.viewport(1366, 880);
  await render(
    <App>
      <TreatmentDispatch />
    </App>,
  );
  await page.getByRole('button', { name: /^分\s*派$/ }).click();
  const form = page.getByRole('dialog', { name: '分派', exact: true });
  await form.getByRole('combobox', { name: '治疗组' }).click();
  await page.getByText('上肢治疗组').click();
  await expect.element(form.getByText('推荐治疗师')).toBeVisible();
  expect(form.getByRole('button', { name: /选用/ }).elements()).toHaveLength(1);
  await form.getByRole('button', { name: '选用 王治疗师' }).click();
  await expect.element(form.getByText('单次 30 分钟')).toBeVisible();
  expect(server.post).not.toHaveBeenCalled();
});
