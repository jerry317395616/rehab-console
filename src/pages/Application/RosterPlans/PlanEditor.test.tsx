import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import PlanEditor from './PlanEditor';
import type { Plan } from './service';

const server = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('../ChargeCatalog/service', async (original) => ({
  ...(await original<typeof import('../ChargeCatalog/service')>()),
  ...server,
}));
vi.mock('../DepartmentList/medicalService', () => ({
  medicalOptions: async () => [{ value: '康复科', label: '康复科' }],
}));

const options = {
  site_today: '2026-12-03',
  can_create: true,
  companies: [{ value: 'ORG', label: '测试机构' }],
  departments: [{ value: '康复科', label: '康复科' }],
};
const plan: Plan = {
  ...options,
  name: 'RP-1',
  modified: 'v1',
  plan_title: '门诊工作周',
  company: 'ORG',
  department: '康复科',
  starts_on: '2026-12-03',
  ends_on: '2027-01-03',
  revision: 3,
  enabled: 1,
  people: [{ therapist: 'one', person: '示例人员甲', evidence: '院内核验' }],
  people_count: 1,
  slots: [
    {
      weekday: 0,
      start: '09:00',
      end: '10:00',
      kind: 'Work',
      projects: ['pt'],
    },
    { weekday: 0, start: '12:00', end: '13:00', kind: 'Rest', projects: [] },
  ],
  slots_count: 2,
  can_write: true,
  can_generate: true,
  can_view_generated: true,
  staff_choices: [],
  project_choices: [{ value: 'pt', label: '运动训练' }],
};
function setup(data: Plan = plan) {
  server.get.mockImplementation(async (_m, method, params) => {
    if (method === 'get_plan') return data;
    if (method === 'search_options' && params.kind === 'person')
      return [{ value: 'one', label: '示例人员甲' }];
    if (method === 'search_options' && params.kind === 'project')
      return [{ value: 'pt', label: '运动训练' }];
    if (method === 'search_options')
      return [{ value: 'group', label: '作业治疗组' }];
    if (method === 'team_people')
      return [
        data.people[0],
        { therapist: 'two', person: '示例人员乙', evidence: '' },
      ];
    if (method === 'get_generated')
      return {
        success: true,
        total: 1,
        data: [
          {
            name: 'S1',
            person: '示例人员甲',
            work_date: '2026-12-07',
            starts_at: '2026-12-07 09:00:00',
            ends_at: '2026-12-07 10:00:00',
            work_kind: 'Work',
            projects: ['运动训练'],
            plan_revision: 3,
            enabled: 1,
          },
        ],
      };
    if (method === 'get_history')
      return [
        {
          name: 'LOG-1',
          creation: '2026-12-01 09:15:31',
          actor: 'operator',
          content: '编辑排班计划',
        },
      ];
    return [];
  });
}
beforeEach(() => {
  server.get.mockReset();
  server.post.mockReset();
  setup();
});

it.each([390, 1440])(
  'lists a week of availability and split shifts on a %ipx screen and opens the generated record',
  async (width) => {
    await page.viewport(width, 900);
    const generate = vi.fn();
    await render(
      <App>
        <PlanEditor
          name={plan.name}
          options={options}
          initialTab="slots"
          readOnly
          onGenerate={generate}
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />
      </App>,
    );
    const drawer = page.getByRole('dialog');
    const monday = drawer.getByRole('region', { name: '周一', exact: true });
    await expect.element(monday.getByText('09:00–10:00')).toBeVisible();
    await expect.element(monday.getByText('运动训练')).toBeVisible();
    await expect.element(monday.getByText('调休')).toBeVisible();
    await expect
      .element(drawer.getByRole('region', { name: '周日' }).getByText('未排班'))
      .toBeVisible();
    expect(drawer.element().scrollWidth).toBeLessThanOrEqual(width + 1);
    await drawer.getByRole('tab', { name: '生成记录' }).click();
    await expect.element(drawer.getByText('2026-12-07')).toBeVisible();
    await drawer.getByRole('tab', { name: '操作记录' }).click();
    await expect
      .element(drawer.getByText('编辑排班计划', { exact: true }))
      .toBeVisible();
    await drawer.getByRole('button', { name: '生成排班', exact: true }).click();
    expect(generate).toHaveBeenCalledWith('RP-1');
    expect(server.post).not.toHaveBeenCalled();
  },
);

