import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ConfirmedBooking } from './ConfirmedBooking';
import OrderQueue from './OrderQueue';
import type { Order } from './service';

const request = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request }));

const order: Order = {
  name: 'ORDER-001',
  patient_name: '患者甲',
  therapy_type: '运动治疗',
  assigned_to: 'practitioner-1',
  therapist_label: '治疗师乙',
  company: '康复中心',
  department: '康复科',
  start_date: '2026-12-01',
  end_date: '2026-12-07',
  first_date: '2026-12-01',
  starts_in_future: true,
  counts: { planned: 4, completed: 1, reserved: 1, remaining: 2 },
};

it('uses the incoming order number to find future orders independently of the visible day', async () => {
  request.mockResolvedValue({
    message: { data: [order], total: 1, therapists: [] },
  });
  const select = vi.fn();
  await render(
    <OrderQueue
      initialOrder={order.name}
      selectedOrder={order.name}
      selectedDuration={30}
      onSelect={select}
      revision={0}
    />,
  );
  const row = page.getByRole('button', { name: /患者甲，运动治疗，ORDER-001/ });
  await expect.element(row).toHaveAttribute('aria-pressed', 'true');
  await expect.element(page.getByText('30 分钟')).toBeVisible();
  await expect.element(page.getByText('剩余 2 次')).toBeVisible();
  const [url, { params }] = request.mock.lastCall || [];
  expect(url).toMatch(/\.booking_console\.pending_orders$/);
  expect(params).toMatchObject({
    current: 1,
    keyword: order.name,
    include_blocked: 0,
  });
  expect(params).not.toHaveProperty('date');
  expect(select).not.toHaveBeenCalled();
  await row.click();
  expect(select).toHaveBeenCalledWith(order);
});

it('includes blocked orders on request, explains the block, and keeps selection disabled', async () => {
  request.mockImplementation(async (_url: string, { params }) => ({
    message: params.include_blocked
      ? {
          data: [{ ...order, reason: '医嘱待临床确认。' }],
          total: 1,
          therapists: [],
        }
      : { data: [], total: 0, therapists: [] },
  }));
  const select = vi.fn();
  await render(<OrderQueue onSelect={select} revision={0} />);
  await expect.element(page.getByText('暂无待预约医嘱')).toBeVisible();
  await page.getByRole('switch', { name: '显示暂不可约医嘱' }).click();
  await expect
    .element(page.getByText('暂不可约 · 医嘱待临床确认。'))
    .toBeVisible();
  await expect
    .element(page.getByRole('button', { name: /ORDER-001/ }))
    .toBeDisabled();
  expect(select).not.toHaveBeenCalled();
});

it('focuses the search and recovers an oversized queue with an order number', async () => {
  request.mockClear();
  request.mockRejectedValueOnce({
    response: { status: 417, data: { exc_type: 'BookingSearchLimitError' } },
  });
  request.mockResolvedValue({
    message: { data: [order], total: 1, therapists: [] },
  });
  await render(<OrderQueue onSelect={vi.fn()} revision={0} />);
  await expect.element(page.getByText('请缩小待预约医嘱范围')).toBeVisible();
  await page.getByRole('button', { name: '搜索医嘱' }).click();
  const input = page.getByRole('searchbox', { name: '搜索待预约医嘱' });
  await expect.element(input).toHaveFocus();
  expect(request).toHaveBeenCalledTimes(1);
  await input.fill(order.name);
  await userEvent.keyboard('{Enter}');
  await expect
    .element(page.getByRole('button', { name: /ORDER-001/ }))
    .toBeVisible();
  const [, { params }] = request.mock.lastCall || [];
  expect(params).toMatchObject({
    current: 1,
    page_size: 5,
    keyword: order.name,
  });
  expect(params).not.toHaveProperty('date');
});

it('discards the old scope response after changing departments and keeps read failures retryable', async () => {
  const select = vi.fn();
  let completePrevious!: (value: unknown) => void;
  let retries = 0;
  request.mockImplementation(async (_url: string, { params }) => {
    if (params.department === '原科室')
      return new Promise((resolve) => {
        completePrevious = resolve;
      });
    if (!retries++) throw Error('连接失败');
    return { message: { data: [order], total: 1, therapists: [] } };
  });
  const view = await render(
    <OrderQueue department="原科室" onSelect={select} revision={0} />,
  );
  await vi.waitFor(() => expect(completePrevious).toBeTypeOf('function'));
  await view.rerender(
    <OrderQueue department="新科室" onSelect={select} revision={0} />,
  );
  await expect.element(page.getByText('待预约医嘱加载失败')).toBeVisible();
  await page.getByRole('button', { name: '重新加载待预约医嘱' }).click();
  const row = page.getByRole('button', { name: /ORDER-001/ });
  await expect.element(row).toBeVisible();
  completePrevious({ message: { data: [], total: 0, therapists: [] } });
  await row.click();
  expect(select).toHaveBeenCalledWith(order);
});

