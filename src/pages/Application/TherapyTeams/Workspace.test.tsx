import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TherapyTeams from './index';
import { active, payload, type Team } from './service';

const server = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  push: vi.fn(),
}));
vi.mock('@umijs/max', () => ({
  request: vi.fn(),
  history: { push: server.push },
}));
vi.mock('../ChargeCatalog/service', async (original) => ({
  ...(await original<typeof import('../ChargeCatalog/service')>()),
  ...server,
}));
const date = '2026-12-18';
const team: Team = {
  name: 'T',
  team_name: '康复一组',
  company: '医院',
  department: '康复科',
  enabled: 1,
  modified: 'v1',
  can_edit: true,
  team_lead: 'A',
  leader: '示例甲',
  formal_users: ['A', 'B'],
  member_count: 2,
  members: [
    {
      name: 'a',
      therapist: 'A',
      person: '示例甲',
      member_role: 'Mentor',
      valid_from: date,
    },
    {
      name: 'b',
      therapist: 'B',
      person: '示例乙',
      member_role: 'Member',
      valid_from: date,
    },
  ],
};
beforeEach(async () => {
  await page.viewport(1366, 768);
  server.post.mockReset();
  server.get.mockReset();
  server.push.mockReset();
  server.get.mockImplementation(async (_, method, p) => {
    if (method === 'get_options')
      return {
        site_today: date,
        can_create: true,
        companies: [{ value: '医院', label: '医院' }],
        departments: [{ value: '康复科', label: '康复科' }],
      };
    if (method === 'get_teams') return { total: 1, data: [team] };
    if (method === 'people')
      return [
        { value: 'A', label: '示例甲', formal: true },
        { value: 'B', label: '示例乙', formal: true },
      ];
    if (method === 'overview')
      return {
        date: p.date,
        team,
        first: '2026-12-14',
        can_load: false,
        alerts: [],
        pending: null,
        stats: {
          A: { available: null, used: null, booked: null, pending: null },
          B: { available: null, used: null, booked: null, pending: null },
        },
        slots: null,
        projects: [
          {
            label: '步态训练',
            value: 'P',
            people: [
              {
                therapist: 'A',
                person: '示例甲',
                reason: '岗位不符',
                scheduled: null,
              },
            ],
          },
        ],
      };
    throw Error(method);
  });
});
it('计算含起止日的在组状态，提交只带业务字段', () => {
  const m = { ...team.members[0], valid_to: date };
  expect(active(m, date)).toBe(true);
  expect(active(m, '2026-12-19')).toBe(false);
  expect(payload(team, '测试').members[0]).not.toHaveProperty('person');
});
it('从工作区查看匹配失败原因，交接跳转保留治疗组', async () => {
  await render(
    <App>
      <TherapyTeams links={{ dispatch: '/dispatch' }} />
    </App>,
  );
  await page.getByRole('tab', { name: '项目覆盖' }).click();
  await page.getByRole('button', { name: '核对人员' }).click();
  await expect
    .element(page.getByText('岗位不符', { exact: true }))
    .toBeVisible();
  await page.getByRole('dialog').getByRole('button').first().click();
  await page.getByRole('button', { name: '查看分派与交接' }).click();
  expect(server.push).toHaveBeenCalledWith('/dispatch?team=T');
  expect(server.post).not.toHaveBeenCalled();
});
it.each([true, false])(
  '有阻断项时不可确认，预览成功后再保存 %s',
  async (blocked) => {
    server.post
      .mockResolvedValueOnce({
        review: 'snapshot',
        impact: {
          changed: 0,
          tasks: 0,
          bookings: 0,
          slots: 0,
          mentoring: 0,
          dispatch: 0,
          assignments: 0,
        },
        blockers: blocked ? ['有未完结任务'] : [],
      })
      .mockResolvedValueOnce({ name: 'T' });
    await render(
      <App>
        <TherapyTeams />
      </App>,
    );
    await page.getByRole('button', { name: '管理成员' }).click();
    await page.getByRole('button', { name: '下一步' }).click();
    await page.getByPlaceholder('填写本次变更原因').fill('成员核对');
    await page.getByRole('button', { name: '预览变更' }).click();
    const confirm = page.getByRole('button', { name: '确认保存' });
    await expect.element(confirm).toBeVisible();
    expect(server.post).toHaveBeenCalledExactlyOnceWith(
      'team_console',
      'preview',
      expect.objectContaining({ modified: 'v1' }),
    );
    if (blocked) await expect.element(confirm).toBeDisabled();
    else {
      await confirm.click();
      await vi.waitFor(() =>
        expect(server.post).toHaveBeenLastCalledWith(
          'team_console',
          'save_team',
          expect.objectContaining({ review: 'snapshot', modified: 'v1' }),
        ),
      );
    }
  },
);
it('手机卡片展示当天成员，切换日期按站点日期重新查询', async () => {
  await page.viewport(390, 844);
  await render(
    <App>
      <TherapyTeams />
    </App>,
  );
  const first = page.getByRole('button', { name: '示例甲' });
  await expect.element(first).toBeVisible();
  const row = first.element().closest('tr');
  if (!row) throw Error('没有人员行');
  expect(getComputedStyle(row).display).toBe('grid');
  expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: '后一天' }).click();
  await vi.waitFor(() =>
    expect(server.get).toHaveBeenCalledWith('team_workspace', 'overview', {
      name: 'T',
      date: '2026-12-19',
    }),
  );
});
