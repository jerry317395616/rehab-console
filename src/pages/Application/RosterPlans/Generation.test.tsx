import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import Generation from './Generation';
import RosterPlans from './index';
import type { Plan, PreviewRow } from './service';

const tx = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn(), history: { push: tx.push } }));
vi.mock('../ChargeCatalog/service', async (original) => ({
  ...(await original<typeof import('../ChargeCatalog/service')>()),
  get: tx.get,
  post: tx.post,
}));
const plan: Plan = {
  name: 'PLAN-QA',
  plan_title: '神经康复 · 常规周班',
  company: '示例医院',
  department: '神经康复科',
  starts_on: '2026-12-07',
  ends_on: '2027-02-28',
  site_today: '2026-12-07',
  site_timezone: 'Asia/Shanghai',
  modified: 'v2',
  revision: 2,
  enabled: 1,
  can_create: true,
  can_write: true,
  can_generate: true,
  can_view_generated: true,
  people: [
    {
      therapist: 'example@example.test',
      person: '周治疗师',
      evidence: '院内核验',
    },
  ],
  slots: [],
  people_count: 1,
  slots_count: 2,
  staff_summary: ['周治疗师'],
  project_summary: ['步态训练'],
  weekdays: [0],
  weekly_slots: [
    { weekday: 0, start: '08:00', end: '10:00', kind: 'Work' },
    { weekday: 0, start: '13:00', end: '15:00', kind: 'Duty' },
  ],
  staff_choices: [{ value: 'example@example.test', label: '周治疗师' }],
  project_choices: [],
};
const row: PreviewRow = {
  key: 'monday-1',
  person: '周治疗师',
  work_date: '2026-12-07',
  starts_at: '2026-12-07 08:00:00',
  ends_at: '2026-12-07 10:00:00',
  work_kind: 'Work',
  projects: ['步态训练'],
  issue: '',
  status: 'Ready',
  previous_revisions: [],
};
const ready = {
  rows: [row],
  counts: { Ready: 1, Blocked: 0, Past: 0, Existing: 0 },
  token: 'preview-v2',
  revision: 2,
  can_confirm: true,
};
beforeEach(() => {
  tx.get.mockReset();
  tx.post.mockReset();
  tx.push.mockReset();
  tx.get.mockImplementation(async (_m, method) =>
    method === 'get_plan'
      ? plan
      : method === 'get_options'
        ? {
            companies: [],
            departments: [],
            can_create: true,
            site_today: plan.site_today,
          }
        : {
            data: method === 'get_plans' ? [plan] : [],
            total: method === 'get_plans' ? 1 : 0,
            success: true,
          },
  );
});

