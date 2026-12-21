import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TreatmentBooking from './index';

const request = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request, history: { push: vi.fn() } }));

const order = {
  name: 'ORD-41',
  patient_name: '示例甲',
  therapy_type: '步态训练',
  company: '示例医院',
  department: '康复科',
  therapist_label: '治疗师甲',
  assigned_to: 'T1',
  first_date: '2026-12-02',
  start_date: '2026-12-02',
  end_date: '2026-12-06',
  starts_in_future: true,
  booking_stage: 'first',
  assignment_from: '2026-12-02 09:00:00',
  duration: 30,
  counts: { remaining: 2, reserved: 0, completed: 0, planned: 2 },
};

const slot = {
  starts_at: `${order.first_date} 17:05:00`,
  ends_at: `${order.first_date} 17:35:00`,
  assigned_to: order.assigned_to,
  therapist_label: order.therapist_label,
};

function backend(
  canBook: boolean,
  busyDay = false,
  blocked = false,
  exceptions = false,
) {
  request.mockReset().mockImplementation(async (url, config) => {
    switch (String(url).split('.').pop()) {
      case 'options':
        return {
          message: {
            date: '2026-11-30',
            can_book: canBook,
            companies: [],
            departments: [],
          },
        };
      case 'pending_orders': {
        const data = busyDay
          ? Array.from({ length: 10 }, (_, i) => ({
              ...order,
              name: `ORD-${41 + i}`,
            }))
          : [order];
        return {
          message: {
            data,
            total: data.length,
            therapists: [],
            success: true,
            stage_counts: { first: data.length, followup: 0, blocked: 0 },
          },
        };
      }
      case 'day':
        return {
          message: {
            date: config.params.date,
            today: '2026-11-30',
            now: '2026-11-30 08:00:00',
            timezone: 'Asia/Shanghai',
            rows: busyDay
              ? [
                  {
                    key: order.assigned_to,
                    label: order.therapist_label,
                    shifts: [{ start_minute: 480, end_minute: 1200 }],
                    events: [],
                    lanes: 1,
                  },
                ]
              : [],
            therapists: [],
            records: busyDay
              ? Array.from({ length: 40 }, (_, i) => ({
                  ...slot,
                  therapy_type: order.therapy_type,
                  patient_name: `示例患者${i}`,
                  name: `BK-${i}`,
                  status: exceptions
                    ? ['Scheduled', 'Accepted', 'Not Completed', 'Cancelled'][
                        i
                      ] || 'Completed'
                    : 'Scheduled',
                  ends_at: exceptions ? '2026-11-30 08:00:00' : slot.ends_at,
                  room_label: '训练室',
                }))
              : [],
            shifts_available: true,
            start_minute: 480,
            end_minute: busyDay ? 1200 : 720,
          },
        };
      case 'planning':
        return {
          message: {
            order: { ...order, clinical_department: order.department },
            duration: 30,
            counts: order.counts,
            rules: { therapist_count: 1 },
            resources: busyDay
              ? [{ name: 'R1', resource_type: 'Room', resource_name: '训练室' }]
              : [],
            therapists: [],
            date: config.params.date,
          },
        };
      case 'slots':
        if (blocked) {
          return {
            message: {
              slots: [],
              reasons: ['项目不匹配'],
              reason_details: {
                项目不匹配: {
                  summary: '责任治疗师当天的已核验班次不含当前项目。',
                  lines: Array.from(
                    { length: 8 },
                    (_, i) =>
                      `第 ${i + 1} 个时段适用项目为运动训练、平衡训练。`,
                  ),
                  next_step: '请核对可安排项目。',
                },
              },
            },
          };
        }
        return { message: { slots: [slot], reasons: [] } };
      case 'create':
        return { message: { task: { name: 'BK-51' } } };
      default:
        throw new Error(`未预期的请求 ${url}`);
    }
  });
}

function calls(method: string) {
  return request.mock.calls.filter(([url]) =>
    String(url).endsWith(`.${method}`),
  );
}

