import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ApplicationBody from '../ApplicationBody';
import ClinicalPathway from './ClinicalPathway';
import type { ListedOrder } from './OrderTables';
import type { Pathway } from './pathway';
import { comparePlans } from './planChanges';
import type { Context } from './service';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const bound = { key: 'pe:test', patient: 'person' };
const draft = {
  starts_on: '2026-12-01',
  ends_on: '2026-12-31',
  review_on: '2026-12-15',
};
const plan = {
  name: 'plan1',
  status: 'Effective',
  can_revise: true,
  title: '隔离康复方案',
  modified: 'm1',
  revision: 1,
  content: {
    ...draft,
    title: '隔离康复方案',
    goals: ['g'],
    items: [
      {
        ...draft,
        therapy_type: 'test',
        team: 'group',
        purpose: '核对',
        sessions: 6,
        resource: '测试',
        frequency: '每日',
        responsible_role: 'Rehab Therapist',
      },
    ],
  },
};
const snapshot = {
  ...bound,
  now: '2026-12-15 10:00:00',
  focus: 'ep',
  episodes: [{ name: 'ep', title: '隔离疗程', status: 'Active' }],
  teams: [{ value: 'group', label: '测试团队' }],
  goals: [{ name: 'g', title: '目标一', target: '测试', modified: 'm3' }],
  plans: [plan],
  reports: [
    {
      name: 'report',
      stage: 'Interim',
      status: 'Completed',
      total_score: 0,
      assessment_template: '中期量表',
    },
  ],
  orders: [],
  closure: { summaries: [], assessments: [] },
  editable: true,
};
const reviewResult = {
  ...bound,
  episode: 'ep',
  assessment: 'report',
  comparison: {
    title: '中期量表',
    direction: 'HigherWorse',
    fingerprint: 'b8c5d6edf023',
    current: { at: '2026-12-15 09:00:00', name: 'report', score: 0 },
    baseline: { at: '2026-12-01 08:00:00', name: 'first', score: 6 },
    previous: { at: '2026-12-08 08:00:00', name: 'other', score: 2 },
  },
  goals: [{ name: 'g', modified: 'm3', restricted: false, reading: null }],
};
const withReview = {
  interim: {
    nodes: [
      {
        plan: 'plan1',
        day: '2026-12-15',
        remaining: 0,
        lines: [0, 1],
        candidate: 'report',
      },
    ],
    reports: ['report'],
    pending: [],
  },
  closure: { summaries: [], assessments: ['report'] },
  reports: [{ ...snapshot.reports[0], assessed_at: '2026-12-15 09:00:00' }],
};
const readReview = vi.fn();
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const step = (name: string) =>
  page
    .getByRole('navigation', { name: '诊疗进程' })
    .getByText(name, { exact: true });
const change = vi.fn(),
  jump = vi.fn(),
  refresh = vi.fn(),
  assess = vi.fn(),
  trace = vi.fn();
