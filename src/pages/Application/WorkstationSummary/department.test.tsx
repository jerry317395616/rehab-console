import dayjs from 'dayjs';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  type DepartmentReport,
  ratio,
  validReport,
  type WindowFilter,
} from './departmentModel';
import WorkstationSummary from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const filter: WindowFilter = {
  company: '甲机构',
  department: '康复科',
  days: 7,
};
const zone = 'Asia/Shanghai';
const home = {
  jobs: ['康复科负责人'],
  as_of: '2026-12-21 10:00',
  timezone: zone,
  checks: [],
  cards: [{ key: 'dispatch', item_id: 'A', state: 'ok', count: 1 }],
  can_view_order_quality: true,
  can_view_operations: true,
};
const options = {
  today: '2026-12-21',
  timezone: zone,
  companies: ['甲机构'],
  departments: ['康复科'],
  can_review_department: true,
};
const tally = { orders: 1, planned: 10, completed: 4, reserved: 2 };
const scale = { improved: 2, same: 1, declined: 1, unknown: 1 };
const stats = { executions: 4, minutes: 90, patients: 2 };
const report: DepartmentReport = {
  ...filter,
  start: '2026-12-15',
  end: options.today,
  timezone: zone,
  as_of: home.as_of,
  orders: {
    state: 'ok',
    data: {
      ...tally,
      excluded: 0,
      flagged: 1,
      projects: [{ ...tally, project: '步行训练' }],
      signals: [{ code: 'expiring', count: 1 }],
    },
  },
  workload: {
    state: 'ok',
    data: {
      ...stats,
      workers: [{ ...stats, label: '治疗师甲', outpatient: 3, inpatient: 1 }],
    },
  },
  outcomes: {
    state: 'ok',
    data: {
      ...scale,
      unmatched: 1,
      scales: [{ ...scale, title: '活动能力', version: 'v1' }],
    },
  },
  outpatient: {
    state: 'ok',
    data: { completed: 3, pending: 1, overdue: 1, failed: 1 },
  },
  inpatient: {
    state: 'ok',
    data: { completed: 1, pending: 0, overdue: 0, failed: 0 },
  },
};
const orders = {
  company: filter.company,
  department: filter.department,
  project: '',
  start: report.start,
  end: report.end,
  timezone: zone,
  as_of: home.as_of,
  analysis: null,
  rows: [
    {
      name: 'RHB-A',
      department: filter.department,
      project: '步行训练',
      status: 'Authorized',
      start: report.start,
      end: report.end,
      dispatch: 'assigned',
      stop: null,
      planned: 10,
      completed: 4,
      reserved: 2,
      remaining: 4,
      flags: ['expiring'],
    },
    {
      name: 'RHB-B',
      department: filter.department,
      project: '步行训练',
      status: 'Authorized',
      start: report.start,
      end: report.end,
      dispatch: 'assigned',
      stop: null,
      planned: 10,
      completed: 4,
      reserved: 0,
      remaining: 6,
      flags: ['unbooked'],
    },
  ],
};
const button = (name: RegExp) => page.getByRole('button', { name });
function mock(data: DepartmentReport = report, enabled = true) {
  api.mockImplementation(async (url, { params }) => {
    if (url.endsWith('.get_summary')) return { message: home };
    if (url.endsWith('.operations_options'))
      return { message: { ...options, can_review_department: enabled } };
    if (url.endsWith('.get_operations'))
      return {
        message: {
          ...params,
          timezone: zone,
          as_of: home.as_of,
          start: report.start,
          end: report.end,
          patients: 0,
          encounters: 0,
          executions: 0,
          outpatient: 0,
          inpatient: 0,
          trend: Array.from({ length: 7 }, (_, i) => ({
            date: dayjs(report.start).add(i, 'day').format('YYYY-MM-DD'),
            count: 0,
          })),
        },
      };
    if (url.endsWith('order_quality.get_board')) return { message: orders };
    if (url.endsWith('department_quality.get_board')) return { message: data };
    throw new Error('unexpected API');
  });
}
async function open() {
  await render(<WorkstationSummary variant="drawer" onOpen={vi.fn()} />);
  await page.getByText('运营看板', { exact: true }).click();
  await page.getByText('科室质控', { exact: true }).click();
}
beforeEach(async () => {
  api.mockReset();
  await page.viewport(680, 960);
});
it('shows exact denominators and reviews orders within the selected scope', async () => {
  mock();
  await open();
  await expect
    .element(button(/医嘱执行率/).getByText('40%', { exact: true }))
    .toBeVisible();
  await expect
    .element(button(/随访完成率/).getByText('66.7%', { exact: true }))
    .toBeVisible();
  await expect
    .element(button(/量表改善占比/).getByText('50%', { exact: true }))
    .toBeVisible();
  await button(/医嘱待核对/).click();
  await expect
    .element(page.getByRole('heading', { name: /医嘱异常与待办/ }))
    .toHaveFocus();
  await button(/核对临近到期/).click();
  await expect
    .element(page.getByText('RHB-A', { exact: false }).first())
    .toBeVisible();
  expect(page.getByText('RHB-B', { exact: false }).elements()).toHaveLength(0);
  expect(api.mock.calls.at(-1)?.[1].params).toEqual({ ...filter, project: '' });
  await button(/返回科室质控/).click();
  await button(/治疗师工作量/).click();
  await expect.element(page.getByText('治疗师甲')).toBeVisible();
  await page.getByPlaceholder('搜索治疗师').fill('其他');
  await expect.element(page.getByText('没有匹配的治疗师')).toBeVisible();
  await button(/终评分值变化待核对/).click();
  await expect.element(page.getByText('活动能力')).toBeVisible();
  await button(/随访逾期/).click();
  await expect.element(page.getByText('门诊结案随访')).toBeVisible();
  expect(api.mock.calls.every(([, request]) => request.method === 'GET')).toBe(
    true,
  );
});
it('keeps restricted or incomplete metrics off the total and handles a narrow screen', async () => {
  await page.viewport(390, 844);
  mock({
    ...report,
    workload: { state: 'restricted' },
    inpatient: { state: 'restricted' },
    orders: { state: 'limit' },
  });
  await open();
  await expect
    .element(button(/随访完成率/).getByText('—', { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText('超出查询范围', { exact: true }).first())
    .toBeVisible();
  await button(/治疗师工作量/).click();
  await expect.element(page.getByText(/个人工作量需绩效/)).toBeVisible();
  await button(/随访完成率/).click();
  await expect.element(page.getByText('60%', { exact: true })).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
});
it('drops the current results on a scope change and checks authorization again', async () => {
  mock();
  await open();
  await expect.element(button(/医嘱执行率/)).toBeVisible();
  api.mockRejectedValueOnce({ response: { status: 403 } });
  await page.getByText('近14天').click();
  await expect
    .element(page.getByText('当前账号无权查看该科室质控数据'))
    .toBeVisible();
  expect(button(/医嘱执行率/).elements()).toHaveLength(0);
  expect(api.mock.calls.at(-1)?.[1].params).toEqual({ ...filter, days: 14 });
});
it('never requests department data when permission is absent', async () => {
  mock(report, false);
  await render(<WorkstationSummary variant="home" onOpen={vi.fn()} />);
  await page.getByText('运营看板').click();
  await expect.element(page.getByText('治疗人数')).toBeVisible();
  expect(page.getByText('科室质控', { exact: true }).elements()).toHaveLength(
    0,
  );
  expect(
    api.mock.calls.some(([url]) =>
      url.endsWith('department_quality.get_board'),
    ),
  ).toBe(false);
});
it('rejects mismatched scopes and invalid totals and never claims completion on rounding', () => {
  expect(validReport(report, filter, zone)).toBe(true);
  expect(validReport({ ...report, department: '乙' }, filter, zone)).toBe(
    false,
  );
  expect(
    validReport(
      {
        ...report,
        inpatient: {
          state: 'ok',
          data: { completed: 2, overdue: 2, pending: 1, failed: 0 },
        },
      },
      filter,
      zone,
    ),
  ).toBe(false);
  expect(
    validReport(
      {
        ...report,
        orders: {
          state: 'ok',
          data: {
            ...tally,
            excluded: 0,
            flagged: 0,
            projects: [],
            signals: [],
          },
        },
      },
      filter,
      zone,
    ),
  ).toBe(false);
  expect(
    validReport(
      {
        ...report,
        workload: {
          state: 'restricted',
          data: stats,
        } as DepartmentReport['workload'],
      },
      filter,
      zone,
    ),
  ).toBe(false);
  expect(ratio(1, 10000)).toBe('<0.1%');
  expect(ratio(0, 0)).toBe('—');
  expect(ratio(9999, 10000)).toBe('>99.9%');
});
