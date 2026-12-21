import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import OrderEditor from './OrderEditor';
import { checkOrders, queueChecks } from './orderChecks';
import type * as S from './service';

const request = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request }));
const visit = {
  context: { key: 'pe:DEMO' },
  records: [],
  visit: {
    row: {
      kind: 'outpatient',
      patient: 'P1',
      name: 'V1',
      patient_name: '测试患者',
    },
  },
} as unknown as S.Context;
const projects = ['握力训练', '步行训练'].map((value, i) => ({
  label: value,
  value,
  search_code: i ? 'BX' : 'WL',
  category: i ? '运动' : '作业',
  duration_defaults: {
    planned_duration: 30,
    duration_min: 30,
    duration_max: 30,
  },
}));
const first: S.OrderItem = {
  kind: 'Treatment',
  therapy_type: '握力训练',
  order_item: 'YZ-1',
  start_date: '2026-12-15',
  end_date: '2026-12-21',
  sessions: 6,
  notes: '只属第一项',
};
const prior = {
  ...first,
  name: 'OLD-001',
  sessions: 4,
  order_term: 'Long Term',
  schedule: {
    period_days: 7,
    period_limit: 2,
    period_kind: 'Calendar',
    gap_minutes: 20,
    weekdays: [1, 2],
    equipment: 'Optional',
  },
};
const options = { site_now: '2026-12-15 10:00:00' };
const open = async (
  width = 1440,
  pending: S.OrderItem[] = [],
  seed?: import('./pathway').Seed,
) => {
  await page.viewport(width, 900);
  const added = vi.fn();
  const bundles = [
    { id: 'pkg', title: '组合一', projects: projects.map((p) => p.value) },
  ];
  request
    .mockReset()
    .mockImplementation(async (url: string, { params, data }) => {
      const k = url.split('.').at(-1);
      if (k === 'picker')
        return {
          message: {
            projects,
            favorites: [],
            recent: ['步行训练'],
            version: '1',
            bundles,
          },
        };
      if (k === 'preference')
        return {
          message: { favorites: [data.data.project], version: '2', bundles },
        };
      if (k === 'history') return { message: [prior] };
      if (k === 'packages')
        return { message: { available: true, bundles: [] } };
      if (k === 'get_options') return { message: options };
      if (k === 'get_review_requirement')
        return { message: { required: false } };
      if (params?.kind === 'linked_order_item')
        return {
          message: [
            {
              label: '关联医嘱',
              value: 'YZ-1',
              sessions: 6,
              order_term: 'Long Term',
            },
          ],
        };
      return { message: [] };
    });
  await render(
    <App>
      <OrderEditor
        context={visit}
        seed={seed}
        kind="Treatment"
        timezone="Asia/Shanghai"
        pending={pending}
        siteNow={options.site_now}
        disabled={false}
        onAdd={added}
        onDirty={() => {}}
        onClose={() => {}}
      />
    </App>,
  );
  return added;
};
const btn = (name: string) => page.getByRole('button', { name, exact: true });
const input = (name: string) => page.getByLabelText(name, { exact: true });
const catalog = () => page.getByRole('complementary', { name: '选择治疗项目' });
const pick = (name: string) =>
  catalog().getByText(name, { exact: true }).click();
