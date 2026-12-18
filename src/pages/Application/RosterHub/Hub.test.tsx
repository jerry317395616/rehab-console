import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { initialHours } from './Batch';
import RosterHub from './index';
import { type Board, summarize } from './service';

const server = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn(), history: { push: vi.fn() } }));
vi.mock('../ChargeCatalog/service', async (original) => ({
  ...(await original<typeof import('../ChargeCatalog/service')>()),
  ...server,
}));
const staff = [{ value: 'demo', label: '示例' }];
const plan = {
  name: 'P1',
  label: '康复科日班',
  can_generate: true,
  can_write: true,
  configured: true,
  staff,
  days: 0,
  templates: [],
  last_run: '',
  last_count: 0,
  notice: '',
  revision: 2,
  modified: 'v2',
  starts_on: '2026-12-10',
  ends_on: '2027-01-09',
};
const data: Board = {
  start: '2026-12-14',
  end: '2026-12-20',
  site_now: '2026-12-18 13:17:00',
  can_load: false,
  staff,
  plans: [plan],
  rules: [
    {
      date: '2026-12-19',
      start: '08:00',
      end: '12:00',
      state: 'missing',
      therapist: 'demo',
      kind: 'Work',
      plan: 'P1',
      passed: false,
      projects: ['PT'],
    },
  ],
  issues: [],
  rows: [],
  coverage: [{ label: '训练', value: 'PT', days: [] }],
};
function mount(allowed = true) {
  server.get.mockImplementation(async (_, method) =>
    method === 'options'
      ? {
          site_today: '2026-12-18',
          timezone: 'Asia/Shanghai',
          companies: [{ label: '医院', value: 'C' }],
          departments: [{ label: '康复科', value: 'D' }],
        }
      : {
          ...data,
          plans: [{ ...plan, can_generate: allowed, can_write: allowed }],
        },
  );
  return render(
    <App>
      <RosterHub initial="week" links={{}} />
    </App>,
  );
}
beforeEach(async () => {
  await page.viewport(1366, 768);
  server.get.mockReset();
  server.post.mockReset();
});
it('计划不能计为已核验班次，受限的预约量不能显示为零', async () => {
  expect(summarize(data)).toMatchObject({
    shifts: 0,
    available: 0,
    booked: null,
    percent: null,
  });
  await mount(false);
  await expect.element(page.getByText('待生成', { exact: true })).toBeVisible();
  expect(
    page.getByRole('button', { name: '批量排班' }).elements(),
  ).toHaveLength(0);
  expect(server.get).toHaveBeenCalledWith('roster_board', 'week', {
    company: 'C',
    department: 'D',
    start: '2026-12-14',
  });
  await page.getByRole('button', { name: '下一周' }).click();
  await vi.waitFor(() =>
    expect(server.get).toHaveBeenCalledWith('roster_board', 'week', {
      company: 'C',
      department: 'D',
      start: '2026-12-21',
    }),
  );
  expect(server.post).not.toHaveBeenCalled();
});
it.each([true, false])(
  '补班从指定日期进入，预览后仅无冲突时可确认 %s',
  async (allowed) => {
    server.post
      .mockResolvedValueOnce({
        rows: [
          {
            date: '2026-12-19',
            person: '示例',
            after: { time: '08:00–12:00', kind: 'Work', projects: ['训练'] },
            issue: allowed ? undefined : '已存在班次',
          },
        ],
        can_confirm: allowed,
        token: allowed ? 'OK' : '',
      })
      .mockResolvedValueOnce({ count: 1 });
    await mount();
    await page.getByRole('button', { name: '为示例在2026-12-19补班' }).click();
    await page.getByLabelText('资质核验依据').fill('已核对授权');
    await page.getByPlaceholder('请填写本次排班或变更原因').fill('周六加班');
    await page.getByRole('button', { name: '预览变更' }).click();
    await expect
      .element(page.getByRole('button', { name: '确认办理' }))
      .toBeVisible();
    expect(server.post).toHaveBeenCalledExactlyOnceWith(
      'roster_batch',
      'preview',
      expect.objectContaining({
        action: 'add',
        modified: 'v2',
        staff: ['demo'],
        dates: ['2026-12-19'],
      }),
    );
    if (allowed) {
      await page.getByRole('button', { name: '确认办理' }).click();
      await vi.waitFor(() =>
        expect(server.post).toHaveBeenLastCalledWith(
          'roster_batch',
          'confirm',
          { token: 'OK' },
        ),
      );
    } else {
      await expect
        .element(page.getByRole('button', { name: '确认办理' }))
        .toBeDisabled();
    }
  },
);
it('当天的补班按站点时间向后取整，不跨天', () => {
  expect(initialHours(data.site_now)).toEqual([
    { start: '13:30', end: '14:30' },
  ]);
  expect(initialHours('2026-12-18 22:57:00')).toEqual([
    { start: '23:00', end: '23:45' },
  ]);
});