async function start(overrides: Record<string, unknown> = {}, edit = true) {
  await page.viewport(1366, 820);
  vi.clearAllMocks();
  const context = {
    context: bound,
    can_open: true,
    visit: {
      row: {
        ...bound,
        kind: 'outpatient',
        modified: 'visit1',
        name: 'test',
        patient_name: '测试甲',
        can_complete: edit,
        completion_blocker: edit ? undefined : '需要接诊提交权限',
        docstatus: 0,
      },
    },
  } as Context;
  const order = {
    name: 'o',
    title: '跟踪项目',
    kind: 'Treatment',
    status: 'Authorized',
    items: [],
    doctype: 'Rehab Order',
    modified: '1',
    author: 'first',
    reviewer: 'second',
    can_edit: false,
    can_review: false,
    can_stop: true,
    can_cancel: false,
  } satisfies ListedOrder;
  api.mockImplementation(async (url, config) => {
    const method = url.split('.').at(-1);
    if (method === 'workspace')
      return { message: { ...snapshot, ...overrides } };
    if (url.endsWith('interim_review.view'))
      return { message: (await readReview(config.params)) ?? reviewResult };
    if (method === 'tracking') return { message: trace() };
    if (method === 'picker')
      return {
        message: {
          projects: [
            {
              value: 'test',
              label: '测试项目',
              duration_defaults: {
                planned_duration: 30,
                duration_min: 20,
                duration_max: 40,
              },
              execution_role: 'Rehab Therapist',
            },
          ],
        },
      };
    return {
      message: await change(method, config.data?.data || config.params),
    };
  });
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <ApplicationBody appName="rehab">
          <ClinicalPathway
            context={context}
            orders={[order]}
            pending={false}
            locked={false}
            selectEpisode={vi.fn()}
            onGoals={vi.fn()}
            onJump={jump}
            onActivity={vi.fn()}
            onAssess={assess}
            onRefresh={refresh}
            onOpen={vi.fn()}
          />
        </ApplicationBody>
      </App>
    </ConfigProvider>,
  );
}
it('preselects an assessment stage without issuing an order', async () => {
  await start();
  await step('终期评估').click();
  await button('开立终期评估').click();
  expect(jump).toHaveBeenCalledWith('Final', undefined);
  expect(change).not.toHaveBeenCalled();
});
it('retains zero scores and opens the exact interim assessment', async () => {
  await start();
  await step('中期评估').click();
  await expect.element(page.getByText(/0 分/)).toBeVisible();
  await button('查看评估结果').click();
  expect(assess).toHaveBeenCalledWith('report');
});
it('shows only the linked initial problem and its diagnosis on each treatment item', async () => {
  const initial = {
    rehab_diagnosis: '隔离诊断',
    diagnosis_code: 'QA-01',
    title: '功能问题甲',
    severity: '轻度',
    scale: '初评量表甲',
    score: 0,
    date: '2026-12-12 10:00:00',
    number: 'QA-V1',
  };
  await start({
    goals: [
      {
        ...snapshot.goals[0],
        initial_problem: initial,
        baseline_observation: '基线甲',
      },
      {
        ...snapshot.goals[0],
        name: 'g2',
        title: '第二目标',
        initial_problem: { ...initial, rehab_diagnosis: '未引用诊断' },
      },
    ],
    plans: [
      {
        ...plan,
        content: {
          ...plan.content,
          items: [{ ...plan.content.items[0], goal_ids: ['g'] }],
        },
      },
    ],
  });
  await step('治疗方案').click();
  await page.getByText(/隔离诊断（QA-01） · 功能问题甲 · 轻度/).click();
  await expect
    .element(page.getByText(/初评量表甲 0 分 · 2026-12-12 · QA-V1/))
    .toBeVisible();
  await expect.element(page.getByText(/基线甲/)).toBeVisible();
  await expect.element(page.getByText(/未引用诊断/)).not.toBeInTheDocument();
  await button('调整方案').click();
  await expect
    .element(page.getByText(/隔离诊断（QA-01） · 功能问题甲 · 轻度/))
    .toBeVisible();
});
it('does not display inaccessible goal ids on a saved item', async () => {
  await start({
    goals: [],
    plans: [
      {
        ...plan,
        content: {
          ...plan.content,
          items: [{ ...plan.content.items[0], goal_ids: ['restricted-123'] }],
        },
      },
    ],
  });
  await step('治疗方案').click();
  await expect.element(page.getByText('目标不可见，请核对权限')).toBeVisible();
  await expect
    .element(page.getByText(/restricted-123/))
    .not.toBeInTheDocument();
});
it('saves revision against the correct encounter, original plan and version with intact items', async () => {
  change.mockResolvedValueOnce({ name: 'new' });
  await start();
  await step('治疗方案').click();
  await expect.element(page.getByText('原方案未逐项指定目标')).toBeVisible();
  await button('调整方案').click();
  await page.getByLabelText('方案调整原因').fill('中期调整');
  await button('预览调整').click();
  await expect.element(page.getByText('调整预览 · 尚未保存')).toBeVisible();
  await button('返回编辑').click();
  expect(change).not.toHaveBeenCalled();
  await expect
    .element(page.getByLabelText('方案调整原因'))
    .toHaveValue('中期调整');
  await button('保存方案草稿').click();
  await expect.poll(() => change.mock.calls.length, { timeout: 3000 }).toBe(1);
  expect(change.mock.calls[0][1]).toMatchObject({
    ...bound,
    episode: 'ep',
    action: 'plan_save',
    previous: 'plan1',
    modified: 'm1',
    plan: { ...plan.content, reason: '中期调整' },
  });
});
it('reloads the effective plan and passes the version and line to the order form', async () => {
  await start();
  await step('治疗方案').click();
  await button('按项目开医嘱').click();
  await expect.poll(() => jump.mock.calls.length).toBe(1);
  expect(jump.mock.calls[0][0]).toBe('Treatment');
  expect(jump.mock.calls[0][1].choice.value).toBe('test');
  expect(change).not.toHaveBeenCalled();
});
it('asks for the native permission without exposing a submit button', async () => {
  await start({}, false);
  await step('接诊随访').click();
  await expect.element(page.getByText('需要接诊提交权限')).toBeVisible();
  expect(button('预览完成接诊').elements()).toHaveLength(0);
});
it('uses native preview, explicit confirmation and recovers the same request after a dropped reply', async () => {
  change
    .mockResolvedValueOnce({ token: 't1', notice: '核对接诊' })
    .mockRejectedValueOnce(Error('network'))
    .mockResolvedValueOnce({ key: bound.key });
  await start();
  await step('接诊随访').click();
  await page.getByLabelText('完成说明').fill('验收');
  await button('预览完成接诊').click();
  await expect.element(page.getByText('核对接诊')).toBeVisible();
  expect(change.mock.calls[0][1]).toMatchObject({
    key: bound.key,
    action: 'complete',
    reason: '验收',
    modified: 'visit1',
  });
  await button('确认完成接诊').click();
  await expect.poll(() => refresh.mock.calls.length).toBe(1);
  expect(change.mock.calls.slice(1)).toEqual([
    ['confirm_complete', { token: 't1' }],
    ['get_receipt', { request_id: change.mock.calls[0][1].request_id }],
  ]);
});
it('rejects a tracking response from a different patient and does not infer an empty schedule', async () => {
  trace.mockReturnValueOnce({
    ...bound,
    patient: 'wrong',
    name: 'o',
    tasks: [{ name: 'other-patient' }],
  });
  await start();
  await step('执行跟踪').click();
  await expect
    .element(page.getByRole('button', { name: /重\s*试/ }))
    .toBeVisible();
  expect(page.getByText('other-patient').elements()).toHaveLength(0);
});
it('renders a bound prescriber summary without requesting restricted detail', async () => {
  trace.mockReturnValueOnce({
    ...bound,
    name: 'o',
    assignments: null,
    tasks: null,
    sessions: null,
    summary: {
      assignment: '已分派',
      booked: 2,
      overdue: 1,
      submitted: 1,
      next_start: '2026-12-25 10:30:00',
    },
  });
  await start({
    orders: [{ name: 'o', episode: 'ep', plans: [] }],
    plan_rights: [],
  });
  await expect.element(page.getByText('1 项待生成执行计划')).toBeVisible();
  await step('执行跟踪').click();
  await expect
    .element(page.getByText('待生成执行计划', { exact: true }))
    .toBeVisible();
  for (const value of [
    '已分派',
    '已预约 2 次',
    '1 次已过预约时段，待核对',
    '下次预约 2026-12-25 10:30',
    '已提交 1 次',
  ]) {
    await expect.element(page.getByText(value, { exact: true })).toBeVisible();
  }
  expect(page.getByText(/相关记录暂不可读取/).elements()).toHaveLength(0);
});
it('distinguishes an unreadable section from visible appointment and execution records', async () => {
  trace.mockReturnValueOnce({
    ...bound,
    name: 'o',
    assignments: null,
    tasks: [
      {
        name: 'T1',
        starts: '2026-12-15 11:00',
        ends: '2026-12-15 11:30',
        therapist: '测试治疗师',
        status: 'Scheduled',
      },
    ],
    sessions: [{ name: 'S1', title: '已提交示例', body: '记录内容' }],
  });
  await start();
  await step('执行跟踪').click();
  await expect.element(page.getByText(/相关记录暂不可读取/)).toBeVisible();
  await expect.element(page.getByText(/测试治疗师/)).toBeVisible();
  await expect.element(page.getByText('已提交示例')).toBeVisible();
});
it('confirms hospital time with Enter and saves a goal only from the save button', async () => {
  change.mockResolvedValueOnce({ name: 'g' });
  await start(withReview);
  await step('中期评估').click();
  await button('评价目标').click();
  await page.getByLabelText('达成情况').click();
  await page.getByTitle('部分达成', { exact: true }).click();
  await page.getByLabelText('实际评价发现').fill('隔离发现');
  await page.getByLabelText('未完全达成原因').fill('隔离原因');
  await page.getByLabelText('后续建议').fill('隔离建议');
  const observed = page.getByLabelText('实际评价时间（医院时间）');
  const save = button('保存目标评价').element() as HTMLButtonElement;
  const activation = vi.fn();
  save.addEventListener('click', activation);
  await observed.fill('2026-12-15 09:55:13');
  await userEvent.keyboard('{Enter}');
  await expect.element(observed).toHaveValue('2026-12-15 09:55:13');
  expect(activation).not.toHaveBeenCalled();
  expect(change).not.toHaveBeenCalled();
  save.focus();
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => change.mock.calls.length, { timeout: 3000 }).toBe(1);
  expect(activation).toHaveBeenCalledTimes(1);
  expect(change.mock.calls[0][1]).toMatchObject({
    ...bound,
    episode: 'ep',
    name: 'g',
    modified: 'm3',
    action: 'goal_evaluate',
    evaluation: {
      outcome: 'Partially Achieved',
      assessment: 'report',
      observed_at: '2026-12-15 09:55:13',
      observation: '隔离发现',
      reason: '隔离原因',
      recommendations: '隔离建议',
    },
  });
});
it('distinguishes a submitted final result from association and routes to the current course for closure checks', async () => {
  await start({
    reports: [{ stage: 'Final', status: 'Completed', name: 'end' }],
  });
  await step('小结结案').click();
  await expect.element(page.getByText(/已完成，待核对关联/)).toBeVisible();
  await button('关联与对照评估').click();
  expect(jump).toHaveBeenCalledWith('compare', undefined);
  expect(change).not.toHaveBeenCalled();
});
it('requires a new impact check and reviewer when resubmitting a revision', async () => {
  change.mockImplementation(async (method) =>
    method === 'impact'
      ? { token: 't', modified: 'm1', notice: '已核对原方案' }
      : method === 'reviewers'
        ? [{ label: '复核医师乙', value: 'second' }]
        : { name: 'plan1' },
  );
  await start({
    plans: [{ ...plan, status: 'Draft', editable: true, previous: 'old' }],
  });
  await step('治疗方案').click();
  await button('核对送审').click();
  await expect.element(page.getByText('已核对原方案')).toBeVisible();
  await page.getByLabelText('独立复核医师').click();
  await page.getByTitle('复核医师乙', { exact: true }).click();
  await button('已核对影响并送审').click();
  await expect
    .poll(() => change.mock.calls.find((r) => r[0] === 'change')?.[1])
    .toMatchObject({
      ...bound,
      name: 'plan1',
      action: 'plan_submit',
      token: 't',
      reviewer: 'second',
      modified: 'm1',
    });
});
it('only binds an open outpatient reassessment after explicit confirmation', async () => {
  change.mockResolvedValueOnce({ name: 'link', episode: 'ep' });
  await start({
    reports: [
      {
        stage: 'Final',
        status: 'Assigned',
        assessment_template: '运动功能量表',
        name: 'a3',
      },
    ],
  });
  await step('终期评估').click();
  await button('关联当前疗程').click();
  expect(change).not.toHaveBeenCalled();
  await button('确认关联').click();
  await expect.poll(() => change.mock.calls.length).toBe(1);
  expect(change.mock.calls[0]).toMatchObject([
    'link_reassessment',
    { ...bound, episode: 'ep', name: 'a3', confirmed: true },
  ]);
});

