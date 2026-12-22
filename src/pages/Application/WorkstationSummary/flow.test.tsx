import dayjs from 'dayjs';
import { beforeEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  type Block,
  type FlowReport,
  keys,
  metric,
  type Stage,
  summarize,
  validFlow,
} from './flowModel';
import WorkstationSummary from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const filter = { company: '机构甲', department: '康复科', days: 7 as const };
const end = '2026-12-21',
  timezone = 'Asia/Shanghai',
  as_of = end + ' 15:22';
function report(days = 7): FlowReport {
  const start = dayjs(end)
    .subtract(days - 1, 'day')
    .format('YYYY-MM-DD');
  const stages = Object.fromEntries(
    keys.map((k) => [
      k,
      {
        state: 'ok',
        data: Array.from({ length: days }, (_, i) => ({
          date: dayjs(start).add(i, 'day').format('YYYY-MM-DD'),
          counts: Object.fromEntries(
            metric(k).buckets.map(([key]) => [key, 0]),
          ),
        })),
      },
    ]),
  ) as Record<Stage, Block>;
  if (stages.orders.state === 'ok') {
    stages.orders.data[0].counts.unassigned = 3;
    stages.orders.data[days - 1].counts.assigned = 8;
  }
  if (stages.booking.state === 'ok')
    Object.assign(stages.booking.data[0].counts, {
      cancelled: 2,
      completed: 6,
      overdue: 1,
      upcoming: 5,
    });
  stages.billing = { state: 'restricted' };
  return { ...filter, start, end, as_of, timezone, stages };
}
async function open(read: (days: number) => unknown = report, wide = true) {
  const go = vi.fn();
  api.mockImplementation(async (url, { method, params }) => {
    expect(method).toBe('GET');
    if (url.endsWith('.get_summary'))
      return {
        message: {
          jobs: ['康复科负责人'],
          as_of,
          timezone,
          checks: [],
          cards: [
            { key: 'dispatch', count: 2, state: 'ok', item_id: 'to-desk' },
          ],
          can_view_operations: true,
        },
      };
    if (url.endsWith('.operations_options'))
      return {
        message: {
          companies: [filter.company],
          departments: [filter.department],
          today: end,
          timezone,
          can_review_department: true,
        },
      };
    if (url.endsWith('.get_operations')) return { message: {} };
    if (url.endsWith('department_quality.get_flow'))
      return { message: await read(params.days) };
    throw Error('unexpected request');
  });
  await render(
    <WorkstationSummary variant={wide ? 'home' : 'drawer'} onOpen={go} />,
  );
  await page.getByText('运营看板', { exact: true }).click();
  await page.getByText('全流程质控', { exact: true }).click();
  return go;
}
beforeEach(async () => {
  api.mockReset();
  await page.viewport(1250, 900);
});
const btn = (name: string | RegExp) => page.getByRole('button', { name });
it('validates the exact department, daily bins, disjoint categories and restricted response', () => {
  const data = report();
  expect(validFlow(data, filter, timezone)).toBe(true);
  expect(validFlow(data, { ...filter, department: '其他' }, timezone)).toBe(
    false,
  );
  expect(validFlow(data, filter, 'UTC')).toBe(false);
  const part = data.stages.booking;
  if (part.state !== 'ok') throw Error('fixture');
  expect(summarize('booking', part.data)).toMatchObject({
    total: 14,
    done: 6,
    check: 1,
    other: 7,
  });
  part.data[0].counts.overdue = -1;
  expect(validFlow(data, filter, timezone)).toBe(false);
  part.data[0].counts.overdue = 1;
  part.data[0].date = end;
  expect(validFlow(data, filter, timezone)).toBe(false);
  const damaged = report();
  Object.assign(damaged.stages.billing, { data: [] });
  expect(validFlow(damaged, filter, timezone)).toBe(false);
});
it('shows checkable stages and only sends an authorized queue route on deliberate handoff', async () => {
  const go = await open();
  await expect
    .element(page.getByText('2 项待核对', { exact: true }))
    .toBeVisible();
  await expect.element(btn('打开待分派工作入口')).toBeVisible();
  await btn(/2026-12-21，共 8/).click();
  expect(btn('打开待分派工作入口').elements()).toHaveLength(0);
  await btn('查看全期').click();
  await btn(/治疗收费与结算/).click();
  await expect
    .element(page.getByText('请核对该环节的来源单据、字段与岗位权限。'))
    .toBeVisible();
  await page.getByRole('switch', { name: '只看待核对' }).click();
  expect(btn(/治疗收费与结算/).elements()).toHaveLength(0);
  await btn(/治疗任务/).click();
  await expect
    .element(btn(/2026-12-15，共 14，已核实 6，待核对 1，其他 7/))
    .toBeVisible();
  expect(btn(/工作入口/).elements()).toHaveLength(0);
  await btn(/医嘱分派与预约/).click();
  expect(go).not.toHaveBeenCalled();
  await btn('打开待分派工作入口').click();
  expect(go).toHaveBeenCalledExactlyOnceWith('to-desk', 'dispatch');
});
it('rejects mismatched scopes and recovers on retry without carrying old counts', async () => {
  let bad = true;
  await open(() => (bad ? { ...report(), department: '其他' } : report()));
  await expect.element(page.getByText('暂时无法核对全流程数据')).toBeVisible();
  expect(page.getByText('2 项待核对').elements()).toHaveLength(0);
  bad = false;
  await btn('重新查询').click();
  await expect.element(page.getByText('2 项待核对')).toBeVisible();
  await page.getByText('近14天', { exact: true }).click();
  await expect.element(page.getByText('暂时无法核对全流程数据')).toBeVisible();
});
it.each([680, 390, 320])(
  'keeps all periods and stages available at %i px',
  async (width) => {
    await page.viewport(width, 880);
    await open(report, false);
    await expect.element(page.getByText('2 项待核对')).toBeVisible();
    if (width < 576) {
      // The virtual list opens at the first flagged stage, not necessarily at the top.
      await page.getByLabelText('选择业务环节').click();
      await expect.element(page.getByText(/到诊签到 · 无记录/)).toBeVisible();
      await userEvent.keyboard('{ArrowUp}{ArrowUp}');
      await page.getByText(/初期评定 · 无记录/).click();
    } else await btn(/初期评定/).click();
    await expect.element(page.getByText('所选期间暂无可见记录')).toBeVisible();
    await page.getByText('近30天', { exact: true }).click();
    await expect.element(btn(/2026-11-22，共 3/)).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      window.innerWidth + 1,
    );
  },
);
