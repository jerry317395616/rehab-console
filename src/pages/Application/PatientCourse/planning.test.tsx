import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ApplicationBody from '../ApplicationBody';
import type { Context } from '../DoctorWorkstation/service';
import PatientCourse from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const bound = { patient: 'qa-person', key: 'pe:qa' };
const course = {
  name: 'ep',
  title: '隔离疗程',
  status: 'Active',
  starts_on: '2026-12-01',
  ends_on: '2026-12-31',
};
const fixture = {
  ...bound,
  focus: course.name,
  now: '2026-12-10 08:00',
  episodes: [course],
  orders: [],
  reports: [],
  plans: [],
  editable: true,
  can_read_plan: true,
  can_create_plan: true,
  teams: [{ label: '测试组', value: 'qa-team' }],
  goals: [
    {
      name: 'long',
      goal_type: 'Long Term',
      episode: course.name,
      title: '疗程总目标',
      due_on: '2026-12-30',
      target: '示例',
    },
  ],
};
const problem = {
  title: '初评功能问题',
  observation: '基线表现样例',
  selected: true,
  source: 'qa-report',
};
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
async function load(problems = [problem], extra: Record<string, unknown> = {}) {
  await page.viewport(1366, 820);
  const select = vi.fn(),
    save = vi.fn();
  api.mockImplementation(async (url, config) => {
    if (url.endsWith('.timeline'))
      return {
        message: {
          ...bound,
          episode: config.params.episode,
          limited: [],
          events: [
            {
              group: 'course',
              action: 'Closed',
              ref: config.params.episode,
              title: '门诊结案样例',
              at: '2026-12-10 09:00:00',
            },
          ],
        },
      };
    if (url.endsWith('.workspace'))
      return { message: { ...fixture, ...extra } };
    if (url.endsWith('.history'))
      return {
        message: {
          ...bound,
          name: 'short',
          episode: 'ep',
          entries: [
            { ...reading, id: 'one', actor: '医师甲', assessment: 'review-1' },
          ],
        },
      };
    if (url.endsWith('patient_outcome_console.apply')) {
      const { episode, name } = config.data.data;
      save(config.data.data);
      extra.interim = { nodes: [], reports: [name], pending: [] };
      extra.closure = { assessments: [name], summaries: [] };
      return {
        message: {
          link: {
            episode,
            name: 'link-1',
            source_name: name,
            section: 'assessments',
            status: 'Active',
          },
        },
      };
    }
    if (url.endsWith('.change')) {
      save(config.data.data);
      return { message: { name: 'short' } };
    }
    if (url.endsWith('.picker'))
      return { message: { projects: [{ value: 't', label: '测试项目' }] } };
    if (url.endsWith('.report'))
      return {
        message: {
          ...bound,
          version: 'v',
          number: 4,
          rows: [],
          confirmed: true,
          checks: [],
          report: { problems },
        },
      };
    if (url.endsWith('.baselines'))
      return { message: [{ value: 'qa-report', label: '已完成基线' }] };
    if (url.endsWith('.save_goal')) {
      save(config.data.data);
      return { message: { name: 'saved' } };
    }
    throw Error(url);
  });
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <ApplicationBody appName="rehab">
          <PatientCourse
            context={
              {
                context: bound,
                visit: { row: { ...bound, kind: 'outpatient' } },
              } as Context
            }
            onSelect={select}
            patient={bound.patient}
            encounterKey={bound.key}
            encounterName="qa"
          />
        </ApplicationBody>
      </App>
    </ConfigProvider>,
  );
  return { select, save };
}
it('binds a short goal to its confirmed problem, assessment and long-term parent', async () => {
  const { save } = await load();
  await button('填写康复目标').click();
  await expect
    .element(page.getByLabelText('目标名称'))
    .toHaveValue(problem.title);
  await expect
    .element(page.getByLabelText('基线表现', { exact: true }))
    .toHaveValue(problem.observation);
  await page.getByLabelText('目标类型').click();
  await page.getByText('短期', { exact: true }).click();
  await page.getByLabelText('关联长期目标').click();
  await page.getByText('疗程总目标 · 2026-12-30', { exact: true }).click();
  await page.getByLabelText('目标描述').fill('短期目标样例');
  await page.getByLabelText('预期达到的表现').fill('目标样例');
  await page.getByLabelText('评价方式').fill('复评样例');
  await page.getByLabelText('目标日期').fill('2026-12-15');
  await button('保存目标').click();
  await expect
    .poll(() => save.mock.calls[0]?.[0])
    .toMatchObject({
      patient: bound.patient,
      encounter_key: bound.key,
      episode: 'ep',
      goal: {
        title: problem.title,
        goal_type: 'Short Term',
        parent: 'long',
        baseline: problem.source,
        initial_problem: { number: 4, index: 0 },
        due_on: '2026-12-15',
      },
    });
});
it('leaves clinical choice to the doctor when multiple confirmed problems are available', async () => {
  await load([problem, { ...problem, title: '第二项' }]);
  await button('填写康复目标').click();
  await expect.element(page.getByText('选择功能问题')).toBeVisible();
  await expect.element(page.getByLabelText('目标名称')).toHaveValue('');
});
it('keeps the selected episode on both sides of the course and plan views', async () => {
  const { select } = await load();
  await button('治疗方案与开嘱').click();
  await expect.element(button('制定方案')).toBeEnabled();
  expect(select).toHaveBeenCalledWith('ep');
  await button('疗程与目标').click();
  await expect.element(button('填写康复目标')).toBeVisible();
});