it('requires acknowledgement of unverified clinical sections before encounter completion', async () => {
  change
    .mockResolvedValueOnce({
      token: 'c1',
      notice: '确认前核对',
      checks: {
        phase: '复诊',
        drafts: 0,
        completed: 1,
        blocked: '',
        ack_required: true,
        review: ['处理意见'],
      },
    })
    .mockResolvedValueOnce({ key: bound.key });
  await start();
  await step('接诊随访').click();
  await page.getByLabelText('完成说明').fill('病历已在院内核实');
  await button('预览完成接诊').click();
  await expect.element(button('确认完成接诊')).toBeDisabled();
  await page.getByRole('checkbox', { name: /已核对本次病历/ }).click();
  await button('确认完成接诊').click();
  await expect
    .poll(() => change.mock.calls.at(-1))
    .toEqual(['confirm_complete', { token: 'c1', chart_checked: true }]);
});

it('passes stable one-based row ids for a sequential plan, skipping rows that already have an order', async () => {
  await start({
    plans: [
      {
        ...plan,
        content: {
          ...plan.content,
          items: [
            plan.content.items[0],
            {
              ...plan.content.items[0],
              linked: { name: 'old', status: 'Authorized' },
            },
            { ...plan.content.items[0], purpose: '第三项' },
          ],
        },
      },
    ],
  });
  await step('治疗方案').click();
  await button('批量开立 · 2 项').click();
  await expect.poll(() => jump.mock.calls.length).toBe(1);
  expect(jump.mock.calls[0][1]).toMatchObject({
    ref: { plan: 'plan1', modified: 'm1', episode: 'ep', line: 1 },
    rest: [{ ref: { line: 3 }, line: { purpose: '第三项' } }],
  });
});
it('shows linked orders and appointments before a plan-only pause', async () => {
  change.mockImplementation(async (method) =>
    method === 'preview'
      ? {
          token: 'verified-impact',
          orders: [
            { restricted: true },
            { restricted: true },
            {
              name: 'R1',
              status: 'Authorized',
              tasks: [
                {
                  name: 'A1',
                  starts: '2026-12-15 09:30:00',
                  ends: '2026-12-15 10:00:00',
                  status: 'Scheduled',
                },
              ],
            },
          ],
        }
      : { name: 'plan1', status: 'Suspended' },
  );
  await start({ plans: [{ ...plan, own: true }] });
  await step('治疗方案').click();
  await button('暂停方案').click();
  await expect.element(page.getByText(/2026-12-15 09:30/)).toBeVisible();
  await expect.element(page.getByText('预约任务 A1')).toBeVisible();
  await expect.element(page.getByText(/有医嘱未获读取授权/)).toBeVisible();
  await expect
    .element(page.getByText(/已下达医嘱和预约不会自动改变/))
    .toBeVisible();
  await expect.element(button('确认暂停方案')).toBeDisabled();
  await page.getByLabelText('办理依据').fill('核对后暂停');
  await page.getByRole('checkbox', { name: /已核对当前方案/ }).click();
  await button('确认暂停方案').click();
  await expect
    .poll(() => change.mock.calls.find(([m]) => m === 'transition')?.[1])
    .toMatchObject({
      action: 'pause',
      note: '核对后暂停',
      modified: 'm1',
      confirmed: true,
      token: 'verified-impact',
    });
});
it('offers recovery but blocks prescribing from suspended plans', async () => {
  await start({ plans: [{ ...plan, own: true, status: 'Suspended' }] });
  await step('治疗方案').click();
  await expect.element(button('恢复方案')).toBeVisible();
  expect(button('按项目开医嘱').query()).toBeNull();
});