it('matches inclusive periods, active overlapping orders with other codes and same-stage pending assessments', () => {
  const original = {
    status: 'Authorized',
    name: 'OR-1',
    order_items: [first],
  };
  expect(
    checkOrders(
      { ...first, start_date: first.end_date, order_item: 'YZ-2' },
      [],
      [original],
    ),
  ).toMatchObject([{ exact: false, pending: false }]);
  expect(checkOrders(first, [first], [])).toMatchObject([
    { exact: true, pending: true },
  ]);
  expect(
    checkOrders(
      { ...first, start_date: '2026-12-22', end_date: '2026-12-25' },
      [],
      [original],
    ),
  ).toHaveLength(0);
  expect(
    checkOrders(first, [], [{ ...original, status: 'Cancelled' }]),
  ).toHaveLength(0);
  const a: S.OrderItem = {
    kind: 'Assessment',
    template: 'ABC',
    stage: 'Initial',
    notes: '',
  };
  expect(checkOrders(a, [a])).toHaveLength(1);
  expect(checkOrders({ ...a, stage: 'Final' }, [a])).toHaveLength(0);
});
it('keeps the full projected catalogue available on narrow screens and persists stars', async () => {
  await open(390);
  await btn('项目目录').click();
  await input('搜索治疗项目').fill('WL');
  await btn('加入常用 握力训练').click();
  await pick('常用');
  await expect.element(btn('取消常用 握力训练')).toBeVisible();
  await pick('最近');
  await pick('步行训练');
  await expect.element(input('治疗项目')).toHaveValue('步行训练');
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(391);
});
it('rechecks associations and only imports the historical schedule, without dates or findings', async () => {
  await open();
  await pick('历史');
  await btn('引用项目与频次').click();
  await expect.element(input('计划次数')).toHaveValue('4');
  await expect.element(input('开始日期')).toHaveValue('');
  await expect.element(input('临床目的与注意事项')).toHaveValue('');
  await page.getByText(/频次与临床风险核对/).click();
  await expect.element(input('每周期次数上限')).toHaveValue('2');
  await expect.element(input('实际核对时间（医院时间）')).toHaveValue('');
});
it('alerts before accepting identical and overlapping pending dates and recalculates when dates move', async () => {
  await open(1440, [first]);
  await pick('握力训练');
  await btn('7 天').click();
  await expect.element(page.getByText(/待开清单中已有/)).toBeVisible();
  await expect.element(btn('加入待开清单')).toBeDisabled();
  await btn('明天').click();
  await expect.element(page.getByText(/有效期有重叠/)).toBeVisible();
  await expect.element(input('相同项目仍需新开时的临床依据')).toBeVisible();
});
it('stages a package one item at a time and clears dates, notes and risk checks for the next item', async () => {
  const added = await open();
  await pick('套餐');
  await btn('逐项带入 · 2').click();
  await expect.element(input('计划次数')).toHaveValue('6');
  await btn('7 天').click();
  await btn('每日最多 1 次').click();
  await page.getByText(/频次与临床风险核对/).click();
  await input('设备要求').click();
  await page.getByTitle('按需使用', { exact: true }).click();
  await input('核对结果').click();
  await page.getByTitle('已核对，可按要求治疗', { exact: true }).click();
  await page.getByText('已核对，无需额外处置', { exact: true }).click();
  await btn('使用当前医院时间').click();
  await input('临床目的与注意事项').fill(first.notes);
  await btn('加入并开下一项').click();
  await expect.poll(() => added.mock.calls.length).toBe(1);
  expect(added.mock.calls[0][0]).toMatchObject(first);
  expect(added.mock.calls[0][1]).toBe(true);
  await expect.element(input('治疗项目')).toHaveValue('步行训练');
  await expect.element(input('开始日期')).toHaveValue('');
  await expect.element(input('临床目的与注意事项')).toHaveValue('');
  await page.getByText(/频次与临床风险核对/).click();
  await expect
    .element(page.getByRole('radio', { name: '已核对，无需额外处置' }))
    .not.toBeChecked();
  await expect.element(input('实际核对时间（医院时间）')).toHaveValue('');
  await expect
    .element(page.getByText('选择本项核对结果', { exact: true }))
    .toBeVisible();
});
it('filters by the category tree and keeps unmatched projects out of the result list', async () => {
  await open();
  await expect
    .element(catalog().getByText('步行训练', { exact: true }))
    .toBeVisible();
  await catalog().getByText('全部分类 · 2', { exact: true }).click();
  await page.getByText('运动 · 1', { exact: true }).click();
  await expect
    .element(catalog().getByText('握力训练', { exact: true }))
    .not.toBeInTheDocument();
  await pick('步行训练');
  await expect.element(input('治疗项目')).toHaveValue('步行训练');
  await page.getByText('连续开立', { exact: true }).click();
  await expect.element(btn('加入并继续')).toBeVisible();
});
it('saves just the named project combination for the current visit and catalogue version', async () => {
  await open();
  await pick('套餐');
  await btn('新建套餐').click();
  const dialog = page.getByText('新建个人套餐', { exact: true });
  await input('套餐名称').fill('组合二');
  await input('套餐内项目').click();
  await page.getByTitle('步行训练', { exact: true }).click();
  await input('套餐名称').click();
  await btn('保存套餐').click();
  await expect
    .poll(
      () =>
        request.mock.calls.find(([url]) => url.endsWith('.preference'))?.[1]
          .data.data,
    )
    .toEqual({
      key: 'pe:DEMO',
      care_setting: 'Outpatient',
      action: 'save',
      version: '1',
      title: '组合二',
      projects: ['步行训练'],
    });
  await expect.element(dialog).not.toBeInTheDocument();
});
it('shows the latest matching assessment and checks the chosen stage before adding', async () => {
  await page.viewport(1366, 800);
  request.mockReset().mockImplementation(async (url: string, { params }) => ({
    message: url.endsWith('.get_review_requirement')
      ? { required: false }
      : params.kind === 'template'
        ? [{ label: '功能评估甲', value: 'scaleA' }]
        : [],
  }));
  const current: S.Context = {
    ...visit,
    assessment_history: [
      {
        name: 'a',
        status: 'Completed',
        assessment_template: 'scaleA',
        stage: 'Initial',
        total_score: 25,
        assessed_at: '2026-11-15',
      },
    ],
  };
  await render(
    <App>
      <OrderEditor
        context={current}
        kind="Assessment"
        timezone="Asia/Shanghai"
        pending={[
          {
            kind: 'Assessment',
            template: 'scaleA',
            stage: 'Initial',
            notes: '初评',
          },
        ]}
        siteNow={options.site_now}
        disabled={false}
        onAdd={vi.fn()}
        onDirty={() => {}}
        onClose={() => {}}
      />
    </App>,
  );
  await input('评估量表').click();
  await page.getByTitle('功能评估甲', { exact: true }).click();
  await expect.element(page.getByText(/最近一次完成.*25 分/)).toBeVisible();
  await expect.element(page.getByText(/本次清单或待复核申请/)).toBeVisible();
  await expect.element(btn('加入待开清单')).toBeDisabled();
  await page.getByText('中期评估', { exact: true }).click();
  await btn('3 天后').click();
  await expect.element(input('要求完成日期')).toHaveValue('2026-12-18');
  await expect.element(btn('加入待开清单')).toBeEnabled();
});

