import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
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
async function load(problems = [problem]) {
  await page.viewport(1366, 820);
  const select = vi.fn(),
    save = vi.fn();
  api.mockImplementation(async (url, config) => {
    if (url.endsWith('.workspace')) return { message: fixture };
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