it('can pause during a revision but cannot finalize the current version', async () => {
  await start({
    plans: [
      { ...plan, own: true },
      {
        ...plan,
        name: 'revised',
        status: 'Pending Review',
        revision: 2,
        previous: plan.name,
      },
    ],
  });
  await step('治疗方案').click();
  await expect.element(button('暂停方案')).toBeEnabled();
  await expect.element(button('完成方案')).toBeDisabled();
  await expect.element(button('终止方案')).toBeDisabled();
});

it('keeps mapped goals and omits derived order status when revising', async () => {
  change.mockResolvedValueOnce({ name: 'adjusted' });
  const item = {
    ...plan.content.items[0],
    goal_ids: ['g'],
    linked: { name: 'auth', status: 'Authorized' },
  };
  await start({
    plans: [{ ...plan, content: { ...plan.content, items: [item] } }],
  });
  await step('治疗方案').click();
  await button('调整方案').click();
  await expect.element(page.getByText(/原方案已有医嘱/)).toBeVisible();
  await page.getByLabelText('方案调整原因').fill('已核对在执行医嘱');
  await button('保存方案草稿').click();
  await expect.poll(() => change.mock.calls.length).toBe(1);
  const submitted = change.mock.calls[0][1].plan.items[0];
  expect(submitted.goal_ids).toEqual(['g']);
  expect(submitted).not.toHaveProperty('linked');
});
it('explains why an expired row cannot open the treatment editor', async () => {
  await start({ now: '2027-01-01 09:30:00' });
  await step('治疗方案').click();
  await expect.element(page.getByText(/项目已到期/)).toBeVisible();
  expect(button('按项目开医嘱').query()).toBeNull();
});

const scheduled = {
  period_kind: 'Rolling',
  period_days: 7,
  period_limit: 3,
  planned_duration: 25,
};
const samplePreset = {
  id: 'tid',
  title: '功能训练安排',
  version: 2,
  scope: 'department',
  author: '医师乙',
  own: false,
  status: 'active',
  body: {
    span: 14,
    review_day: 7,
    items: [
      {
        therapy_type: 'test',
        first: 1,
        last: 14,
        review_day: 10,
        sessions: 6,
        schedule: scheduled,
      },
    ],
  },
};
it('applies a relative schedule, collects no patient fields and persists an individualized plan', async () => {
  change.mockImplementation(async (method) =>
    method === 'listing'
      ? { department: '康复科', rows: [samplePreset] }
      : { id: 'new', name: 'new' },
  );
  await start({ plans: [] });
  await step('治疗方案').click();
  await button('制定方案').click();
  await button('方案模板库').click();
  await button('套用到方案').click();
  await expect
    .element(page.getByText(/来源模板 · 功能训练安排 V2/))
    .toBeVisible();
  await expect
    .element(page.getByLabelText('结束日期', { exact: true }))
    .toHaveValue('2026-12-28');
  await expect
    .element(page.getByLabelText('项目复评'))
    .toHaveValue('2026-12-24');
  await expect
    .element(page.getByLabelText('单次时长（分钟）'))
    .toHaveValue('25');
  await page.getByLabelText('临床目的').fill('本次评定目标对应训练');
  await page.getByLabelText('资源与资质要求').fill('按本次评定的资源要求执行');
  await button('另存为模板').click();
  await page.getByLabelText('模板名称').fill('个人训练安排');
  await button('保存个人模板').click();
  await expect
    .poll(() => change.mock.calls.find(([, v]) => v?.action === 'save')?.[1])
    .toMatchObject({
      key: bound.key,
      title: '个人训练安排',
      scope: 'personal',
      body: samplePreset.body,
    });
  const saved = change.mock.calls.find(([, v]) => v?.action === 'save')?.[1];
  expect(saved.body).toEqual(samplePreset.body);
  await button('保存方案草稿').click();
  await expect
    .poll(
      () => change.mock.calls.find(([, v]) => v?.action === 'plan_save')?.[1],
    )
    .toMatchObject({
      preset: { id: 'tid', version: 2 },
      plan: {
        goals: ['g'],
        review_on: '2026-12-21',
        items: [
          {
            schedule: scheduled,
            goal_ids: ['g'],
            purpose: '本次评定目标对应训练',
            ends_on: '2026-12-28',
            frequency: '滚动每 7 天最多 3 次',
          },
        ],
      },
    });
});
it('sends a department decision only with a review note and the selected version', async () => {
  change.mockImplementation(async (method) =>
    method === 'listing'
      ? {
          department: '康复科',
          rows: [{ ...samplePreset, reviewable: true, status: 'pending' }],
        }
      : { id: 'tid' },
  );
  await start();
  await step('治疗方案').click();
  await button('方案模板库').click();
  await expect.element(button('复核并发布')).toBeDisabled();
  expect(button('套用到方案').query()).toBeNull();
  await page.getByLabelText('模板复核意见').fill('已核对');
  await button('复核并发布').click();
  await expect
    .poll(() => change.mock.calls.find(([, v]) => v?.action === 'approve')?.[1])
    .toMatchObject({
      ref: { id: 'tid', version: 2 },
      note: '已核对',
    });
});
it('loads project duration, supports a frequency shortcut and warns about capacity', async () => {
  await start({
    plans: [],
    episodes: [
      {
        ...snapshot.episodes[0],
        starts_on: draft.starts_on,
        ends_on: '2026-12-07',
      },
    ],
  });
  await step('治疗方案').click();
  await button('制定方案').click();
  await page.getByLabelText('治疗项目', { exact: true }).click();
  await page.getByTitle('测试项目', { exact: true }).click();
  await expect
    .element(page.getByLabelText('单次时长（分钟）'))
    .toHaveValue('30');
  await page.getByLabelText('计划次数').fill('5');
  const limit = page.getByLabelText('每周期次数上限');
  await limit.fill('1');
  await limit.fill('');
  const requiredWarning = page.getByText('请填写此项', { exact: true });
  await expect.element(requiredWarning).toBeVisible();
  await button('每7天最多3次').click();
  await expect.element(requiredWarning).not.toBeInTheDocument();
  await expect.element(page.getByText(/计划次数超过周期上限/)).toBeVisible();
  await button('每7天最多5次').click();
  await expect.element(page.getByLabelText('每周期次数上限')).toHaveValue('5');
  await expect
    .element(page.getByText(/计划次数超过周期上限/))
    .not.toBeInTheDocument();
});

