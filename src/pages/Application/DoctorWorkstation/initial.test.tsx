import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TaskDrawer from '../AssessmentWorkstation/TaskDrawer';
import AssessmentOrders from './AssessmentOrders';
import InitialReport from './InitialReport';
import type { Context } from './service';

const request = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request }));
const patient = 'T-1';
const key = 'pe:E1';
const context = {
  can_open: true,
  context: { patient, key },
  visit: {
    row: {
      patient,
      key,
      name: 'E1',
      patient_name: '合成患者',
      department: '测试科室',
      date: '2026-12-19',
      kind: 'outpatient',
    },
  },
} as unknown as Context;
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const scales = [
  { label: '活动评估', value: 'A', count: 2 },
  { label: '能力评估', value: 'B', count: 1 },
];
const rows = scales.map((s) => ({
  name: s.value,
  title: s.label,
  status: 'Completed',
  total_score: 0,
  conclusion: '完成评估',
}));
it('assigns two distinct templates to a verified practitioner and preserves the outpatient date', async () => {
  await page.viewport(1440, 900);
  const add = vi.fn();
  request.mockReset().mockImplementation(async (url: string) => {
    if (url.endsWith('.picker'))
      return {
        message: {
          scales,
          favorites: [],
          recent: [],
          bundles: [{ id: 'a', title: '组合', projects: ['A', 'B'] }],
          version: 'V1',
        },
      };
    if (url.endsWith('.check_scale'))
      return { message: { required: false, reason: '医师本人下达' } };
    return {
      message: [
        { label: '合成治疗师', value: 'staff', roles: ['Rehab Therapist'] },
      ],
    };
  });
  await render(
    <App>
      <AssessmentOrders
        pending={[]}
        context={context}
        disabled={false}
        onDirty={vi.fn()}
        onClose={vi.fn()}
        single={vi.fn()}
        add={add}
      />
    </App>,
  );
  await button('评估套餐').click();
  await button('加入套餐').click();
  await expect.element(button('移除活动评估')).toBeVisible();
  await page.getByLabelText('批量指定执行人').click();
  await page.getByText('合成治疗师', { exact: true }).first().click();
  await page.getByPlaceholder('填写评估目的、重点及注意事项').fill('合成医嘱');
  await button('加入待开清单').click();
  expect(add).toHaveBeenCalledWith(
    ['A', 'B'].map((template) =>
      expect.objectContaining({
        kind: 'Assessment',
        template,
        assignee: 'staff',
        role: 'Rehab Therapist',
        stage: 'Initial',
        due_date: '2026-12-19',
      }),
    ),
    'queue',
  );
});
it('does not allow confirming without a problem linked to a completed source', async () => {
  await page.viewport(1280, 780);
  const goals = vi.fn();
  const state = {
    patient,
    key,
    version: 'v1',
    rows,
    confirmed: false,
    author: '医师',
  };
  request.mockReset().mockImplementation(async (url: string, options) => {
    if (url.endsWith('.report')) return { message: state };
    const payload = options.data.data;
    return {
      message: {
        ...state,
        confirmed: payload.confirm,
        version: 'v2',
        report: payload.report,
      },
    };
  });
  await render(
    <App>
      <InitialReport
        context={context}
        onActivity={vi.fn()}
        close={vi.fn()}
        goals={goals}
      />
    </App>,
  );
  await expect.element(button('确认评定并制定目标')).toBeDisabled();
  await button('添加功能问题').click();
  await page.getByLabelText('功能问题 1', { exact: true }).fill('合成功能问题');
  await page.getByLabelText('基线表现 1', { exact: true }).fill('合成基线');
  await page.getByLabelText('综合评定结论', { exact: true }).fill('测试结论');
  await page.getByLabelText('院内诊断编码 1', { exact: true }).fill('QA-01');
  await expect
    .element(page.getByText('确认前请补充康复诊断名称或清空编码。'))
    .toBeVisible();
  await expect.element(button('确认评定并制定目标')).toBeDisabled();
  await page.getByLabelText('康复诊断 1', { exact: true }).fill('隔离诊断');
  await button('确认评定并制定目标').click();
  await button('确认评定').click();
  await expect.poll(() => goals.mock.calls.length).toBe(1);
  expect(request.mock.calls.at(-1)?.[1].data.data.report.problems[0]).toEqual({
    title: '合成功能问题',
    rehab_diagnosis: '隔离诊断',
    diagnosis_code: 'QA-01',
    source: 'A',
    observation: '合成基线',
    selected: true,
  });
});
it('saves a zero choice as answered before switching to the next scale', async () => {
  await page.viewport(1366, 768);
  const saved = vi.fn();
  const task = {
    name: 'A',
    patient,
    modified: 'v1',
    status: 'Assigned',
    assessment_template: '活动评估',
    stage: 'Initial',
    responses: [
      {
        idx: 1,
        parameter: '活动',
        answered: 0,
        score: null,
        minimum_score: 0,
        maximum_score: 5,
        allowed_scores_json: JSON.stringify([
          { label: '选项一', score: 0 },
          { label: '选项二', score: 5 },
        ]),
      },
    ],
  };
  const capabilities = { can_edit: true, can_submit: true };
  request
    .mockReset()
    .mockImplementation(async (url: string, { params, data }) => {
      if (url.endsWith('.save_draft'))
        return {
          message: {
            task: {
              ...task,
              modified: 'v2',
              status: 'In Progress',
              responses: [{ ...task.responses[0], ...data.responses[0] }],
            },
            capabilities,
          },
        };
      return {
        message: {
          task: {
            ...task,
            name: params.name,
            assessment_template: params.name === 'B' ? '能力评估' : '活动评估',
          },
          identity: { name: patient, patient_name: '合成患者' },
          capabilities,
          timezone: 'Asia/Shanghai',
          related_tasks: rows.map((r) => ({
            name: r.name,
            assessment_template: r.title,
            status: 'Assigned',
          })),
        },
      };
    });
  await render(
    <App>
      <TaskDrawer patient={patient} name="A" close={vi.fn()} saved={saved} />
    </App>,
  );
  await button('0 分 · 选项一').click();
  await expect.element(page.getByText('已作答 1 / 1')).toBeVisible();
  await expect.poll(() => saved.mock.calls.length, { timeout: 6500 }).toBe(1);
  expect(request.mock.calls.at(-1)?.[1].data.responses[0]).toMatchObject({
    score: 0,
    answered: 1,
  });
  await page.getByRole('button', { name: /能力评估/ }).click();
  await expect
    .element(page.getByRole('heading', { name: '能力评估' }))
    .toBeVisible();
  await expect.element(page.getByText('已作答 0 / 1')).toBeVisible();
}, 14000);

