import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ClinicalPathway from './ClinicalPathway';
import type { ListedOrder } from './OrderTables';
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
it('saves revision against the correct encounter, original plan and version with intact items', async () => {
  change.mockResolvedValueOnce({ name: 'new' });
  await start();
  await step('治疗方案').click();
  await button('调整方案').click();
  await page.getByLabelText('方案调整原因').fill('中期调整');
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
it('records the goal observation with its current interim source and hospital time', async () => {
  change.mockResolvedValueOnce({ name: 'g' });
  await start();
  await step('中期评估').click();
  await button('评价目标').click();
  await page.getByLabelText('达成情况').click();
  await page.getByTitle('部分达成', { exact: true }).click();
  await page.getByLabelText('实际评价发现').fill('隔离发现');
  await page.getByLabelText('未完全达成原因').fill('隔离原因');
  await page.getByLabelText('后续建议').fill('隔离建议');
  await button('保存目标评价').click();
  await expect.poll(() => change.mock.calls.length, { timeout: 3000 }).toBe(1);
  expect(change.mock.calls[0][1]).toMatchObject({
    ...bound,
    episode: 'ep',
    name: 'g',
    modified: 'm3',
    action: 'goal_evaluate',
    evaluation: {
      outcome: 'Partially Achieved',
      assessment: 'report',
      observed_at: '2026-12-15 10:00:00',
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
  await button('每7天最多3次').click();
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