const reading = {
  observed_at: '2026-12-10 08:00:00',
  outcome: 'Partially Achieved',
  observation: '已完成阶段性测量',
  actual: 5,
  percent: 50,
  reason: '仍需跟进',
  recommendations: '下次复评核对',
};
const short = {
  ...fixture.goals[0],
  name: 'short',
  title: '日常功能训练阶段目标',
  parent: 'long',
  goal_type: 'Short Term',
  due_on: '2026-12-09',
  baseline_observation: '初次测量记录',
  target: '达到本阶段目标',
  method: '同一方法复测',
  metric: { label: '用时', unit: '秒', baseline: 10, target: 0 },
  outcome: reading.outcome,
  evaluation: reading,
  modified: 'm',
};
it('decomposes a long goal with a numerical baseline of zero', async () => {
  const { save } = await load();
  await button('分解短期目标').click();
  await expect
    .element(page.getByLabelText('目标名称'))
    .toHaveValue(problem.title);
  await page.getByLabelText('目标描述').fill('短期目标样例');
  await page.getByLabelText('预期达到的表现').fill('目标样例');
  await page.getByLabelText('评价方式').fill('复评样例');
  await page.getByRole('switch', { name: '记录量化指标' }).click();
  await page.getByLabelText('指标名称').fill('样例数值');
  await page.getByLabelText('计量单位').fill('米');
  await page.getByLabelText('基线值', { exact: true }).fill('0');
  await page.getByLabelText('目标值', { exact: true }).fill('8');
  await page.getByLabelText('目标日期').fill('2026-12-16');
  await userEvent.keyboard('{Enter}');
  expect(save).not.toHaveBeenCalled();
  await button('保存目标').click();
  await expect
    .poll(() => save.mock.calls[0]?.[0].goal)
    .toMatchObject({
      parent: 'long',
      goal_type: 'Short Term',
      due_on: '2026-12-16',
      metric: { label: '样例数值', unit: '米', baseline: 0, target: 8 },
    });
  expect(save.mock.calls[0]?.[0].goal).not.toHaveProperty('measure');
});
it('shows grouped goals, due dates and approved evaluation history separately from measured progress', async () => {
  await load([problem], {
    goals: [
      {
        ...fixture.goals[0],
        target: '改善日常活动能力',
        baseline_observation: '已有初评记录',
      },
      short,
    ],
    today: '2026-12-10',
  });
  await expect.element(page.getByText('量化进度 50%')).toBeVisible();
  await expect.element(page.getByText(/短期目标达成/)).toBeVisible();
  await page.getByText('已到期', { exact: true }).click();
  await expect.element(page.getByText(/上级目标 · 疗程总目标/)).toBeVisible();
  await button('评价记录').click();
  await expect
    .element(page.getByText(/医师甲 · 评估依据 review-1/))
    .toBeVisible();
});
it('records zero from the course with a separate clinician decision', async () => {
  const { save } = await load([problem], {
    goals: [short],
    reports: [{ name: 'assessment-2', status: 'Completed', stage: 'Interim' }],
    interim: { nodes: [], reports: ['assessment-2'], pending: [] },
    closure: { assessments: ['assessment-2'], summaries: [] },
  });
  await button('评价目标').click();
  await page.getByLabelText(/本次实测值/).fill('0');
  await page.getByLabelText('达成情况').click();
  await page.getByTitle('已达成', { exact: true }).click();
  await page.getByLabelText('实际评价发现').fill('本次评价记录');
  await page.getByLabelText('后续建议').fill('按期核对');
  await button('保存目标评价').click();
  await expect
    .poll(() => save.mock.calls[0]?.[0])
    .toMatchObject({
      episode: 'ep',
      action: 'goal_evaluate',
      name: 'short',
      modified: 'm',
      evaluation: {
        actual: 0,
        outcome: 'Achieved',
        assessment: 'assessment-2',
      },
    });
});