it('keeps the pending queue independent of the schedule date and opens a future order on its first valid day', async () => {
  backend(true);
  await render(
    <App>
      <TreatmentBooking />
    </App>,
  );
  const card = page.getByRole('button', { name: '示例甲，步态训练，ORD-41' });
  await expect.element(card).toBeVisible();
  const count = calls('pending_orders').length;
  expect(calls('pending_orders')[0][1].params).not.toHaveProperty('date');
  await page.getByRole('button', { name: '后一天', exact: true }).click();
  await expect
    .poll(() => calls('day').at(-1)?.[1].params.date)
    .toBe('2026-12-01');
  await card.click();
  await expect
    .poll(() => calls('planning').at(-1)?.[1].params)
    .toMatchObject({
      name: order.name,
      date: order.first_date,
    });
  await expect.element(card).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(page.getByRole('button', { name: '确认预约' }))
    .toBeDisabled();
  expect(calls('pending_orders')).toHaveLength(count);
  await page.getByRole('tab', { name: '预约记录' }).click();
  await expect.element(page.getByLabelText('搜索预约记录')).toBeVisible();
  await page.getByRole('tab', { name: '预约工作台' }).click();
  await expect.element(card).toHaveAttribute('aria-pressed', 'true');
});

it('shows a missing lead profile before loading a calendar and retries after correction', async () => {
  backend(false);
  const notice = '请核对负责人所属机构和医疗科室。';
  request.mockResolvedValueOnce({
    message: { date: '2026-11-30', can_book: false, scope_notice: notice },
  });
  await render(
    <App>
      <TreatmentBooking />
    </App>,
  );
  await expect.element(page.getByText(notice)).toBeVisible();
  expect(calls('day')).toHaveLength(0);
  await page.getByRole('button', { name: /重.*试/ }).click();
  await expect
    .element(page.getByRole('button', { name: '查看下一天' }))
    .toBeVisible();
  expect(calls('day')).toHaveLength(1);
  expect(calls('pending_orders')).toHaveLength(0);
});

it('lets a read-only user browse schedules and records without requesting booking data even with an order link', async () => {
  backend(false);
  await render(
    <App>
      <TreatmentBooking
        initialOrder={order.name}
        initialDate={order.first_date}
      />
    </App>,
  );
  await expect
    .element(page.getByRole('button', { name: '查看下一天' }))
    .toBeVisible();
  expect(page.getByRole('button', { name: '确认预约' }).query()).toBeNull();
  await page.getByRole('tab', { name: '预约记录' }).click();
  await expect
    .element(page.getByText('当前日期和筛选范围内没有预约记录'))
    .toBeVisible();
  expect(calls('pending_orders')).toEqual([]);
  expect(calls('planning')).toEqual([]);
});

async function mountWorkbench(width: number, blocked = false) {
  await page.viewport(width, 768);
  backend(true, true, blocked);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App
        style={{
          height: 'calc(100dvh - 16px)',
          paddingTop: 56,
          boxSizing: 'border-box',
          marginInlineStart: width > 1000 ? 248 : 8,
          marginInlineEnd: 8,
        }}
      >
        <TreatmentBooking
          initialOrder={blocked ? order.name : undefined}
          initialDate={blocked ? order.first_date : undefined}
        />
      </App>
    </ConfigProvider>,
  );
}