it('launches a favorite template directly from the course, keeping previews inside course dates', async () => {
  change.mockImplementation(async () => ({
    department: '康复科',
    rows: [{ ...samplePreset, favorite: true }],
  }));
  await start({
    plans: [],
    episodes: [
      {
        ...snapshot.episodes[0],
        starts_on: '2026-12-02',
        ends_on: '2026-12-20',
      },
    ],
  });
  await step('治疗方案').click();
  await button('方案模板库').click();
  await page.getByText('常用', { exact: true }).click();
  await expect.element(button('取消常用')).toBeVisible();
  await button('套用到方案').click();
  await expect
    .element(page.getByLabelText('开始日期', { exact: true }))
    .toHaveValue('2026-12-02');
  await expect
    .element(page.getByLabelText('结束日期', { exact: true }))
    .toHaveValue('2026-12-15');
  await expect.element(page.getByLabelText('临床目的')).toHaveValue('');
  await expect.element(page.getByLabelText('每周期天数')).toHaveValue('7');
});
it('does not truncate a template at the course boundary', async () => {
  change.mockImplementation(async () => ({ rows: [samplePreset] }));
  await start({
    plans: [],
    episodes: [
      {
        ...snapshot.episodes[0],
        starts_on: '2026-12-02',
        ends_on: '2026-12-10',
      },
    ],
  });
  await step('治疗方案').click();
  await button('方案模板库').click();
  await expect.element(button('套用到方案')).toBeDisabled();
  await expect.element(page.getByText(/安排超出当前疗程/)).toBeVisible();
});

const ledger = {
  ...bound,
  name: plan.name,
  episode: 'ep',
  modified: 'm1',
  now: snapshot.now,
  rows: [
    {
      line: 1,
      project: 'test',
      order: 'RHB-1',
      status: 'Authorized',
      stage: 'Scheduled',
      state: 'tracked',
      sessions: 6,
      ends_on: '2026-12-31',
      progress: {
        booked: 2,
        reserved: 2,
        completed: 3,
        planned: 6,
        remaining: 1,
      },
    },
  ],
};
it('separates booked and outstanding sessions and opens only the selected order', async () => {
  change.mockResolvedValueOnce(ledger);
  trace.mockReturnValueOnce({
    ...bound,
    name: 'RHB-1',
    assignments: [],
    sessions: [],
    tasks: [],
  });
  await start();
  await step('治疗方案').click();
  await button('查看执行进度').click();
  await expect.element(page.getByText('50%', { exact: true })).toBeVisible();
  await expect.element(page.getByText(/^已预约未完成\s*2$/)).toBeVisible();
  await expect.element(page.getByText(/^剩余未执行\s*3$/)).toBeVisible();
  await button('明细').click();
  await expect.element(page.getByText('预约与治疗任务')).toBeVisible();
});
it('prevents hidden sessions from becoming false zeros or percentages', async () => {
  change.mockResolvedValueOnce({
    ...ledger,
    rows: [{ ...ledger.rows[0], progress: undefined, state: 'incomplete' }],
  });
  await start();
  await step('治疗方案').click();
  await button('查看执行进度').click();
  await expect.element(page.getByText('部分次数待核对')).toBeVisible();
  expect(page.getByText('0%', { exact: true }).query()).toBeNull();
});
it('discards plan tracking data for another patient', async () => {
  change.mockResolvedValueOnce({ ...ledger, patient: 'wrong' });
  await start();
  await step('治疗方案').click();
  await button('查看执行进度').click();
  await expect.element(page.getByText(/请刷新治疗方案/)).toBeVisible();
  expect(page.getByText('RHB-1', { exact: true }).query()).toBeNull();
});

it('keeps confirmed appointment counts visible when execution is unavailable', async () => {
  change.mockResolvedValueOnce({
    ...ledger,
    rows: [
      {
        ...ledger.rows[0],
        progress: undefined,
        booked: 2,
        state: 'incomplete',
      },
    ],
  });
  await start();
  await step('治疗方案').click();
  await button('查看执行进度').click();
  await expect
    .element(page.getByText(/预约可见，治疗记录待核对/))
    .toBeVisible();
  await expect.element(page.getByText(/^已预约未完成\s*2$/)).toBeVisible();
  await expect.element(page.getByText(/^剩余未执行\s*—$/)).toBeVisible();
});
it('does not double count an order reused on two project lines', async () => {
  change.mockResolvedValueOnce({
    ...ledger,
    rows: [1, 2].map((n) => ({
      ...ledger.rows[0],
      line: n,
      progress: undefined,
      state: 'shared',
    })),
  });
  await start();
  await step('治疗方案').click();
  await button('查看执行进度').click();
  await expect.element(page.getByText(/^可见已下达医嘱\s*1 条$/)).toBeVisible();
  await expect.element(page.getByText(/^已执行\s*—$/)).toBeVisible();
});

