import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import AssessmentPackages from '../ScaleBank/AssessmentPackages';
import { AssessmentRouting } from './Assignments';
import TaskDrawer from './TaskDrawer';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
async function mount(view: React.ReactNode) {
  await page.viewport(1366, 768);
  await render(
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      theme={{ token: { motion: false } }}
    >
      <App>{view}</App>
    </ConfigProvider>,
  );
}

it('saves a versioned institutional scale set without any patient data', async () => {
  const persisted = vi.fn();
  api.mockReset().mockImplementation(async (url: string, { data }) => {
    if (url.endsWith('.options'))
      return {
        message: {
          companies: ['合成机构'],
          departments: ['评定科'],
          scales: [{ label: '合成量表', value: 'S1' }],
        },
      };
    if (url.endsWith('.save')) persisted(data.data);
    return { message: [] };
  });
  await mount(<AssessmentPackages />);
  await button('新增评估套餐').click();
  await page.getByPlaceholder('请输入套餐名称').fill('合成套餐');
  await page.getByLabelText('添加套餐量表').click();
  await page.getByText('合成量表', { exact: true }).last().click();
  await button('保存版本').click();
  await expect.poll(() => persisted.mock.calls.length).toBe(1);
  expect(persisted.mock.calls[0][0]).toMatchObject({
    title: '合成套餐',
    enabled: true,
    company: '合成机构',
    stages: ['Initial'],
    items: [{ template: 'S1', required: true }],
  });
});
it('assigns a waiting request after the department lead confirms the selected clinician', async () => {
  const dispatched = vi.fn();
  api.mockReset().mockImplementation(async (url: string, { data }) => {
    if (url.endsWith('.inbox'))
      return {
        message: {
          department: '评定科',
          company: '合成机构',
          date: '2026-12-19',
          rows: dispatched.mock.calls.length
            ? []
            : [
                {
                  patient: 'P1',
                  name: 'O1',
                  encounter: 'E1',
                  template: '合成量表',
                  modified: 'v1',
                  stage: 'Initial',
                  due_date: '2026-12-19',
                },
              ],
        },
      };
    if (url.endsWith('.candidates'))
      return { message: [{ label: '甲治疗师', value: 'A' }] };
    dispatched(data.data);
    return { message: { task: 'T1' } };
  });
  await mount(<AssessmentRouting />);
  await button('评估分派').click();
  await button('分派').click();
  await page.getByLabelText('本科室执行治疗师').click();
  await page.getByText('甲治疗师', { exact: true }).last().click();
  await button('确认分派').click();
  await page
    .getByRole('tooltip')
    .getByRole('button', { name: '确认分派' })
    .click();
  await expect.element(page.getByText('分派成功 · 评估任务 T1')).toBeVisible();
  expect(dispatched.mock.calls[0][0]).toMatchObject({
    assignee: 'A',
    name: 'O1',
    modified: 'v1',
  });
});
it('opens only the next editable assessment after a confirmed success', async () => {
  const task = {
    name: 'A',
    patient: 'P1',
    assigned_to: 'staff',
    stage: 'Initial',
    status: 'Assigned',
    modified: 'v1',
    responses: [
      {
        idx: 1,
        parameter: '评分',
        answered: 1,
        score: 0,
        minimum_score: 0,
        maximum_score: 4,
      },
    ],
    assessed_at: '2026-12-19 09:00:00',
    conclusion: '已评估',
  };
  api.mockReset().mockImplementation(async (url: string, { params }) => {
    if (url.endsWith('.submit'))
      return {
        message: {
          task: { ...task, status: 'Completed', modified: 'v2' },
          capabilities: { can_edit: false, can_submit: false },
        },
      };
    return {
      message: {
        task: {
          ...task,
          name: params.name,
          assessment_template: '量表' + params.name,
        },
        capabilities: { can_edit: true, can_submit: true },
        identity: { name: 'P1', patient_name: '合成患者' },
        timezone: 'Asia/Shanghai',
        related_tasks: ['A', 'B', 'C'].map((name) => ({
          name,
          status: 'Assigned',
          can_edit: name !== 'B',
          assessment_template: '量表' + name,
        })),
      },
    };
  });
  await mount(
    <TaskDrawer name="A" patient="P1" close={vi.fn()} saved={vi.fn()} />,
  );
  await button('提交并下一项').click();
  await button('确认并继续').click();
  await expect
    .element(page.getByRole('heading', { name: '量表C' }))
    .toBeVisible();
  expect(api.mock.calls.map((c) => c[1].params?.name)).not.toContain('B');
});