it('preserves a reviewed plan over catalogue defaults, including the source through risk confirmation', async () => {
  const ref = { plan: 'PV1', episode: 'E1', modified: 'v1', line: 2 };
  const added = await open(1366, [], {
    ref,
    choice: projects[0],
    care: 'Outpatient',
    title: '训练目标',
    line: {
      therapy_type: '握力训练',
      team: 'team',
      purpose: '仅本项临床目的',
      frequency: '每天一次',
      resource: '资源',
      responsible_role: 'Rehab Therapist',
      sessions: 3,
      starts_on: '2026-12-15',
      ends_on: '2026-12-21',
    },
  });
  await expect.element(input('计划次数')).toHaveValue('3');
  await expect.element(input('开始日期')).toHaveValue('2026-12-15');
  await expect
    .element(input('临床目的与注意事项'))
    .toHaveValue('仅本项临床目的');
  await page.getByText(/频次与临床风险核对/).click();
  await input('设备要求').click();
  await page.getByTitle('按需使用', { exact: true }).click();
  await input('核对结果').click();
  await page.getByTitle('已核对，可按要求治疗', { exact: true }).click();
  await page.getByText('已核对，无需额外处置', { exact: true }).click();
  await btn('使用当前医院时间').click();
  await btn('加入待开清单').click();
  await expect
    .poll(() => added.mock.calls[0]?.[0])
    .toMatchObject({
      plan_ref: ref,
      therapy_type: '握力训练',
      order_item: 'YZ-1',
      sessions: 3,
      start_date: '2026-12-15',
      end_date: '2026-12-21',
      prescription: { period_limit: 1 },
    });
});

