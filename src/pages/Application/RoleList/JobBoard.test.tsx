import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { gaps, supplement } from '../RolePermissions/BusinessView';
import type { PermissionContext } from '../RolePermissions/service';
import { Templates } from './Governance';
import JobBoard from './JobBoard';
import { Check } from './Members';
import type { Overview } from './workspace';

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
it('数据范围单独预览并带上版本和确认令牌，切换页面不会自动扩大授权', async () => {
  const writes: string[] = [];
  const before = { mode: '沿用原授权', company: '', departments: [] };
  const after = { ...before, mode: '本部门' };
  request.mockImplementation(
    async (
      path: string,
      options: { method: string; data: { data: Record<string, unknown> } },
    ) => {
      if (path.endsWith('.overview'))
        return { message: { jobs: [job], people: 1, can_permissions: true } };
      if (path.endsWith('role_policy.scope'))
        return {
          message: {
            rule: before,
            can_edit: true,
            version: 'v1',
            modes: [before.mode, after.mode],
            companies: [],
            departments: [],
            summary: '本部门',
          },
        };
      if (options.method === 'POST') {
        writes.push(path);
        expect(options.data.data.rule).toEqual(after);
        expect(options.data.data.version).toBe('v1');
        if (path.endsWith('.preview'))
          return {
            message: {
              before,
              after,
              visible_profiles: 0,
              visible_users: 1,
              token: 't1',
            },
          };
        expect(options.data.data.token).toBe('t1');
      }
      return { message: { saved: true } };
    },
  );
  await render(
    <App>
      <JobBoard showPermissions={vi.fn()} />
    </App>,
  );
  await page.getByText('数据权限', { exact: true }).click();
  await page.getByText('查看范围').click();
  await page.getByRole('radio', { name: /本部门 本人有效医疗科室/ }).click();
  await page.getByText('核对变更').click();
  await page.getByRole('textbox', { name: '变更依据' }).fill('科室核验');
  await page.getByText('预览影响', { exact: true }).click();
  await expect
    .element(page.getByText('确认保存', { exact: true }))
    .toBeVisible();
  expect(writes).toEqual(['/api/method/rehab.role_policy.preview']);
  await page.getByText('确认保存', { exact: true }).click();
  await vi.waitFor(() =>
    expect(writes[1]).toBe('/api/method/rehab.role_policy.save'),
  );
});
it('模板差异只提交手动选择的单据到暂存区，不直接保存', async () => {
  const diff = {
    doctype: 'Rehab Order',
    label: '康复医嘱',
    before: [{ permlevel: 0, if_owner: 0, rights: { read: 1 } }],
    after: [],
    editable: true,
  };
  const stage = vi.fn();
  request.mockImplementation(async (path: string) => ({
    message: path.endsWith('compare')
      ? { changes: [diff] }
      : { data: [], version: '', can_edit: true, builtin: '1' },
  }));
  await render(
    <App>
      <Templates
        role={job.name}
        title={job.label}
        close={() => {}}
        stage={stage}
      />
    </App>,
  );
  await page.getByText('选择当前筛选下可编辑的全部对象').click();
  await page.getByText('按所选模板加入待保存').click();
  expect(stage).toHaveBeenCalledWith([diff]);
});
it('全部变更可以按操作人和风险筛选，恢复原范围时绑定原记录，导出需要预览', async () => {
  const old = {
    mode: '指定部门',
    company: '示例医院',
    departments: ['康复科'],
  };
  const current = { ...old, departments: ['综合科'] };
  const posts: string[] = [];
  let applied: Record<string, string> = {};
  request.mockImplementation(
    async (
      path: string,
      options: {
        params: Record<string, string>;
        data: { data: Record<string, unknown> };
      },
    ) => {
      if (path.endsWith('.overview'))
        return { message: { jobs: [job], people: 2 } };
      if (path.endsWith('.history')) {
        applied = options.params;
        return {
          message: {
            data: [
              {
                name: 'L2',
                job: job.name,
                event: '数据权限',
                reason: '调整科室',
                owner: 'audit',
                creation: '2026-12-16',
                high: true,
                can_restore: true,
                limits: { before: old, after: current },
              },
            ],
            can_export: true,
            more: false,
          },
        };
      }
      posts.push(path);
      const data = options.data.data;
      if (path.endsWith('.export')) {
        expect(data.filters).toMatchObject({ actor: 'audit', risk: 'high' });
        expect(data.token).toBeUndefined();
        return { message: { token: 'e1', count: 1, high: 1 } };
      }
      expect(data).toMatchObject({ version: 'L2', restore: 'L2', rule: old });
      if (path.endsWith('.preview'))
        return {
          message: {
            before: current,
            after: old,
            token: 'r1',
            visible_users: 2,
            visible_profiles: 0,
          },
        };
      expect(data.token).toBe('r1');
      return { message: { saved: true } };
    },
  );
  await render(
    <App>
      <JobBoard showPermissions={vi.fn()} />
    </App>,
  );
  await page.getByText('变更记录', { exact: true }).click();
  await page.getByText('查看全部记录').click();
  await page.getByRole('textbox', { name: '操作人账号' }).fill('audit');
  await page.getByRole('switch', { name: '仅高风险' }).click();
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await vi.waitFor(() =>
    expect(applied).toMatchObject({ actor: 'audit', risk: 'high' }),
  );
  await page.getByText('导出记录', { exact: true }).click();
  await page.getByRole('textbox', { name: '导出用途' }).fill('核查角色变更');
  await page.getByText('预览导出', { exact: true }).click();
  await expect.element(page.getByText(/含 1 条高风险变更/)).toBeVisible();
  await page.getByRole('button', { name: /取\s*消/ }).click();
  await page.getByText('恢复此前范围').click();
  await page.getByRole('textbox', { name: '变更依据' }).fill('撤销科室变更');
  await page.getByText('预览影响', { exact: true }).click();
  await page.getByText('确认保存', { exact: true }).click();
  await vi.waitFor(() =>
    expect(posts).toEqual([
      '/api/method/rehab.role_history.export',
      '/api/method/rehab.role_policy.preview',
      '/api/method/rehab.role_policy.save',
    ]),
  );
});
it('按他人任务检查账号只执行查询并展示限制', async () => {
  request.mockImplementation(
    async (
      _: string,
      options: { params: { relation?: string }; method: string },
    ) => {
      expect(options.method).toBe('GET');
      return {
        message: {
          person: { user: 'sample', display_name: '示例医生' },
          issues: [],
          scopes: [],
          special: [],
          checks: [],
          scenario: { companies: ['示例医院'], departments: ['康复科'] },
          actions: [
            {
              title: '完成接诊',
              role: job.name,
              doctype: 'Patient Encounter',
              notes:
                options.params.relation === 'other' ? ['他人接诊受限'] : [],
            },
          ],
        },
      };
    },
  );
  await render(
    <App>
      <Check
        user="sample"
        overview={{ jobs: [job] } as unknown as Overview}
        onChanged={vi.fn()}
        onClose={vi.fn()}
        showPermissions={vi.fn()}
      />
    </App>,
  );
  await page.getByText('他人接诊或任务').click();
  await page.getByText('检查场景', { exact: true }).click();
  await expect.element(page.getByText('他人接诊受限')).toBeVisible();
});