const proposed = {
  ...plan,
  name: 'plan2',
  previous: plan.name,
  revision: 2,
  modified: 'm2',
  status: 'Pending Review',
  reviewable: true,
  can_revise: false,
  content: {
    ...plan.content,
    review_on: '2026-12-22',
    reason: '根据中期评估调整本阶段训练安排',
    items: [
      {
        ...plan.content.items[0],
        sessions: 8,
        frequency: '每周三次',
        resource: '训练室 B',
      },
    ],
  },
};
const pair = {
  ...bound,
  episode: 'ep',
  before: plan,
  after: proposed,
  now: '2026-12-15 14:00:00',
  orders: [
    {
      name: 'RHB-ORD-0008',
      status: 'Authorized',
      tasks: [
        {
          name: '预约-08',
          status: 'Scheduled',
          starts: '2026-12-16 10:00:00',
          ends: '2026-12-16 10:30:00',
        },
      ],
    },
  ],
};
it('compares the actual predecessor and its bookings before an independent review', async () => {
  change.mockResolvedValue(pair);
  await start({ plans: [proposed, plan] });
  await step('治疗方案').click();
  await button('复核方案').click();
  await expect.element(page.getByText('上一版关联医嘱与预约')).toBeVisible();
  expect(change).toHaveBeenCalledWith('compare', {
    ...bound,
    episode: 'ep',
    name: 'plan2',
    modified: 'm2',
  });
  const table = page.getByRole('table', { name: '治疗安排' });
  await expect.element(table.getByText('6 次')).toBeVisible();
  await expect.element(table.getByText('8 次')).toBeVisible();
  await expect.element(page.getByText('预约任务 预约-08')).toBeVisible();
  await expect.element(table.getByText('执行岗位')).not.toBeInTheDocument();
  await page.getByRole('switch', { name: '显示未变项' }).click();
  await expect.element(table.getByText('执行岗位')).toBeVisible();
});
it('rejects unrelated prior versions without showing a linked order', async () => {
  change.mockResolvedValue({ ...pair, before: { ...plan, name: 'unrelated' } });
  await start({ plans: [proposed] });
  await step('治疗方案').click();
  await page.getByText('对比上一版').click();
  await expect.element(page.getByText('暂时无法对比上一版')).toBeVisible();
  await expect.element(page.getByText('RHB-ORD-0008')).not.toBeInTheDocument();
});
const journey = {
  ...bound,
  episode: 'ep',
  now: '2026-12-15 14:00',
  limited: ['sessions'],
  events: [
    {
      group: 'assessment',
      action: 'Interim',
      at: '2026-12-15 13:30:00',
      ref: 'report',
      title: '中期功能评估',
      score: 0,
    },
    {
      group: 'goal',
      action: 'Evaluated',
      at: '2026-12-15 12:30:00',
      ref: 'G-01',
      title: '日常活动能力',
      percent: 0,
      outcome: 'Not Achieved',
    },
    {
      group: 'treatment',
      action: 'Booking',
      at: '2026-12-15 10:00:00',
      ends: '2026-12-15 10:30:00',
      ref: 'T-01',
      order: 'ORD-01',
      title: '运动功能训练',
      status: 'Scheduled',
    },
    {
      group: 'plan',
      action: 'Review Approved',
      at: '2026-12-14 11:00:00',
      ref: 'P-01',
      title: '阶段训练方案',
      revision: 1,
      actor: '复核医师',
    },
    {
      group: 'course',
      action: 'Opened',
      at: '2026-12-14 09:00:00',
      ref: 'ep',
      title: '隔离疗程',
    },
  ],
};
it('searches only authorized timeline events, keeps zero results and can open the report', async () => {
  change.mockResolvedValue(journey);
  await start();
  await step('治疗方案').click();
  await button('疗程时间轴').click();
  expect(change).toHaveBeenCalledWith('timeline', { ...bound, episode: 'ep' });
  await expect.element(page.getByText(/治疗记录未能完整读取/)).toBeVisible();
  await expect.element(page.getByText('0 分', { exact: true })).toBeVisible();
  await expect.element(page.getByText('数值进度 0%')).toBeVisible();
  await button('最新在前').click();
  await expect
    .element(page.getByRole('article').first().getByText('建立疗程'))
    .toBeVisible();
  const filter = page.getByLabelText('搜索疗程事件');
  await filter.fill('ORD-01');
  await expect
    .element(page.getByText('预约时段', { exact: true }))
    .toBeVisible();
  await expect.element(page.getByText('中期功能评估')).not.toBeInTheDocument();
  await filter.fill('');
  await page.getByText('评估', { exact: true }).click();
  await expect
    .element(page.getByText('预约时段', { exact: true }))
    .not.toBeInTheDocument();
  await button('查看评估结果').click();
  expect(assess).toHaveBeenCalledWith('report');
});
it('hides timeline events from another course and retries the current one', async () => {
  change
    .mockResolvedValueOnce({ ...journey, episode: 'other' })
    .mockResolvedValue(journey);
  await start();
  await step('治疗方案').click();
  await button('疗程时间轴').click();
  await expect.element(page.getByText(/患者、就诊或疗程不一致/)).toBeVisible();
  await expect.element(page.getByText('中期功能评估')).not.toBeInTheDocument();
  await button('刷新时间轴').click();
  await expect.element(page.getByText('中期功能评估')).toBeVisible();
});

it('distinguishes reordered identical lines, new projects and ambiguous duplicates', () => {
  const item = plan.content.items[0];
  const previous = { ...plan.content, items: [item, { ...item, sessions: 3 }] };
  const data = { goals: [], teams: [] } as unknown as Pathway;
  const reordered = comparePlans(
    previous,
    { ...previous, items: [previous.items[1], item] },
    data,
    [],
  );
  expect(reordered.items.map((r) => r.action)).toEqual(['未变', '未变']);
  const changed = comparePlans(
    previous,
    {
      ...previous,
      items: [
        { ...item, sessions: 9 },
        { ...item, sessions: 7 },
      ],
    },
    data,
    [],
  );
  expect(changed.items.some((row) => row.ambiguous)).toBe(true);
  expect(changed.items.map((r) => r.action)).toEqual([
    '新增',
    '新增',
    '移除',
    '移除',
  ]);
  const swapped = comparePlans(
    plan.content,
    { ...plan.content, items: [{ ...item, therapy_type: 'other' }] },
    data,
    [],
  );
  expect(swapped.items.map((r) => r.action)).toEqual(['新增', '移除']);
});

it('allows prescribing only selected eligible lines and preserves their positions', async () => {
  const line = plan.content.items[0];
  await start({
    plans: [
      {
        ...plan,
        content: {
          ...plan.content,
          items: [
            line,
            { ...line, ends_on: '2026-12-14' },
            { ...line, purpose: '单独处理第三项' },
          ],
        },
      },
    ],
  });
  await step('治疗方案').click();
  await page.getByRole('button', { name: /门诊 · 选择项目/ }).click();
  await expect
    .element(page.getByRole('checkbox', { name: /第 2 项/ }))
    .toBeDisabled();
  await expect
    .element(page.getByText('有效期已过', { exact: true }))
    .toBeVisible();
  await page.getByRole('checkbox', { name: /第 1 项/ }).click();
  await button('批量开立 · 1 项').click();
  await expect.poll(() => jump.mock.calls.length).toBe(1);
  expect(jump.mock.calls[0][1]).toMatchObject({
    ref: { plan: 'plan1', line: 3 },
    rest: [],
  });
});