it('pinpoints both overlapping periods and permits the same break on a different weekday', async () => {
  await page.viewport(1100, 860);
  await render(
    <App>
      <PlanEditor
        name={plan.name}
        options={options}
        initialTab="slots"
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />
    </App>,
  );
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: '为周一添加时段' }).click();
  const modal = page.getByRole('dialog').last();
  await page.getByRole('combobox', { name: /工作类型/ }).click();
  await page.getByText('调休', { exact: true }).last().click();
  await modal.getByRole('button', { name: '应用时段' }).click();
  await expect
    .element(
      modal.getByText(
        /周一 08:00–12:00 与已有上班 09:00–10:00（运动训练）重叠/,
      ),
    )
    .toBeVisible();
  await modal.getByRole('checkbox', { name: '周二' }).click();
  await modal.getByRole('checkbox', { name: '周一' }).click();
  await modal.getByRole('button', { name: '应用时段' }).click();
  await expect
    .element(
      drawer.getByRole('region', { name: '周二' }).getByText('08:00–12:00'),
    )
    .toBeVisible();
  expect(server.post).not.toHaveBeenCalled();
});

it('keeps the nested staff form open on invalid evidence and asks before discarding edits', async () => {
  await render(
    <App>
      <PlanEditor
        name={plan.name}
        options={options}
        initialTab="people"
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />
    </App>,
  );
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: '编辑', exact: true }).click();
  const modal = page.getByRole('dialog').last();
  const evidence = page.getByRole('textbox', { name: /资质核验依据/ });
  await evidence.fill('');
  await modal.getByRole('button', { name: '应用修改' }).click();
  await expect
    .element(modal.getByText('请填写该人员的资质核验依据'))
    .toBeVisible();
  await evidence.fill('新的核验记录');
  await modal.getByRole('button', { name: /取\s*消/ }).click();
  const confirm = page.getByRole('button', { name: '继续编辑' });
  await confirm.click();
  await expect.element(evidence).toHaveValue('新的核验记录');
  await modal.getByRole('button', { name: '应用修改' }).click();
  await expect.element(drawer.getByText('新的核验记录')).toBeVisible();
  expect(server.post).not.toHaveBeenCalled();
});

it('renders a read-only scoped plan without exposing hidden identities or generation controls', async () => {
  setup({
    ...plan,
    can_write: false,
    can_generate: false,
    hidden_links: true,
    people: [
      { therapist: '', person: '无权查看', evidence: 'secret-test-evidence' },
    ],
  });
  await render(
    <App>
      <PlanEditor
        name={plan.name}
        initialTab="people"
        options={options}
        onGenerate={vi.fn()}
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />
    </App>,
  );
  const drawer = page.getByRole('dialog');
  await expect
    .element(drawer.getByText('部分关联人员或项目无权查看，当前计划仅供查看。'))
    .toBeVisible();
  await expect
    .element(drawer.getByText('secret-test-evidence'))
    .not.toBeInTheDocument();
  await expect
    .element(drawer.getByRole('button', { name: '保存计划' }))
    .not.toBeInTheDocument();
  await expect
    .element(drawer.getByRole('button', { name: '生成排班' }))
    .not.toBeInTheDocument();
});

it('copies a plan with a deduplicated group snapshot and requires evidence before saving the new rule', async () => {
  const saved = vi.fn();
  server.post.mockResolvedValue({ name: 'NEW', revision: 1 });
  await render(
    <App>
      <PlanEditor
        name={plan.name}
        copy
        options={options}
        onSaved={saved}
        onClose={vi.fn()}
      />
    </App>,
  );
  const drawer = page.getByRole('dialog').first();
  await expect
    .element(drawer.getByRole('textbox', { name: '计划名称' }))
    .toHaveValue('门诊工作周（副本）');
  const next = drawer.getByRole('button', { name: /下一步/ });
  await next.click();
  await drawer.getByRole('button', { name: '从治疗组加入' }).click();
  await page.getByRole('combobox', { name: /治疗组/ }).click();
  await page.getByText('作业治疗组', { exact: true }).last().click();
  await expect
    .element(page.getByText('待加入 1 人 · 已在计划中 1 人'))
    .toBeVisible();
  await page.getByRole('button', { name: '加入当前成员' }).click();
  await expect.element(drawer.getByText('示例人员乙')).toBeVisible();
  await next.click();
  expect(server.post).not.toHaveBeenCalled();
  await page.getByRole('textbox', { name: /资质核验依据/ }).fill('核验记录乙');
  await page.getByRole('button', { name: '应用修改' }).click();
  await next.click();
  await drawer.getByRole('textbox', { name: /创建说明/ }).fill('下期排班');
  await drawer.getByRole('button', { name: '保存计划' }).click();
  await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(server.post).toHaveBeenCalledWith(
    'roster_console',
    'save_plan',
    expect.objectContaining({
      name: undefined,
      modified: undefined,
      plan_title: '门诊工作周（副本）',
      people: [
        { therapist: 'one', evidence: '院内核验' },
        { therapist: 'two', evidence: '核验记录乙' },
      ],
      slots: plan.slots,
    }),
  );
});

