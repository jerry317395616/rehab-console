import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import BookingPanel from './BookingPanel';
import type { OrderPlanning, Slot } from './service';

const api = vi.hoisted(() => ({
  read: vi.fn(),
  slots: vi.fn(),
  create: vi.fn(),
  changeWait: vi.fn(),
  previewCourse: vi.fn(),
  confirmCourse: vi.fn(),
}));
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('./service', () => ({
  ...api,
  errorMessage: (err: Error) => err.message,
  slotKey: (slot: Slot) => `${slot.starts_at} ${slot.assigned_to}`,
}));

const date = '2026-11-30';
const slot: Slot = {
  starts_at: `${date} 09:00:00`,
  ends_at: `${date} 09:30:00`,
  assigned_to: 'T1',
  therapist_label: '治疗师甲',
};
const planning: OrderPlanning = {
  date,
  timezone: 'Asia/Shanghai',
  duration: 30,
  counts: { remaining: 1, reserved: 0, completed: 0, planned: 1 },
  order: {
    patient_name: '测试患者',
    therapy_type: '运动训练',
    clinical_notes: '需核对',
    status: 'Active',
    company: 'C1',
    clinical_department: 'D1',
    start_date: date,
    end_date: '2026-12-02',
  },
  resources: [
    { name: 'Room1', resource_type: 'Room', resource_name: '一号治疗室' },
    { name: 'Device1', resource_type: 'Equipment', resource_name: '设备甲' },
  ],
  therapists: [],
  teams: [],
  rules: {
    therapist_count: 1,
    requires_therapist: true,
    requires_equipment: true,
    booking_required: true,
    room_buffer: 0,
    equipment_buffer: 0,
  },
};
function panel(props: Partial<React.ComponentProps<typeof BookingPanel>> = {}) {
  return (
    <App>
      <BookingPanel
        draft={{ order: 'O1' }}
        filters={{ date }}
        onSlots={vi.fn()}
        onBooked={vi.fn()}
        onReschedule={vi.fn()}
        onClose={vi.fn()}
        {...props}
      >
        <div>治疗师日程</div>
      </BookingPanel>
    </App>
  );
}

it('requires a verified slot and acknowledgement, and revalidates an unsuccessful save before retrying the same request', async () => {
  api.read.mockResolvedValue(planning);
  api.slots.mockResolvedValue({ slots: [slot], reasons: [] });
  api.create
    .mockRejectedValueOnce(Error('预约未确认'))
    .mockResolvedValueOnce({ task: { name: 'T-0001' } });
  const onBooked = vi.fn();
  const onSlots = vi.fn();
  const props = { onBooked, onSlots };
  const screen = await render(panel(props));
  await vi.waitFor(() => expect(onSlots).toHaveBeenCalledWith([slot]));
  expect(api.slots).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'O1',
      room: 'Room1',
      equipment: ['Device1'],
    }),
  );
  const submit = page.getByRole('button', { name: '确认预约' });
  const risk = page.getByRole('checkbox');
  await expect.element(risk).toBeDisabled();
  await screen.rerender(panel({ ...props, pickedSlot: slot }));
  await expect.element(submit).toBeDisabled();
  await risk.click();
  await submit.click();
  await expect.element(page.getByText('预约未确认')).toBeVisible();
  expect(onBooked).not.toHaveBeenCalled();
  await expect.element(submit).toBeDisabled();
  await page.getByRole('button', { name: '重新核验时段' }).click();
  await expect.element(risk).toBeEnabled();
  await expect.element(risk).not.toBeChecked();
  await risk.click();
  await submit.click();
  await vi.waitFor(() =>
    expect(onBooked).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'T-0001',
        order: 'O1',
        starts_at: slot.starts_at,
        ends_at: slot.ends_at,
        reused: false,
      }),
    ),
  );
  const payload = api.create.mock.calls[0][0];
  expect(payload).toMatchObject({
    risk_acknowledged: true,
    rehab_order: 'O1',
    equipment_list: ['Device1'],
    request_id: expect.any(String),
  });
  expect(api.create.mock.calls[1][0]).toEqual(payload);
});