it.each([1440, 390])(
  'opens generation directly from the scoped plan row at %i px and shows the generated records',
  async (width) => {
    await page.viewport(width, 900);
    tx.post.mockImplementation(async (_m, method) =>
      method === 'preview_generation'
        ? ready
        : { created: 1, skipped: 0, shifts: 1 },
    );
    await render(
      <App>
        <RosterPlans />
      </App>,
    );
    const entry = page.getByRole('button', {
      name: plan.plan_title,
      exact: true,
    });
    await entry.click();
    const overview = page.getByRole('region', { name: '计划排班概览' });
    await expect
      .element(overview.getByRole('button', { name: '编辑', exact: true }))
      .toBeVisible();
    expect(overview.element().textContent).toContain('周治疗师');
    expect(overview.element().textContent).toContain('步态训练');
    expect(overview.element().textContent).toContain('13:00–15:00');
    expect(
      overview.element().getBoundingClientRect().right,
    ).toBeLessThanOrEqual(width + 1);
    await page.getByRole('button', { name: '生成排班', exact: true }).click();
    const modal = page.getByRole('dialog');
    await modal
      .getByRole('textbox', { name: '生成说明' })
      .fill('科室核对本周排班');
    await modal.getByRole('button', { name: '预览排班', exact: true }).click();
    await expect
      .poll(() => tx.post.mock.calls[0]?.[2])
      .toMatchObject({
        starts_on: '2026-12-07',
        ends_on: '2026-12-13',
        modified: 'v2',
        therapists: ['example@example.test'],
      });
    await expect
      .element(modal.getByRole('button', { name: '确认生成' }))
      .toBeVisible();
    expect(modal.element().scrollWidth).toBeLessThanOrEqual(width + 1);
    await modal.getByRole('textbox', { name: '生成说明' }).fill('改为最终确认');
    await expect
      .element(modal.getByRole('button', { name: '确认生成' }))
      .not.toBeInTheDocument();
    await modal.getByRole('button', { name: '预览排班', exact: true }).click();
    await modal.getByRole('button', { name: '确认生成' }).click();
    await expect
      .element(modal.getByRole('heading', { name: '已生成 1 条排班明细' }))
      .toBeVisible();
    expect(
      tx.post.mock.calls
        .filter(([, m]) => m === 'confirm_generation')
        .map(([, , payload]) => payload),
    ).toEqual([{ token: 'preview-v2' }]);
    await modal.getByRole('button', { name: '查看生成明细' }).click();
    await expect
      .element(page.getByRole('tab', { name: '生成记录' }))
      .toHaveAttribute('aria-selected', 'true');
  },
);
it('explains an existing shift conflict, filters its row and opens the authorized detail directory for that day', async () => {
  const blocked = {
    ...row,
    status: 'Blocked',
    issue: '与已有排班冲突',
    issue_detail: {
      target: 'roster_details',
      instruction: '核对已有班次',
      starts_at: '2026-12-07 09:30',
      ends_at: '2026-12-07 11:00',
    },
  };
  tx.post.mockResolvedValue({
    ...ready,
    can_confirm: false,
    counts: { ...ready.counts, Blocked: 1 },
    rows: [blocked, { ...row, key: 'other' }],
  });
  await render(
    <App>
      <Generation
        name={plan.name}
        links={{ roster_details: '/apps/slots' }}
        onOpenPlan={vi.fn()}
        onSaved={vi.fn()}
        onClose={vi.fn()}
      />
    </App>,
  );
  const modal = page.getByRole('dialog');
  await modal.getByRole('textbox', { name: '生成说明' }).fill('核对班次');
  await modal.getByRole('button', { name: '预览排班', exact: true }).click();
  await expect
    .element(modal.getByRole('button', { name: '存在问题 1' }))
    .toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(modal.getByText('冲突时段 2026-12-07 09:30 至 2026-12-07 11:00'))
    .toBeVisible();
  await expect
    .element(modal.getByRole('button', { name: '确认生成' }))
    .not.toBeInTheDocument();
  await modal.getByRole('button', { name: '查看排班明细' }).click();
  await page.getByRole('button', { name: '放弃修改' }).click();
  await expect.poll(() => tx.push.mock.calls.length).toBe(1);
  const url = new URL(tx.push.mock.calls[0][0], 'https://example.test');
  expect(url.searchParams.get('day')).toBe(row.work_date);
  expect(url.searchParams.get('keyword')).toBe(row.person);
});
it('keeps a readonly plan visible while withholding all write controls', async () => {
  tx.get.mockImplementation(async (_m, method) =>
    method === 'get_options'
      ? {
          site_today: plan.site_today,
          companies: [],
          departments: [],
          can_create: false,
        }
      : {
          data: [
            {
              ...plan,
              can_create: false,
              can_write: false,
              can_generate: false,
            },
          ],
          total: 1,
          success: true,
        },
  );
  await render(
    <App>
      <RosterPlans />
    </App>,
  );
  await expect
    .element(page.getByRole('button', { name: plan.plan_title }))
    .toBeVisible();
  await page.getByRole('button', { name: plan.plan_title }).click();
  await expect
    .element(page.getByRole('button', { name: /计划详情/ }))
    .toBeVisible();
  for (const name of [
    '新增排班计划',
    '编辑',
    '生成排班',
    plan.plan_title + '的更多操作',
  ])
    await expect
      .element(page.getByRole('button', { name, exact: true }))
      .not.toBeInTheDocument();
  expect(tx.post).not.toHaveBeenCalled();
});
it('switches schedule context and applies the keyword filter without retaining a vanished selection', async () => {
  await page.viewport(1366, 850);
  const retired = {
    ...plan,
    name: 'ARCHIVED',
    plan_title: '停用周班',
    enabled: 0,
    can_generate: false,
    weekly_slots: [{ weekday: 2, start: '11:30', end: '14:00', kind: 'Rest' }],
  };
  tx.get.mockImplementation(async (_module, method, params = {}) => {
    if (method === 'get_options')
      return {
        can_create: true,
        companies: [],
        departments: [],
        site_today: plan.site_today,
      };
    const rows = params.keyword === '无结果' ? [] : [plan, retired];
    return { data: rows, total: rows.length, success: true };
  });
  await render(
    <App>
      <RosterPlans />
    </App>,
  );
  const overview = page.getByRole('region', { name: '计划排班概览' });
  await expect
    .element(overview.getByRole('button', { name: '生成排班' }))
    .toBeVisible();
  await page
    .getByRole('button', { name: retired.plan_title, exact: true })
    .click();
  await expect.element(overview.getByText('11:30–14:00')).toBeVisible();
  await expect
    .element(overview.getByRole('button', { name: '生成排班' }))
    .not.toBeInTheDocument();
  await page.getByRole('textbox', { name: '计划名称查询' }).fill('无结果');
  await page.getByRole('button', { name: '搜索计划', exact: true }).click();
  await expect.element(page.getByText('没有符合条件的计划')).toBeVisible();
  await expect.element(overview).not.toBeInTheDocument();
});
