import { App, ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import GoalAnalysis, { analyseGoals } from './GoalAnalysis';
import PlanConsult from './PlanConsult';
import type { Plan } from './pathway';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const scope = {
  patient: 'P-001',
  key: 'pe:VISIT-001',
  episode: 'E-001',
  plan: 'plan1',
};
const target = {
  patientName: '示例患者',
  scope,
  canOpen: true,
  plan: {
    name: 'plan1',
    modified: 'm1',
    title: '功能恢复训练',
    revision: 1,
  } as Plan,
};
const row = {
  ...scope,
  name: 'C-001',
  modified: 'm2',
  title: '步行目标复评讨论',
  patient_name: '示例患者',
  company: '示例医院',
  status: 'In Progress',
  plan_title: '功能恢复训练',
  revision: 1,
  host: '示例医师',
  own: true,
  confirmed: false,
  count: 1,
  total: 2,
  due_at: '2026-12-30 12:00:00',
};
const detail = {
  ...row,
  writable: true,
  current: true,
  plan_status: 'Effective',
  question: '本阶段目标是否需要调整？',
  starts_on: '2026-12-01',
  ends_on: '2026-12-31',
  goals: ['步行能力', '平衡能力'],
  items: [
    {
      line: 1,
      therapy_type: '运动功能训练',
      sessions: 6,
      frequency: '每周 2 次',
      purpose: '步行训练',
    },
  ],
  participants: [
    {
      seat: 1,
      label: '示例医师',
      role: '医师',
      discipline: '方案主持医师',
      me: true,
    },
    {
      seat: 2,
      label: '示例治疗师',
      role: '治疗师',
      discipline: '步行功能',
      revision: 1,
      opinion: {
        opinion: '已完成本阶段功能观察，建议按期复评。',
        confirmed_at: '2026-12-21 10:00:00',
      },
    },
  ],
};
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
async function mount(content: ReactNode, width = 1366) {
  await page.viewport(width, 900);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>{content}</App>
    </ConfigProvider>,
  );
}
it('requires personal confirmation and reuses the request after a lost response', async () => {
  const sent: Record<string, unknown>[] = [];
  api.mockImplementation(async (url, options) => {
    if (url.endsWith('.inbox')) return { message: { items: [row] } };
    if (url.endsWith('.detail'))
      return { message: { ...detail, confirmed: sent.length > 1 } };
    sent.push(options.data.data);
    if (sent.length === 1) throw Error();
    return { message: { name: row.name } };
  });
  await mount(<PlanConsult />);
  await button('我的会诊').click();
  await button('查看会诊').click();
  await expect.element(page.getByText(detail.question)).toBeVisible();
  expect(button('形成结论').elements()).toHaveLength(0);
  await button('填写本人意见').click();
  await page.getByRole('textbox', { name: /本人专业意见/ }).fill('按期复查');
  await button('确认本人意见').click();
  await expect.element(page.getByText('请先核对并勾选确认')).toBeVisible();
  expect(sent).toHaveLength(0);
  await page.getByRole('checkbox').click();
  await button('确认本人意见').click();
  await expect.element(page.getByText(/填写内容已保留/)).toBeVisible();
  await button('确认本人意见').click();
  await expect.element(button('修订本人意见')).toBeVisible();
  expect(sent).toHaveLength(2);
  expect(sent[0]).toMatchObject({
    ...scope,
    name: row.name,
    modified: row.modified,
    confirmed: true,
    opinion: '按期复查',
    action: 'opinion',
    request: expect.any(String),
  });
  expect(sent[1]).toEqual(sent[0]);
});
it('requires a selected authorized colleague and direction for the reviewed plan', async () => {
  api.mockImplementation(async (url) => ({
    message: url.endsWith('.inbox')
      ? { items: [] }
      : {
          items: [
            {
              value: 'therapy@example.invalid',
              label: '示例治疗师',
              role: '治疗师',
            },
          ],
          now: '2026-12-01 12:00:00',
        },
  }));
  await mount(<PlanConsult target={target} />);
  await button('方案会诊').click();
  await page.getByRole('textbox', { name: /会诊主题/ }).fill('目标复核');
  await page.getByRole('combobox', { name: /邀请医师或治疗师/ }).click();
  await page.getByText(/示例治疗师 · 治疗师/).click();
  await page
    .getByRole('textbox', { name: /示例治疗师 · 协作方向/ })
    .fill('功能变化');
  await button('发起会诊').click();
  await expect.element(page.getByText('请选择反馈期限')).toBeVisible();
  await page
    .getByRole('textbox', { name: /需要共同讨论的问题/ })
    .fill('复核目标');
  await page
    .getByRole('textbox', { name: /反馈期限/ })
    .fill('2026-12-23 16:00:00');
  await userEvent.keyboard('{Enter}');
  await page.getByRole('checkbox').click();
  const before = api.mock.calls.length;
  await button('发起会诊').click();
  await expect
    .poll(
      () =>
        api.mock.calls
          .slice(before)
          .find(([url]) => url.endsWith('.change'))?.[1].data.data,
    )
    .toMatchObject({
      ...scope,
      action: 'open',
      title: '目标复核',
      modified: 'm1',
      due_at: '2026-12-23 16:00:00',
      members: [{ user: 'therapy@example.invalid', discipline: '功能变化' }],
    });
});
it('rejects details belonging to a different patient', async () => {
  api.mockImplementation(async (url) => ({
    message: url.endsWith('.inbox')
      ? { items: [row] }
      : { ...detail, patient: 'wrong' },
  }));
  await mount(<PlanConsult />);
  await button('我的会诊').click();
  await button('查看会诊').click();
  await expect.element(page.getByRole('alert')).toBeVisible();
  expect(button('填写本人意见').elements()).toHaveLength(0);
});
it('only opens a draft adjustment on an explicit action in the same plan', async () => {
  const revise = vi.fn();
  api.mockImplementation(async (url) => ({
    message: url.endsWith('.inbox')
      ? { items: [row] }
      : {
          ...detail,
          writable: false,
          status: 'Completed',
          decision: {
            result: 'revise',
            note: '复查后调整',
            at: '2026-12-21 10:00:00',
          },
        },
  }));
  await mount(<PlanConsult target={{ ...target, revise }} />);
  await button('方案会诊').click();
  await button('查看会诊').click();
  await button('按会诊意见调整').click();
  expect(revise).toHaveBeenCalledWith('会诊 C-001 · 复查后调整');
});
const goals = [
  'Achieved',
  'Partially Achieved',
  'Not Achieved',
  undefined,
  'Achieved',
].map((outcome, i) => ({
  title: ['改善步行能力', '平衡训练', '上肢活动', '生活自理', '关节活动'][i],
  name: String(i),
  target: '本阶段功能目标',
  due_on: '2026-12-18',
  outcome,
  goal_type: i ? 'Short Term' : 'Long Term',
  evaluation_restricted: i === 4,
}));
it('separates restricted, overdue and unassessed goals from the denominator', async () => {
  const today = '2026-12-21';
  expect(analyseGoals(goals, today)).toMatchObject({
    achieved: 33,
    coverage: 75,
    counts: [1, 1, 1, 1, 1, 3],
  });
  expect(analyseGoals(goals.slice(4), today)).toMatchObject({
    achieved: null,
    coverage: null,
  });
  await mount(
    <GoalAnalysis goals={goals} today={today} scope="步行训练 · V2 关联目标" />,
  );
  await button('目标达成分析').click();
  await expect.element(page.getByText('33%')).toBeVisible();
  await page.getByRole('button', { name: /已逾期/ }).click();
  await expect.element(page.getByText('已逾期 · 3 项')).toBeVisible();
  expect(page.getByText('关节活动').elements()).toHaveLength(0);
});

it('keeps the analysis and overdue filters within a phone viewport', async () => {
  await mount(
    <GoalAnalysis goals={goals} today="2026-12-21" scope="隔离目标" />,
    390,
  );
  await button('目标达成分析').click();
  await expect.element(page.getByText('33%')).toBeVisible();
  const panel = page.getByRole('dialog').element();
  expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
  expect(
    page
      .getByRole('button', { name: /已逾期/ })
      .element()
      .getBoundingClientRect().right,
  ).toBeLessThanOrEqual(390);
});