it('uses stage totals across the queue and keeps blocked work read-only on a phone', async () => {
  await page.viewport(390, 780);
  const onSelect = vi.fn();
  request.mockReset().mockImplementation(async (_url, { params }) => {
    const blocked = params.stage === 'blocked';
    const data = [
      {
        ...order,
        booking_stage: blocked ? 'blocked' : 'followup',
        assignment_from: blocked ? undefined : '2026-12-03 10:30:00',
        counts: blocked
          ? { planned: 2, remaining: null, completed: null, reserved: null }
          : order.counts,
        reason: blocked ? '次数需要核对' : undefined,
      },
    ];
    return {
      message: {
        data,
        total: 1,
        stage_counts: { first: 0, followup: 1, blocked: 1 },
        therapists: [],
      },
    };
  });
  await render(<OrderQueue revision={1} onSelect={onSelect} />);
  await expect
    .element(page.getByText('分派生效 2026-12-03 10:30'))
    .toBeVisible();
  await page.getByText('受阻 1', { exact: true }).click();
  await expect.element(page.getByText('次数待核对')).toBeVisible();
  await expect
    .element(page.getByRole('button', { name: /ORDER-001/ }))
    .toBeDisabled();
  expect(request.mock.lastCall?.[1].params).toMatchObject({
    stage: 'blocked',
    include_blocked: 1,
    current: 1,
  });
  await page.getByText('续约 1', { exact: true }).click();
  await expect
    .element(page.getByRole('button', { name: /ORDER-001/ }))
    .toBeEnabled();
  expect(request.mock.lastCall?.[1].params).toMatchObject({
    stage: 'followup',
    include_blocked: 0,
  });
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  expect(onSelect).not.toHaveBeenCalled();
});

const receipt = {
  name: 'TASK-A',
  order: order.name,
  starts_at: '2026-12-03 10:30:00',
  ends_at: '2026-12-03 11:00:00',
  therapist_label: '示例治疗师',
  reused: false,
};
it('shows an already committed task even when the follow-up lookup fails, and retries the read only', async () => {
  const onContinue = vi.fn();
  const fresh = { ...order, booking_stage: 'followup' };
  request
    .mockReset()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      message: { data: [{ ...fresh, name: 'ORDER-0012' }, fresh] },
    });
  await render(
    <ConfirmedBooking
      receipt={receipt}
      onClose={vi.fn()}
      onView={vi.fn()}
      onContinue={onContinue}
    />,
  );
  await expect.element(page.getByText(/治疗任务 TASK-A/)).toBeVisible();
  await page.getByRole('button', { name: '重新核对余量' }).click();
  await page.getByRole('button', { name: /继续预约本医嘱/ }).click();
  expect(onContinue).toHaveBeenCalledWith(fresh);
  expect(
    request.mock.calls.every(([url]) => url.endsWith('.pending_orders')),
  ).toBe(true);
});
it('does not offer follow-up for a different order or a blocked one', async () => {
  request.mockReset().mockResolvedValueOnce({
    message: {
      data: [
        { ...order, booking_stage: 'followup', name: 'ORDER-0011' },
        { ...order, booking_stage: 'blocked', reason: '待复核' },
      ],
    },
  });
  await render(
    <ConfirmedBooking
      receipt={{ ...receipt, reused: true }}
      onClose={vi.fn()}
      onView={vi.fn()}
      onContinue={vi.fn()}
    />,
  );
  await expect.element(page.getByText(/未重复创建任务/)).toBeVisible();
  expect(
    page.getByRole('button', { name: /继续预约本医嘱/ }).elements(),
  ).toHaveLength(0);
});

it('looks up the shared wait list and withdraws only the reviewed record', async () => {
  let active = true;
  request.mockReset().mockImplementation(async (url, config) => {
    if (url.endsWith('.wait_alerts'))
      return { message: { matches: [], total: Number(active) } };
    if (url.endsWith('.change_wait')) {
      expect(config.data.data).toEqual({
        name: order.name,
        action: 'withdraw',
        wait: 'W1',
      });
      active = false;
      return { message: { status: 'Withdrawn' } };
    }
    const data = active
      ? [
          {
            ...order,
            wait: { name: 'W1', date: '2026-12-03', since: '2026-12-01' },
          },
        ]
      : [];
    return {
      message: {
        data,
        total: data.length,
        therapists: [],
        waiting_count: data.length,
        stage_counts: { first: 0, followup: 1, blocked: 0 },
      },
    };
  });
  await render(<OrderQueue onSelect={vi.fn()} revision={0} />);
  await page.getByText('候补 1', { exact: true }).click();
  await expect.element(page.getByText('候补 · 期望 2026-12-03')).toBeVisible();
  expect(
    request.mock.calls
      .filter(([url]) => String(url).endsWith('.pending_orders'))
      .at(-1)?.[1].params.stage,
  ).toBe('waiting');
  await page.getByRole('button', { name: '撤回候补' }).click();
  await expect.element(page.getByText('撤回该医嘱的候补登记？')).toBeVisible();
  await page.getByRole('button', { name: '撤回候补' }).last().click();
  await expect.element(page.getByText(/暂无候补/)).toBeVisible();
});