it('keeps full reasons and exit accessible from an incoming order on a phone', async () => {
  await mountWorkbench(390, true);
  const notice = page.getByText('责任治疗师当天的已核验班次不含当前项目。');
  await expect.element(notice).toBeVisible();
  expect(notice.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
    768,
  );
  await expect.element(page.getByText('请核对可安排项目。')).toBeVisible();
  await expect
    .element(page.getByRole('button', { name: '确认预约' }))
    .toBeDisabled();
  await page.getByRole('button', { name: '刷新可约时段' }).click();
  await expect.poll(() => calls('slots').length).toBe(2);
  await page.getByRole('button', { name: '取消选择' }).click();
  await vi.waitFor(() => {
    expect(
      page.getByLabelText('搜索待预约医嘱').element().getBoundingClientRect()
        .top,
    ).toBeGreaterThan(56);
    expect(window.scrollY).toBe(0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(391);
  });
  expect(calls('create')).toHaveLength(0);
});

it.each([1366, 390])(
  'keeps the queues bounded and confirms a 17:05 slot at %i px',
  async (width) => {
    await mountWorkbench(width);
    const orderButton = page.getByRole('button', {
      name: '示例甲，步态训练，ORD-41',
    });
    await expect.element(orderButton).toBeVisible();
    const queue = page.getByLabelText('待预约医嘱列表').element();
    expect(queue.scrollHeight).toBeGreaterThan(queue.clientHeight);
    await orderButton.click();
    const locate = page.getByRole('button', { name: '定位可约时段' });
    await expect.element(locate).toBeVisible();
    const grid = page
      .getByRole('region', { name: /治疗师日程，时区/ })
      .element();
    expect(grid.scrollHeight).toBeGreaterThan(grid.clientHeight);
    expect(grid.clientHeight).toBeGreaterThan(width === 1366 ? 250 : 120);
    expect(locate.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      768,
    );
    await locate.click();
    const choice = page.getByRole('button', {
      name: '治疗师甲 17:05–17:35 可约',
    });
    await expect.element(choice).toHaveFocus();
    expect(choice.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
      grid.getBoundingClientRect().bottom,
    );
    await choice.click();
    const confirm = page.getByRole('button', { name: '确认预约' });
    await expect.element(confirm).toBeDisabled();
    await vi.waitFor(() => {
      const room = page.getByText('治疗场地', { exact: true }).element();
      const equipment = page.getByText('治疗设备', { exact: true }).element();
      expect(room.getBoundingClientRect().top).toBeCloseTo(
        equipment.getBoundingClientRect().top,
        0,
      );
      const panel = room.closest('form')?.parentElement;
      if (!panel) throw new Error('Expected booking form inside a panel');
      expect(room.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        panel.getBoundingClientRect().top - 1,
      );
      expect(
        confirm.element().getBoundingClientRect().bottom,
      ).toBeLessThanOrEqual(768);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        width + 1,
      );
      expect(window.scrollY).toBe(0);
    });
    await page
      .getByRole('checkbox', { name: '已核对本次预约及医嘱注意事项' })
      .click();
    await confirm.click();
    await expect.element(page.getByText('治疗预约已确认')).toBeVisible();
    expect(calls('create')).toHaveLength(1);
    expect(calls('create')[0][1].data.data).toMatchObject({
      starts_at: slot.starts_at,
      ends_at: slot.ends_at,
      room: 'R1',
      rehab_order: order.name,
    });
    await page.getByRole('tab', { name: '预约记录' }).click();
    const patient = page.getByText('示例患者0', { exact: true });
    await expect.element(patient).toBeVisible();
    const list = patient.element().closest('.ant-table-body');
    const pager = document.querySelector('.ant-table-pagination');
    if (!list || !pager)
      throw new Error(
        'Expected an internally scrolling list and fixed pagination',
      );
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(list.clientHeight).toBeGreaterThan(300);
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth + 1);
    expect(pager.getBoundingClientRect().bottom).toBeLessThanOrEqual(768);
    const top = pager.getBoundingClientRect().top;
    list.scrollTop = list.scrollHeight;
    expect(list.scrollTop).toBeGreaterThan(0);
    expect(pager.getBoundingClientRect().top).toBe(top);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
  },
);

it('filters both queues by exact intake patient and never books or selects without input', async () => {
  backend(true);
  await render(
    <App>
      <TreatmentBooking
        intake={{ patient: 'P-17', company: '医院', workbench: true }}
      />
    </App>,
  );
  await expect
    .poll(() => calls('pending_orders').at(-1)?.[1].params)
    .toMatchObject({ patient: 'P-17', company: '医院' });
  expect(calls('planning')).toHaveLength(0);
  await page.getByRole('tab', { name: '预约记录' }).click();
  await expect
    .poll(() => calls('day').at(-1)?.[1].params)
    .toMatchObject({ patient: 'P-17', company: '医院' });
  await page.getByRole('button', { name: /患者编号 P-17/ }).click();
  await expect
    .poll(() => calls('day').at(-1)?.[1].params.patient)
    .toBeUndefined();
  expect(calls('create')).toHaveLength(0);
});

it('reviews overdue and unperformed visits without marking no-shows or cancelling appointments', async () => {
  await page.viewport(1366, 850);
  backend(true, true, false, true);
  await render(
    <App>
      <TreatmentBooking />
    </App>,
  );
  await page.getByRole('tab', { name: '预约记录' }).click();
  await page.getByRole('button', { name: '异常待核对 3' }).click();
  await expect
    .element(page.getByText('超时未接单', { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText('超时未完成', { exact: true }))
    .toBeVisible();
  expect(
    page.getByRole('button', { name: /^详\s*情$/ }).elements(),
  ).toHaveLength(3);
  expect(
    request.mock.calls.every(([, config]) => config.method === 'GET'),
  ).toBe(true);
});
