import { App } from 'antd';
import type { ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type TaskChange from '../TherapyCatalog/TaskChange';
import TreatmentBooking from './index';
import type { Booking, Day } from './service';

const request = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request, history: { push: vi.fn() } }));

const original = '2026-12-02';
const confirmed = '2026-12-04';
const newSlot = {
  starts_at: `${confirmed} 09:00:00`,
  ends_at: `${confirmed} 09:30:00`,
  room: 'R1',
};

// The impact review lets the operator change the date after picking a slot.
vi.mock('../TherapyCatalog/TaskChange', () => ({
  default: ({ initialSlot, onSaved }: ComponentProps<typeof TaskChange>) => (
    <button type="button" onClick={() => onSaved(newSlot)}>
      确认改约 {initialSlot?.starts_at}
    </button>
  ),
}));

const record: Booking = {
  name: 'BK-41',
  rehab_order: 'ORD-41',
  patient_name: '示例患者',
  therapy_type: '步态训练',
  assigned_to: 'T1',
  therapist_label: '治疗师甲',
  room_label: '训练室',
  status: 'Scheduled',
  starts_at: `${original} 08:00:00`,
  ends_at: `${original} 08:30:00`,
  start_minute: 480,
  end_minute: 510,
  lane: 0,
};

function schedule(date: string): Day {
  const booking =
    date === confirmed
      ? { ...record, ...newSlot, start_minute: 540, end_minute: 570 }
      : record;
  return {
    date,
    today: original,
    now: `${original} 07:00:00`,
    timezone: 'Asia/Shanghai',
    start_minute: 480,
    end_minute: 600,
    shifts_available: true,
    therapists: [],
    records: [booking],
    rows: [
      {
        key: record.assigned_to,
        label: record.therapist_label,
        shifts: [{ start_minute: 480, end_minute: 600 }],
        lanes: 1,
        events: [booking],
      },
    ],
  };
}

it('allows rescheduling without event access and refreshes the detail and both views for the final reviewed date', async () => {
  const dates: string[] = [];
  const details: string[] = [];
  request.mockImplementation(async (url, config) => {
    switch (String(url).split('.').pop()) {
      case 'options':
        return {
          message: {
            date: original,
            can_book: true,
            companies: [],
            departments: [],
          },
        };
      case 'pending_orders':
        return {
          message: { data: [], total: 0, therapists: [], success: true },
        };
      case 'day':
        dates.push(config.params.date);
        return { message: schedule(config.params.date) };
      case 'get_task':
        details.push(config.params.name);
        return {
          message: {
            task: {
              ...record,
              room: 'R1',
              modified: 'v1',
              ...(details.length > 1 && newSlot),
            },
            can_read_events: false,
            events: [],
            capabilities: { can_reschedule: true },
          },
        };
      case 'planning':
        return {
          message: {
            date: original,
            duration: 30,
            order: { ...record, start_date: original, end_date: confirmed },
            counts: { planned: 1, reserved: 1, remaining: 0, completed: 0 },
            resources: [
              {
                name: 'R1',
                resource_name: record.room_label,
                resource_type: 'Room',
              },
            ],
            therapists: [],
            rules: { therapist_count: 1 },
          },
        };
      case 'slots':
        return {
          message: {
            slots: [
              {
                ...newSlot,
                starts_at: `${original} 09:00:00`,
                ends_at: `${original} 09:30:00`,
                assigned_to: record.assigned_to,
                therapist_label: record.therapist_label,
              },
            ],
            reasons: [],
          },
        };
      default:
        throw new Error(`未预期的请求 ${url}`);
    }
  });

  await render(
    <App>
      <TreatmentBooking />
    </App>,
  );
  const records = page.getByRole('tab', { name: '预约记录' });
  await records.click();
  await page.getByRole('button', { name: /详\s*情/ }).click();
  const notice = page.getByText('当前账号没有操作记录的读取权限。');
  await expect.element(notice).toBeVisible();
  expect(page.getByText('操作记录', { exact: true }).query()).toBeNull();
  expect(details).toEqual([record.name]);
  await page.getByRole('button', { name: /改\s*约/ }).click();
  await page.getByRole('button', { name: '治疗师甲 09:00–09:30 可约' }).click();
  await page.getByRole('button', { name: '预览改约影响' }).click();
  await page
    .getByRole('button', { name: `确认改约 ${original} 09:00:00` })
    .click();

  await expect.element(page.getByText(newSlot.starts_at)).toBeVisible();
  await expect.element(notice).toBeVisible();
  expect(details).toEqual([record.name, record.name]);
  expect(dates.at(-1)).toBe(confirmed);
  await page.getByRole('button', { name: /close|关闭/i }).click();
  const before = dates.length;
  await records.click();
  await expect.poll(() => dates.slice(before)).toEqual([confirmed]);
  await expect
    .element(page.getByRole('cell', { name: '09:00–09:30' }))
    .toBeVisible();
});