it('carries reviewed rolling limits and non-default duration through clinical verification', async () => {
  const schedule = {
    period_kind: 'Rolling' as const,
    period_days: 7,
    period_limit: 3,
    planned_duration: 25,
  };
  const added = await open(1366, [], {
    ref: { plan: 'PV2', episode: 'E1', modified: 'v2', line: 1 },
    choice: {
      ...projects[0],
      duration_defaults: {
        duration_min: 20,
        duration_max: 40,
        planned_duration: 30,
      },
    },
    care: 'Outpatient',
    title: '已复核周期',
    line: {
      therapy_type: '握力训练',
      team: 'team',
      purpose: '临床目的',
      resource: '资源',
      responsible_role: 'Rehab Therapist',
      sessions: 3,
      starts_on: '2026-12-15',
      ends_on: '2026-12-21',
      frequency: '滚动每 7 天最多 3 次',
      schedule,
    },
  });
  await expect.element(page.getByText(/单次预约时长 25/)).toBeVisible();
  await page.getByText(/频次与临床风险核对/).click();
  await expect.element(input('每周期天数')).toBeDisabled();
  await input('设备要求').click();
  await page.getByTitle('按需使用', { exact: true }).click();
  await input('核对结果').click();
  await page.getByTitle('已核对，可按要求治疗', { exact: true }).click();
  await page.getByText('已核对，无需额外处置', { exact: true }).click();
  await btn('使用当前医院时间').click();
  await btn('加入待开清单').click();
  await expect
    .poll(() => added.mock.calls[0]?.[0])
    .toMatchObject({ prescription: schedule });
});

it('checks later lines before submission and keeps visible row numbers while editing', () => {
  const other = { ...first, order_item: 'YZ-2', start_date: first.end_date };
  const different = { ...first, therapy_type: 'other' };
  expect(queueChecks([first, different, other])).toEqual([
    null,
    null,
    { block: true, note: expect.stringContaining('待开清单第 1 项') },
  ]);
  expect(
    queueChecks([first, { ...other, overlap_reason: '不同目标' }])[1]?.block,
  ).toBe(false);
  expect(
    queueChecks([
      first,
      { ...first, notes: '仅改说明', overlap_reason: '已核对' },
    ])[1]?.block,
  ).toBe(true);
  expect(checkOrders(first, [different, other], [], 1)[0].source).toBe(
    '待开清单第 3 项',
  );
  const plan_ref = { plan: 'plan1', episode: 'ep', line: 1, modified: 'm1' };
  expect(
    queueChecks([
      { ...first, plan_ref },
      { ...different, plan_ref },
    ])[1]?.note,
  ).toContain('同一方案行');
});

it('allows adjustment drafts but blocks submission before a stop, on the same day or with a second successor', () => {
  const row = {
    name: 'O1',
    doctype: 'Rehab Order',
    status: 'Authorized',
    kind: 'Treatment',
    can_continue: true,
    modified: 'v1',
    order_items: [first],
    title: '康复',
    author: '医生',
    reviewer: '',
    can_edit: false,
    can_cancel: false,
    can_stop: true,
    can_review: false,
  } satisfies S.OrderRow;
  const next = {
    ...first,
    continuation: {
      mode: 'adjust' as const,
      source: 'O1',
      reason: '核对',
      modified: 'v1',
    },
  };
  expect(queueChecks([next], [row])[0]?.block).toBe(true);
  const stopped = {
    ...row,
    stop_at: first.start_date + ' 09:30:00',
    stop_state: 'Scheduled' as const,
  };
  expect(queueChecks([next], [stopped])[0]?.block).toBe(true);
  const later = { ...next, start_date: first.end_date };
  expect(queueChecks([later], [stopped])[0]).toBeNull();
  expect(queueChecks([later, later], [stopped])[1]?.block).toBe(true);
  expect(
    queueChecks([later], [{ ...stopped, can_continue: false }])[0]?.block,
  ).toBe(true);
  expect(queueChecks([later], [{ ...stopped, modified: 'v2' }])[0]?.block).toBe(
    true,
  );
  expect(
    queueChecks([later], [stopped, { ...stopped, name: 'X' }])[0]?.block,
  ).toBe(true);
});