it('distinguishes an empty authorized catalog from a failed search and can reload after publication', async () => {
  let calls = 0;
  request.mockReset().mockImplementation(async (url: string) =>
    url.endsWith('.picker')
      ? {
          message: {
            scales: calls++ ? scales : [],
            favorites: [],
            recent: [],
            bundles: [],
            version: 'v',
          },
        }
      : { message: [] },
  );
  await render(
    <App>
      <AssessmentOrders
        pending={[]}
        context={context}
        disabled={false}
        onDirty={vi.fn()}
        onClose={vi.fn()}
        single={vi.fn()}
        add={vi.fn()}
      />
    </App>,
  );
  await expect.element(page.getByText('当前没有可选量表')).toBeVisible();
  await button('重新加载量表').click();
  await expect.element(button('选择活动评估')).toBeVisible();
  await page.getByPlaceholder('搜索量表名称或编码').fill('不匹配');
  await expect.element(page.getByText('暂无匹配的量表')).toBeVisible();
  await button('查看全部量表').click();
  await expect.element(button('选择活动评估')).toBeVisible();
});

it.each(['本人评估', '科室分派'])(
  'orders an eligible versioned shared set for %s',
  async (route) => {
    await page.viewport(1440, 900);
    const add = vi.fn();
    request.mockReset().mockImplementation(async (url: string) => {
      if (url.endsWith('.picker'))
        return {
          message: {
            user: 'doc',
            scales,
            recent: [],
            favorites: [],
            bundles: [],
            departments: ['评定科'],
            packages: [
              {
                id: 'P',
                version: 3,
                title: '共享套餐',
                stages: ['Initial'],
                items: [
                  { template: 'A', required: true },
                  { template: 'B', required: false },
                ],
              },
            ],
          },
        };
      if (url.endsWith('.check_scale')) return { message: { required: false } };
      return { message: [] };
    });
    await render(
      <App>
        <AssessmentOrders
          pending={[]}
          context={context}
          disabled={false}
          onDirty={vi.fn()}
          onClose={vi.fn()}
          single={vi.fn()}
          add={add}
        />
      </App>,
    );
    await button('评估套餐').click();
    await button('选用套餐').click();
    await expect
      .element(page.getByRole('checkbox', { name: '活动评估' }))
      .toBeDisabled();
    await page.getByRole('checkbox', { name: '能力评估' }).click();
    await button('加入所选量表').click();
    await page.getByText(route, { exact: true }).click();
    if (route === '科室分派') {
      await page.getByLabelText('接收科室', { exact: true }).click();
      await page.getByText('评定科', { exact: true }).last().click();
    }
    await page
      .getByPlaceholder('填写评估目的、重点及注意事项')
      .fill('评估说明');
    await button('加入待开清单').click();
    const [order] = add.mock.calls[0];
    expect(order).toHaveLength(1);
    expect(order[0]).toMatchObject({
      template: 'A',
      package_id: 'P',
      package_version: 3,
      due_date: '2026-12-19',
      ...(route === '本人评估'
        ? { assignee: 'doc', role: 'Rehab Physician' }
        : { route_department: '评定科' }),
    });
    if (route === '科室分派') expect(order[0].assignee).toBeUndefined();
  },
);