it('records continuation only after an impact preview and explicit acknowledgement', async () => {
  change.mockImplementation(async (method) =>
    method === 'preview'
      ? { token: 'mid-preview', orders: [] }
      : { name: 'plan1', status: 'Effective' },
  );
  await start({ ...withReview, plans: [{ ...plan, own: true }] });
  await step('中期评估').click();
  await button('继续原方案').click();
  const scope = {
    ...bound,
    episode: 'ep',
    name: 'plan1',
    modified: 'm1',
    assessment: 'report',
    action: 'continue',
  };
  await expect.poll(() => change.mock.calls[0]).toEqual(['preview', scope]);
  await expect.element(button('确认继续原方案')).toBeDisabled();
  await page.getByLabelText('继续治疗依据').fill('按本次中评核对');
  await page.getByRole('checkbox', { name: /已核对本次中评/ }).click();
  await expect.element(button('确认继续原方案')).toBeEnabled();
  await page.getByLabelText('下次复评日').fill('2026-12-20');
  await userEvent.keyboard('{Enter}');
  await expect.element(button('确认继续原方案')).toBeDisabled();
  await page.getByRole('checkbox', { name: /已核对本次中评/ }).click();
  await button('确认继续原方案').click();
  await expect
    .poll(() => change.mock.calls.find(([m]) => m === 'transition')?.[1])
    .toMatchObject({
      ...scope,
      note: '按本次中评核对',
      confirmed: true,
      token: 'mid-preview',
      next_review: '2026-12-20',
    });
  expect(change.mock.calls.map(([m]) => m)).toEqual(['preview', 'transition']);
});
it('shows the saved decision and opens final assessment without writing a new task', async () => {
  await start({
    ...withReview,
    plans: [
      {
        ...plan,
        own: true,
        history: [
          {
            action: 'Interim Continued',
            assessment: 'report',
            at: '2026-12-15 10:00:00',
            actor: 'doctor',
            note: '已核对基线',
            next_review: '2026-12-22',
          },
        ],
      },
    ],
    reports: [
      ...withReview.reports,
      {
        name: 'f',
        stage: 'Final',
        status: 'Assigned',
        assessment_template: '终评量表',
      },
    ],
  });
  await step('中期评估').click();
  await expect.element(page.getByText(/下次复评 2026-12-22/)).toBeVisible();
  expect(button('继续原方案').elements()).toHaveLength(0);
  await expect.element(page.getByText(/已有 1 项终评待完成/)).toBeVisible();
  await button('进入终评').click();
  await expect.element(button('开立终期评估')).toBeVisible();
  await expect
    .element(page.getByText('终评量表', { exact: true }))
    .toBeVisible();
  expect(change).not.toHaveBeenCalled();
});
it('binds an interim pause to the selected assessment and separate appointment review', async () => {
  change.mockImplementation(async (method) =>
    method === 'preview'
      ? { token: 'pause-impact', orders: [{ restricted: true }] }
      : { name: plan.name, status: 'Suspended' },
  );
  await start({ ...withReview, plans: [{ ...plan, own: true }] });
  await step('中期评估').click();
  await button('暂停方案').click();
  await expect.element(page.getByText(/有医嘱未获读取授权/)).toBeVisible();
  await page.getByLabelText('办理依据').fill('本次中评后暂停');
  await page.getByRole('checkbox', { name: /已核对当前方案/ }).click();
  await button('确认暂停方案').click();
  await expect
    .poll(() => change.mock.calls[1]?.[1])
    .toMatchObject({
      action: 'pause',
      assessment: 'report',
      token: 'pause-impact',
      confirmed: true,
      note: '本次中评后暂停',
    });
  expect(change.mock.calls.map(([m]) => m)).toEqual(['preview', 'transition']);
});
it('keeps a decision from moving across versions and preserves its note when the preview is stale', async () => {
  change.mockImplementation(async (method) => {
    if (method === 'preview') return { token: 't', orders: [] };
    throw new Error('方案已变化');
  });
  await start({ ...withReview, plans: [{ ...plan, own: true }] });
  await step('中期评估').click();
  await button('继续原方案').click();
  await page.getByLabelText('继续治疗依据').fill('重新检查');
  await page.getByRole('checkbox', { name: /已核对本次中评/ }).click();
  await button('确认继续原方案').click();
  await expect
    .element(page.getByText(/请重新核对方案状态与关联安排/))
    .toBeVisible();
  await expect.element(button('确认继续原方案')).toBeDisabled();
  await expect
    .element(page.getByLabelText('继续治疗依据'))
    .toHaveValue('重新检查');
});
it('keeps plan-owner decisions out of another physician’s review', async () => {
  await start({ ...withReview, plans: [{ ...plan, own: false }] });
  await step('中期评估').click();
  await expect
    .element(page.getByText('继续或暂停需由方案开立医师办理。'))
    .toBeVisible();
  expect(button('继续原方案').elements()).toHaveLength(0);
  expect(button('暂停方案').elements()).toHaveLength(0);
});
it('compares a verified interim with its prior scores and stages a revision without touching orders', async () => {
  await start(withReview);
  await step('中期评估').click();
  await expect.element(page.getByText('较初评 -6 分')).toBeVisible();
  await expect.element(page.getByText('较上次 -2 分')).toBeVisible();
  await expect.element(page.getByText('0 分', { exact: true })).toBeVisible();
  expect(readReview).toHaveBeenCalledWith({
    ...bound,
    episode: 'ep',
    assessment: 'report',
  });
  await button('按本次复评调整').click();
  await expect
    .element(page.getByText('调整治疗方案', { exact: true }))
    .toBeVisible();
  expect(change).not.toHaveBeenCalled();
  change.mockResolvedValueOnce({ name: 'revised' });
  await page.getByLabelText('方案调整原因').fill('根据本次评价核对项目');
  await button('保存方案草稿').click();
  await expect.poll(() => change.mock.calls.length).toBe(1);
  expect(change.mock.calls[0][1]).toMatchObject({
    ...bound,
    action: 'plan_save',
    episode: 'ep',
    previous: 'plan1',
    modified: 'm1',
    plan: { assessment: 'report', reason: '根据本次评价核对项目' },
  });
});
it('shows due project reminders despite other reports and opens no automatic assessments', async () => {
  await start({
    interim: {
      nodes: [
        {
          plan: 'plan1',
          day: '2026-12-14',
          remaining: -1,
          lines: [1],
          candidate: null,
        },
      ],
      reports: [],
      pending: [],
    },
  });
  await expect.element(page.getByText('1 项复评逾期')).toBeVisible();
  await step('中期评估').click();
  await expect.element(page.getByText('逾期 1 天')).toBeVisible();
  await expect.element(page.getByText('项目 1 · test')).toBeVisible();
  expect(readReview).not.toHaveBeenCalled();
  expect(change).not.toHaveBeenCalled();
  await button('开立中期评估').click();
  expect(jump).toHaveBeenCalledWith('Interim', undefined);
});
it('keeps the selected source and computes historical goal coverage independently of later decisions', async () => {
  readReview.mockResolvedValueOnce({
    ...reviewResult,
    goals: [
      {
        name: 'g',
        modified: 'm3',
        restricted: false,
        reading: {
          assessment: 'report',
          outcome: 'Partially Achieved',
          observation: '中评待提高',
        },
      },
    ],
  });
  await start({
    ...withReview,
    goals: [
      {
        ...snapshot.goals[0],
        outcome: 'Achieved',
        evaluation: { assessment: 'later', observation: '后续已达成' },
      },
    ],
    plans: [
      plan,
      { ...plan, status: 'Draft', name: 'rev', previous: plan.name },
    ],
  });
  await page.viewport(390, 844);
  await step('中期评估').click();
  await expect.element(page.getByText('本次已评价 1 / 1 项')).toBeVisible();
  await expect.element(page.getByText(/中评待提高/)).toBeVisible();
  expect(page.getByText(/后续已达成/).elements()).toHaveLength(0);
  expect(button('按本次复评调整').elements()).toHaveLength(0);
  await expect.element(page.getByText('已有调整版本')).toBeVisible();
  const body = document.querySelector('.ant-drawer-body');
  expect(body).toBeTruthy();
  if (body) expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
});
it('does not render a mismatched review or allow acting on it', async () => {
  readReview.mockResolvedValueOnce({ ...reviewResult, episode: 'other' });
  await start(withReview);
  await step('中期评估').click();
  await expect.element(page.getByText('暂时无法核对本次复评')).toBeVisible();
  expect(button('评价目标').elements()).toHaveLength(0);
  expect(button('按本次复评调整').elements()).toHaveLength(0);
});

