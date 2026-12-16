import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { gaps, supplement } from '../RolePermissions/BusinessView';
import type { PermissionContext } from '../RolePermissions/service';
import JobBoard from './JobBoard';

const request = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request, history: {} }));
const feature = {
  feature: '康复医嘱',
  doctype: 'Rehab Order',
  required: ['read', 'create'],
  missing: ['create'],
};
const job = {
  name: 'Rehab Physician',
  label: '开单医师',
  can_assign: true,
  editable: true,
  members: 0,
  names: [],
  description: '接诊、开立医嘱',
  scope: '本人接诊',
  features: [feature],
};
it('分开呈现未授权与零成员，岗位对比不改变权限', async () => {
  request.mockResolvedValue({
    message: {
      jobs: [
        job,
        { ...job, name: 'Rehab Therapist', label: '康复治疗师', members: null },
      ],
      people: 0,
      can_permissions: true,
    },
  });
  await render(
    <App>
      <JobBoard showPermissions={vi.fn()} />
    </App>,
  );
  await expect.element(page.getByText('成员不可见')).toBeVisible();
  await expect.element(page.getByText('0 位成员')).toBeVisible();
  await page.getByText('岗位对比', { exact: true }).click();
  await expect.element(page.getByText('业务依赖')).toBeVisible();
  expect(request.mock.calls.every(([, r]) => r.method === 'GET')).toBe(true);
});
it('人员变更在填写依据和预览两步后才提交，且带有预览令牌', async () => {
  const p = {
    user: 'test@example.invalid',
    display_name: '医师甲',
    user_enabled: 1,
    jobs: [],
  };
  const writes: string[] = [];
  request.mockImplementation(
    async (
      path: string,
      options: { method: string; data: { data: { token: string } } },
    ) => {
      const key = path.split('.').at(-1) || '';
      if (options.method === 'POST') writes.push(key);
      if (key === 'overview')
        return { message: { jobs: [job], people: 0, can_permissions: true } };
      if (key === 'people') return { message: { data: [p], total: 1 } };
      if (key === 'preview')
        return {
          message: {
            token: 'random',
            changes: [
              { user: p.user, before: [], after: [job.name], warnings: [] },
            ],
          },
        };
      if (key === 'apply_change')
        expect(options.data.data.token).toBe('random');
      return { message: { saved: 1 } };
    },
  );
  await page.viewport(1280, 820);
  await render(
    <App>
      <JobBoard showPermissions={vi.fn()} />
    </App>,
  );
  await page.getByText('管理成员').click();
  await page.getByText('添加成员', { exact: true }).click();
  await expect.element(page.getByText('医师甲')).toBeVisible();
  await page.getByRole('checkbox').last().click();
  await page.getByText('添加到岗位').click();
  await page.getByRole('textbox', { name: '办理依据' }).fill('科室轮转');
  await page.getByText('预览变更', { exact: true }).click();
  await expect
    .element(page.getByText('确认添加成员', { exact: true }))
    .toBeVisible();
  expect(writes).toEqual(['preview']);
  await page.getByText('确认添加成员', { exact: true }).click();
  await vi.waitFor(() => expect(writes).toEqual(['preview', 'apply_change']));
});
it('岗位基准只补缺失项，保留额外规则，不能扩大仅创建者权限', () => {
  const ctx: PermissionContext = {
    label: feature.feature,
    doctype: feature.doctype,
    version: '1',
    can_edit: true,
    source: 'custom',
    rights: ['read', 'create', 'export'],
    fields: [],
    levels: [
      {
        level: 0,
        rights: ['read', 'create', 'export'],
        owner_rights: ['read'],
      },
    ],
    rules: [
      { permlevel: 0, if_owner: 0, rights: { read: 1, create: 0, export: 1 } },
    ],
  };
  const result = supplement(ctx, feature);
  expect(result[0].rights).toEqual({ read: 1, create: 1, export: 1 });
  expect(gaps(ctx.rules, feature)).toEqual(['create']);
  ctx.rules[0].if_owner = 1;
  expect(() => supplement(ctx, feature)).toThrow(/创建者/);
});