it('keeps a new plan in the drawer across steps and saves only its weekly rule', async () => {
  await page.viewport(1366, 850);
  const saved = vi.fn();
  const onClose = vi.fn();
  server.post.mockResolvedValue({ name: 'PLAN-B', revision: 1 });
  await render(
    <App>
      <PlanEditor options={options} onSaved={saved} onClose={onClose} />
    </App>,
  );
  const drawer = page.getByRole('dialog').first();
  const title = drawer.getByRole('textbox', { name: '计划名称' });
  const next = drawer.getByRole('button', { name: /下一步/ });
  await title.fill('儿童康复周班');
  await expect
    .element(drawer.getByText('测试机构', { exact: true }))
    .toBeVisible();
  await drawer.getByRole('button', { name: '下个月', exact: true }).click();
  await expect
    .element(drawer.getByPlaceholder('开始日期'))
    .toHaveValue('2027-01-01');
  await expect
    .element(drawer.getByPlaceholder('结束日期'))
    .toHaveValue('2027-01-31');
  await drawer.getByRole('combobox', { name: /医疗科室/ }).click();
  await page.getByText('康复科', { exact: true }).last().click();
  await next.click();
  await next.click();
  await expect
    .element(drawer.getByText('请至少添加一名适用人员。'))
    .toBeVisible();
  await drawer.getByRole('button', { name: /上一步/ }).click();
  await expect.element(title).toHaveValue('儿童康复周班');
  await next.click();
  await drawer.getByRole('button', { name: /添加人员|添加适用人员/ }).click();
  const modal = page.getByRole('dialog').last();
  await modal.getByRole('combobox', { name: /治疗师/ }).click();
  await page.getByText('示例人员甲', { exact: true }).last().click();
  await modal.getByRole('button', { name: '加入人员清单' }).click();
  await next.click();
  await drawer.getByRole('textbox', { name: /创建说明/ }).fill('每周常规门诊');
  await expect
    .element(drawer.getByText('2027-01-01 至 2027-01-31'))
    .toBeVisible();
  const save = drawer.getByRole('button', { name: '保存计划' });
  await save.click();
  await expect
    .element(drawer.getByText('请至少添加一个每周班次。'))
    .toBeVisible();
  await drawer.getByRole('button', { name: '为周一添加时段' }).click();
  await modal.getByRole('combobox', { name: /可安排治疗项目/ }).click();
  await page.getByText('运动训练', { exact: true }).last().click();
  await modal.getByRole('button', { name: '应用时段' }).click();
  await save.click();
  await page
    .getByRole('textbox', { name: /资质核验依据/ })
    .fill('已核对执业资质');
  await page.getByRole('button', { name: '应用修改' }).click();
  await next.click();
  await expect
    .element(drawer.getByRole('textbox', { name: /创建说明/ }))
    .toHaveValue('每周常规门诊');
  expect(server.post).not.toHaveBeenCalled();
  await save.click();
  await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(onClose).toHaveBeenCalledOnce();
  expect(server.post).toHaveBeenCalledOnce();
  expect(server.post).toHaveBeenCalledWith(
    'roster_console',
    'save_plan',
    expect.objectContaining({
      name: undefined,
      plan_title: '儿童康复周班',
      starts_on: '2027-01-01',
      ends_on: '2027-01-31',
      company: 'ORG',
      department: '康复科',
      reason: '每周常规门诊',
      people: [{ therapist: 'one', evidence: '已核对执业资质' }],
      slots: [
        {
          weekday: 0,
          start: '08:00',
          end: '12:00',
          kind: 'Work',
          projects: ['pt'],
        },
      ],
    }),
  );
}, 30000);