it('lets the physician explicitly associate a completed interim without editing the assessment', async () => {
  await start({ interim: { nodes: [], reports: [], pending: [] } });
  await step('中期评估').click();
  await button('关联当前疗程').click();
  expect(change).not.toHaveBeenCalled();
  change.mockResolvedValueOnce({
    link: {
      name: 'link',
      episode: 'ep',
      section: 'assessments',
      source_name: 'report',
      status: 'Active',
    },
  });
  await button('确认关联').click();
  await expect.poll(() => change.mock.calls.length).toBe(1);
  expect(change.mock.calls[0]).toMatchObject([
    'apply',
    {
      action: 'link_assessment',
      patient: bound.patient,
      encounter: bound.key,
      episode: 'ep',
      name: 'report',
      confirmed: true,
    },
  ]);
});
it('keeps a dirty evaluation attached to the selected earlier report until explicitly discarded', async () => {
  const earlier = {
    ...withReview.reports[0],
    name: 'earlier',
    assessed_at: '2026-12-08 08:00:00',
    total_score: 2,
  };
  await start({
    ...withReview,
    reports: [...withReview.reports, earlier, { ...earlier, name: 'unlinked' }],
    interim: { ...withReview.interim, reports: ['report', 'earlier'] },
    closure: { summaries: [], assessments: ['report', 'earlier'] },
  });
  await step('中期评估').click();
  await expect.element(page.getByText('较初评 -6 分')).toBeVisible();
  readReview.mockResolvedValueOnce({
    ...reviewResult,
    assessment: 'earlier',
    comparison: {
      ...reviewResult.comparison,
      previous: null,
      current: { name: 'earlier', at: earlier.assessed_at, score: 2 },
    },
  });
  await page.getByLabelText('选择中期评估结果').click();
  await page
    .getByTitle('2026-12-08 08:00 · 中期量表 · earlier', { exact: true })
    .click();
  await expect.element(page.getByText('较初评 -4 分')).toBeVisible();
  await expect.element(page.getByText('无可比记录')).toBeVisible();
  await button('评价目标').click();
  await page.getByLabelText('实际评价发现').fill('待复核');
  await expect.element(button('关联当前疗程')).toBeDisabled();
  await expect.element(button('按本次复评调整')).toBeDisabled();
  await button('取消评价').click();
  await button('放弃评价').click();
  await expect.element(button('按本次复评调整')).toBeEnabled();
  expect(change).not.toHaveBeenCalled();
});

it('does not offer to associate a report from outside the episode dates', async () => {
  await start({
    interim: { reports: [], nodes: [], pending: [] },
    reports: [{ ...snapshot.reports[0], assessed_at: '2026-11-30 15:30:00' }],
    episodes: [
      {
        ...snapshot.episodes[0],
        starts_on: '2026-12-01',
        ends_on: '2026-12-31',
      },
    ],
  });
  await step('中期评估').click();
  await expect
    .element(page.getByText('请核对评估日期及疗程范围'))
    .toBeVisible();
  expect(button('关联当前疗程').elements()).toHaveLength(0);
  expect(change).not.toHaveBeenCalled();
});

it('shows the linked final against the same scale and carries only that report to the summary', async () => {
  await start({
    ...withReview,
    finals: ['report'],
    reports: [{ ...withReview.reports[0], stage: 'Final' }],
    goals: [
      {
        ...snapshot.goals[0],
        outcome: 'Achieved',
        evaluation: { assessment: 'old', observation: '上次已达成' },
      },
    ],
  });
  change.mockResolvedValueOnce(reviewResult);
  await step('终期评估').click();
  await expect.element(page.getByText('本次终评')).toBeVisible();
  await expect.element(page.getByText('0 分', { exact: true })).toBeVisible();
  await expect.element(page.getByText('本次已评价 0 / 1 项')).toBeVisible();
  expect(page.getByText('上次已达成').elements()).toHaveLength(0);
  expect(change.mock.calls[0]).toMatchObject([
    'final_result',
    { ...bound, episode: 'ep', assessment: 'report' },
  ]);
  expect(button('按本次复评调整').elements()).toHaveLength(0);
  await button('撰写康复小结').click();
  expect(jump).toHaveBeenCalledWith('summary', undefined, 'report');
});
it('keeps unrelated finals out of goal decisions and offers explicit linking', async () => {
  await start({
    finals: [],
    reports: [{ ...withReview.reports[0], stage: 'Final' }],
  });
  await step('终期评估').click();
  await expect.element(button('关联当前疗程')).toBeVisible();
  expect(button('评价目标').elements()).toHaveLength(0);
  expect(button('撰写康复小结').elements()).toHaveLength(0);
  expect(change).not.toHaveBeenCalled();
});