it('retains a read-only journey on a closed episode, including at phone width', async () => {
  await load([problem], {
    editable: false,
    episodes: [{ ...course, status: 'Closed' }],
  });
  await page.viewport(390, 844);
  await button('疗程时间轴').click();
  await expect.element(page.getByText('门诊结案样例')).toBeVisible();
  expect(api).toHaveBeenCalledWith(
    '/api/method/rehab.course_journey.timeline',
    expect.objectContaining({ params: { ...bound, episode: 'ep' } }),
  );
  const panel = page.getByRole('dialog').element();
  expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
});

it('requires a confirmed link before using an encounter-only interim report in a goal', async () => {
  const { save } = await load([problem], {
    goals: [short],
    reports: [
      {
        name: 'unlinked',
        status: 'Completed',
        stage: 'Interim',
        assessment_template: '量表',
      },
    ],
    interim: { nodes: [], pending: [], reports: [] },
    closure: { assessments: [], summaries: [] },
  });
  await button('评价目标').click();
  await expect.element(page.getByText('待核对的中期评估')).toBeVisible();
  expect(page.getByLabelText(/本次实测值/).elements()).toHaveLength(0);
  await button('关联当前疗程').click();
  expect(save).not.toHaveBeenCalled();
  await button('确认关联').click();
  await expect.element(page.getByLabelText(/本次实测值/)).toBeVisible();
  expect(save.mock.calls[0][0]).toMatchObject({
    action: 'link_assessment',
    name: 'unlinked',
    patient: 'qa-person',
    episode: 'ep',
    encounter: 'pe:qa',
    confirmed: true,
  });
});

async function continuation(direct: boolean, mismatch = false) {
  const prior = {
    ...course,
    status: 'Closed',
    closed_at: '2026-12-20 10:00',
    modified: 'rev-3',
    encounter_key: direct ? bound.key : 'pe:prior',
  };
  const save = vi.fn(),
    select = vi.fn();
  const episodes = direct ? [prior] : [];
  const identity = { patient: bound.patient, encounter_key: bound.key };
  api.mockReset().mockImplementation(async (url, config) => {
    if (url.endsWith('.workspace'))
      return { message: { ...fixture, episodes, goals: [] } };
    if (url.endsWith('.predecessors'))
      return {
        message: {
          ...identity,
          patient: mismatch ? 'other' : bound.patient,
          rows: [prior],
        },
      };
    if (url.endsWith('.create')) {
      save(config.data.data);
      return {
        message: {
          ...identity,
          name: 'next',
          status: 'Active',
          predecessor: 'ep',
        },
      };
    }
    throw Error(url);
  });
  await page.viewport(1366, 900);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <PatientCourse
          context={
            {
              context: bound,
              visit: { row: { ...bound, kind: 'outpatient' } },
            } as Context
          }
          patient={bound.patient}
          encounterKey={bound.key}
          encounterName="qa"
          initialEpisode={direct ? 'ep' : undefined}
          continueFrom={direct ? 'ep' : undefined}
          onSelect={select}
        />
      </App>
    </ConfigProvider>,
  );
  if (!direct) await button('延续已结案疗程').click();
  return { save, select };
}

it.each([true, false])(
  'requires fresh confirmation to continue an authorized course (direct %s)',
  async (direct) => {
    const { save, select } = await continuation(direct);
    if (!direct) {
      await page.getByLabelText('上一疗程').click();
      await page.getByText(/隔离疗程 · ep · 2026-12-20 结案/).click();
    }
    await expect
      .element(page.getByText(direct ? '同次就诊续建' : '跨就诊续建'))
      .toBeVisible();
    await page.getByLabelText('疗程名称').fill('新疗程');
    await page.getByLabelText('责任治疗组').click();
    await page.getByText('测试组', { exact: true }).click();
    await page.getByLabelText('计划开始日期').fill('2026-12-21');
    await page.getByLabelText('计划结束日期').fill('2026-12-28');
    const ack = page.getByRole('checkbox', { name: /已核对上一疗程/ });
    await ack.click();
    await page.getByLabelText('康复指征').fill('本次复评后继续康复');
    await expect.element(ack).not.toBeChecked();
    expect(save).not.toHaveBeenCalled();
    await ack.click();
    await button('确认续建').click();
    await expect.poll(() => select.mock.calls.length).toBe(1);
    expect(select).toHaveBeenCalledWith('next');
    expect(save).toHaveBeenCalledExactlyOnceWith({
      patient: bound.patient,
      encounter_key: bound.key,
      predecessor: 'ep',
      previous_modified: 'rev-3',
      confirmed: true,
      title: '新疗程',
      team: 'qa-team',
      starts_on: '2026-12-21',
      ends_on: '2026-12-28',
      indication: '本次复评后继续康复',
      request: expect.any(String),
    });
  },
);
it('does not offer a mismatched patient as a predecessor', async () => {
  const { save } = await continuation(true, true);
  await expect.element(button('重新核对')).toBeVisible();
  await expect.element(button('确认续建')).toBeDisabled();
  expect(save).not.toHaveBeenCalled();
});