it('looks ahead only on request, checks resources each day, and stops at the order expiry', async () => {
  const dates: string[] = [];
  api.read.mockImplementation(async (_, { date: day }) => {
    dates.push(day);
    return {
      ...planning,
      date: day,
      resources: day === '2026-12-01' ? [] : planning.resources,
    };
  });
  api.slots.mockResolvedValue({ slots: [], reasons: ['无可约班次'] });
  const onDateChange = vi.fn();
  await render(panel({ onDateChange }));
  await expect.element(page.getByText('无可约班次')).toBeVisible();
  expect(dates).toEqual([date]);
  await page.getByRole('button', { name: '查找未来 7 天可约日' }).click();
  await expect
    .element(page.getByText('2026-12-01 至 2026-12-02，所选资源没有可约时段。'))
    .toBeVisible();
  expect(dates).toEqual([date, '2026-12-01', '2026-12-02']);
  expect(api.slots.mock.calls.map(([query]) => query.date).slice(-2)).toEqual([
    date,
    '2026-12-02',
  ]);
  expect(onDateChange).not.toHaveBeenCalled();
});

it('explains the project mismatch, shows readable shift coverage, and keeps booking disabled', async () => {
  await page.viewport(390, 840);
  const reason = '责任治疗师没有覆盖完整治疗时长和项目的已核验班次。';
  const summary =
    '责任治疗师当天有已核验班次，班次适用项目未覆盖「运动训练」。';
  const shift = '可见已核验班次 08:00–20:00，适用项目：言语训练、平衡训练。';
  api.read.mockResolvedValue({
    ...planning,
    order: { ...planning.order, end_date: date },
  });
  api.slots.mockResolvedValue({
    slots: [],
    reasons: [reason, '该时段没有匹配所选治疗师的有效责任分派。'],
    reason_details: {
      [reason]: {
        summary,
        lines: [shift],
        next_step: '请在「排班明细管理」核对责任治疗师的项目和时段。',
      },
    },
  });
  await render(panel({ onDateChange: vi.fn() }));
  await expect.element(page.getByText(summary)).toBeVisible();
  await expect.element(page.getByText(shift)).toBeVisible();
  await expect
    .element(page.getByText(`治疗日期 ${date} · 单次 30 分钟`))
    .toBeVisible();
  await expect
    .element(page.getByText('此医嘱有效期截至当天，无法预约到之后的日期。'))
    .toBeVisible();
  await expect
    .element(page.getByRole('button', { name: '查找未来 7 天可约日' }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole('button', { name: '确认预约' }))
    .toBeDisabled();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(391);
  await page.getByRole('button', { name: '刷新可约时段' }).click();
  await expect.element(page.getByText(summary)).toBeVisible();
});

it('ignores a late available-day response after switching orders', async () => {
  let finish!: (value: { slots: Slot[]; reasons: string[] }) => void;
  api.read.mockResolvedValue(planning);
  api.slots.mockImplementation(async ({ date: day }) =>
    day === date
      ? { slots: [], reasons: [] }
      : new Promise((resolve) => {
          finish = resolve;
        }),
  );
  const onDateChange = vi.fn();
  const screen = await render(panel({ onDateChange }));
  await page.getByRole('button', { name: '查找未来 7 天可约日' }).click();
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
  await screen.rerender(panel({ onDateChange, draft: { order: 'O2' } }));
  finish({ slots: [slot], reasons: [] });
  await expect
    .element(page.getByRole('button', { name: '查找未来 7 天可约日' }))
    .toBeEnabled();
  expect(onDateChange).not.toHaveBeenCalled();
});

it('uses the selected resources and existing task for reschedule preview', async () => {
  api.read.mockResolvedValue(planning);
  api.slots.mockResolvedValue({ slots: [slot], reasons: [] });
  const onReschedule = vi.fn();
  const onSlots = vi.fn();
  const draft = {
    task: {
      name: 'T-1',
      modified: 'token',
      patient_name: '测试患者',
      rehab_order: 'O1',
      assigned_to: slot.assigned_to,
      status: 'Scheduled',
      starts_at: `${date} 08:30:00`,
      ends_at: `${date} 09:00:00`,
      room: 'Room1',
      equipment: 'Device1',
    },
  };
  const props = { draft, onReschedule, onSlots };
  const view = await render(panel(props));
  const submit = page.getByRole('button', { name: '预览改约影响' });
  await vi.waitFor(() => expect(onSlots).toHaveBeenCalledWith([slot]));
  expect(api.slots).toHaveBeenCalledWith(
    expect.objectContaining({
      task: 'T-1',
      name: 'O1',
      therapist: slot.assigned_to,
    }),
  );
  await expect.element(submit).toBeDisabled();
  await view.rerender(panel({ ...props, pickedSlot: slot }));
  await submit.click();
  expect(onReschedule).toHaveBeenCalledWith({
    ...slot,
    room: 'Room1',
    equipment_list: ['Device1'],
    collaborators: [],
  });
});

it('offers the effective date for a future order and allows exiting a failed planning load', async () => {
  const future = '2026-12-02';
  api.read
    .mockResolvedValueOnce({
      ...planning,
      order: { ...planning.order, start_date: future },
      booking_error: '尚未生效',
    })
    .mockRejectedValueOnce(Error('加载失败'));
  const onDateChange = vi.fn();
  const onClose = vi.fn();
  const props = { onDateChange, onClose };
  const view = await render(panel(props));
  await page.getByRole('button', { name: '转到医嘱开始日' }).click();
  expect(onDateChange).toHaveBeenCalledWith(future);
  await view.rerender(panel({ ...props, filters: { date: future } }));
  await expect.element(page.getByText('加载失败')).toBeVisible();
  await page.getByRole('button', { name: '取消选择' }).click();
  expect(onClose).toHaveBeenCalledOnce();
});

it('reviews a recurring course, invalidates the preview on conflict policy changes, and retries the same confirmation', async () => {
  await page.viewport(390, 844);
  api.read.mockResolvedValue({
    ...planning,
    counts: { ...planning.counts, remaining: 3, planned: 3 },
  });
  api.slots.mockResolvedValue({ slots: [slot], reasons: [] });
  const rows = [
    { ...slot, available: true, reason: '' },
    {
      ...slot,
      starts_at: '2026-12-01 09:00:00',
      available: false,
      reason: '治疗室已占用',
    },
    { ...slot, starts_at: '2026-12-02 09:00:00', available: true, reason: '' },
  ];
  api.previewCourse.mockImplementation(async (data) => ({
    rows,
    available: 2,
    remaining: 3,
    can_confirm: data.skip_conflicts,
    preview_token: data.skip_conflicts ? 'checked' : 'blocked',
    timezone: 'Asia/Shanghai',
  }));
  api.confirmCourse
    .mockRejectedValueOnce(Error('连接中断'))
    .mockResolvedValueOnce({
      tasks: ['T1', 'T2'],
      created: 2,
      skipped: [rows[1]],
      reference: 'B1',
      reused: true,
    });
  const onBooked = vi.fn();
  await render(panel({ pickedSlot: slot, onBooked }));
  await page.getByRole('button', { name: '疗程预约' }).click();
  const modal = page.getByRole('dialog');
  const check = modal.getByRole('button', { name: '逐次核验' });
  await check.click();
  await expect
    .element(modal.getByRole('cell', { name: /治疗室已占用/ }))
    .toBeVisible();
  const confirm = modal.getByRole('button', { name: '确认预约 2 次' });
  await expect.element(confirm).toBeDisabled();
  await modal.getByRole('checkbox', { name: /跳过冲突日/ }).click();
  await check.click();
  expect(api.previewCourse.mock.lastCall?.[0]).toMatchObject({
    start_date: date,
    end_date: '2026-12-02',
    count: 3,
    starts_at: '09:00',
    ends_at: '09:30',
    skip_conflicts: true,
    plan: { assigned_to: 'T1', equipment_list: ['Device1'], room: 'Room1' },
  });
  await expect.element(confirm).toBeDisabled();
  const review = modal.getByRole('checkbox', { name: /已逐次核对/ });
  await review.click();
  await confirm.click();
  await expect.element(modal.getByText('连接中断')).toBeVisible();
  await review.click();
  await confirm.click();
  expect(api.confirmCourse.mock.calls[0]).toEqual(
    api.confirmCourse.mock.calls[1],
  );
  expect(api.confirmCourse.mock.lastCall?.[0].preview_token).toBe('checked');
  expect(onBooked).toHaveBeenCalledWith(
    expect.objectContaining({
      name: 'T1',
      series: { reference: 'B1', created: 2, skipped: ['2026-12-01'] },
    }),
  );
});

it('checks compatible rooms only on demand and rechecks the new room before booking', async () => {
  api.read.mockResolvedValue({
    ...planning,
    resources: [
      ...planning.resources,
      { name: 'Room2', resource_type: 'Room', resource_name: '二号治疗室' },
      { name: 'Room3', resource_type: 'Room', resource_name: '三号治疗室' },
    ],
    device_rooms: { Room2: [], Room3: ['Device1'] },
  });
  const calls: string[] = [];
  api.slots.mockImplementation(async (q) => {
    calls.push(q.room);
    expect(q.equipment).toEqual(['Device1']);
    return q.room === 'Room3'
      ? { slots: [slot], reasons: [] }
      : { slots: [], reasons: ['场地冲突'] };
  });
  await render(panel());
  await page.getByRole('combobox', { name: /治疗场地/ }).click();
  await page.getByText('一号治疗室').click();
  await page.getByRole('button', { name: '查找其他场地' }).click();
  await expect.element(page.getByText(/三号治疗室 · 09:00/)).toBeVisible();
  expect(calls).toEqual(['Room1', 'Room3']);
  await page.getByRole('button', { name: '切换并重新核验' }).click();
  await expect.poll(() => calls).toEqual(['Room1', 'Room3', 'Room3']);
  await expect
    .element(page.getByRole('button', { name: '确认预约' }))
    .toBeDisabled();
});

it('saves a next-session wait request only after explicit confirmation', async () => {
  api.read.mockResolvedValue(planning);
  api.slots.mockResolvedValue({ slots: [], reasons: ['时段不足'] });
  api.changeWait.mockResolvedValue({ status: 'Waiting' });
  const onWaitChange = vi.fn();
  const onBooked = vi.fn();
  await render(panel({ onWaitChange, onBooked }));
  await page.getByRole('button', { name: '加入候补' }).click();
  expect(api.changeWait).not.toHaveBeenCalled();
  await page.getByRole('button', { name: '登记候补' }).click();
  expect(api.changeWait).toHaveBeenCalledWith({
    name: 'O1',
    date,
    action: 'join',
    request_id: expect.any(String),
  });
  expect(onWaitChange).toHaveBeenCalledOnce();
  expect(onBooked).not.toHaveBeenCalled();
});

it('checks the suggested room, both devices and the collaborator together before manual approval', async () => {
  const team = { ...slot, therapy_team: 'Team1' };
  const resources = {
    room: 'Room1',
    equipment_list: ['Device1', 'Device2'],
    collaborators: ['T2'],
  };
  api.read.mockResolvedValue({
    ...planning,
    resources: [
      ...planning.resources,
      { name: 'Device2', resource_type: 'Equipment', resource_name: '设备乙' },
    ],
    therapists: [{ name: 'T2', full_name: '协作治疗师乙' }],
    rules: { ...planning.rules, therapist_count: 2 },
  });
  api.slots.mockResolvedValue({ slots: [team], reasons: [] });
  api.create.mockClear().mockResolvedValue({ task: { name: 'T-0002' } });
  await render(
    panel({
      draft: {
        order: 'O1',
        at: slot.starts_at,
        suggestion: { ...team, ...resources },
      },
    }),
  );
  const ack = page.getByRole('checkbox', { name: /已核对本次预约/ });
  await expect.element(ack).toBeEnabled();
  expect(api.slots.mock.lastCall?.[0]).toMatchObject({
    name: 'O1',
    at: slot.starts_at,
    room: 'Room1',
    equipment: resources.equipment_list,
    collaborators: resources.collaborators,
  });
  expect(api.create).not.toHaveBeenCalled();
  await ack.click();
  await page.getByRole('button', { name: '确认预约' }).click();
  await vi.waitFor(() =>
    expect(api.create.mock.lastCall?.[0]).toMatchObject({
      ...resources,
      assigned_to: 'T1',
      therapy_team: 'Team1',
      risk_acknowledged: true,
    }),
  );
});
