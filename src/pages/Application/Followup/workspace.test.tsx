import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import Followup from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const options = {
  can_plan: true,
  can_review: true,
  actor: 'doc',
  source_read_allowed: true,
  server_time: '2026-12-16 10:00:00',
  timezone: 'Asia/Shanghai',
  companies: [{ name: '隔离机构' }],
};
const source = {
  name: 'task1',
  patient_name: '隔离患者',
  patient: 'P01',
  company: '隔离机构',
  node_label: '首次随访',
  due_on: '2026-12-16',
};
const settings = {
  snapshot: {
    questions: [
      {
        key: 'q1',
        label: '是否有困难',
        kind: 'YesNo',
        choices: [],
        required: true,
      },
    ],
  },
  current_patient_name: source.patient_name,
  people: { doc: '医师甲' },
};
async function view(
  initial?: 'templates' | { kind: 'Task' | 'Plan'; name: string },
) {
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <Followup initial={initial} close={() => {}} />
      </App>
    </ConfigProvider>,
  );
}
it('opens the personal due list on a small screen and requires a reason to resolve a revisit', async () => {
  await page.viewport(390, 844);
  let handled = false;
  api.mockReset().mockImplementation(async (url, { data }) => {
    if (url.endsWith('.options')) return { message: options };
    if (url.endsWith('.inbox'))
      return {
        message: {
          rows: handled
            ? []
            : [{ ...source, kind: 'revisit', record_name: 'rec1' }],
          total: handled ? 0 : 1,
          page_size: 30,
          due: 1,
          revisits: 1,
          overdue: 0,
          today: '2026-12-16',
        },
      };
    if (url.endsWith('.detail'))
      return {
        message: {
          ...settings,
          record: {
            ...source,
            name: 'rec1',
            modified: 'v1',
            status: 'Submitted',
            recorded_by: 'doc',
            outcome: 'Completed',
          },
          values: {
            method: 'Telephone',
            identity_confirmed: true,
            respondent: 'Patient',
            needs_action: 'Yes',
            summary: '随访已完成',
            action_plan: '已约定复诊',
            answers: { q1: false },
            revisit_on: '2026-12-16',
          },
        },
      };
    expect(data.action).toBe('resolve_revisit');
    expect(data.data).toMatchObject({
      name: 'rec1',
      expected_modified: 'v1',
      reason: '已人工核对安排',
    });
    handled = true;
    return { message: { accepted: true } };
  });
  await view();
  await page.getByRole('button', { name: /隔离患者/ }).click();
  await expect
    .element(page.getByText('已核实身份', { exact: false }))
    .toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: '标记提醒已处理' }).click();
  await expect.element(page.getByText('请填写实际处理情况')).toBeVisible();
  expect(handled).toBe(false);
  await page.getByPlaceholder('请填写实际情况').fill('已人工核对安排');
  await page.getByRole('button', { name: '标记提醒已处理' }).click();
  await expect.element(page.getByText('当前没有符合条件的待办')).toBeVisible();
  expect(handled).toBe(true);
});
it('creates an editable draft from the sample and keeps confirmation separate', async () => {
  await page.viewport(1366, 768);
  let draft: { rules: unknown } = { rules: {} };
  api.mockReset().mockImplementation(async (url, { data }) => {
    if (url.endsWith('.options')) return { message: options };
    if (url.endsWith('.queue'))
      return { message: { rows: [], total: 0, page_size: 30 } };
    if (url.endsWith('.detail'))
      return {
        message: {
          template: { name: 'template', status: 'Draft', ...draft },
          rules: draft.rules,
          can_publish: true,
          can_edit: true,
        },
      };
    expect(data.action).toBe('create_template');
    draft = data.data;
    return { message: { target_name: 'template', accepted: true } };
  });
  await view('templates');
  await page.getByRole('button', { name: '新建模板' }).click();
  await page
    .getByPlaceholder('填写本机构随访制度或经确认的使用依据')
    .fill('隔离测试');
  await page.getByRole('button', { name: '保存模板草稿' }).click();
  await expect
    .element(page.getByRole('button', { name: '审核发布' }))
    .toBeVisible();
  expect(draft).toMatchObject({
    company: '隔离机构',
    rules: {
      schema: 'rehab-followup-v2',
      mode: 'Nodes',
      interval_days: null,
      repeat_count: null,
      nodes: [{ key: expect.stringMatching(/^n/), offset_days: 0 }],
      questions: expect.arrayContaining([
        {
          key: expect.stringMatching(/^q/),
          kind: 'Text',
          required: true,
          label: expect.any(String),
          choices: [],
        },
      ]),
    },
  });
  expect(
    api.mock.calls.filter(([url]) => url.endsWith('.command')),
  ).toHaveLength(1);
});
it('saves a negative response without converting it to blank and reloads the draft before archiving', async () => {
  await page.viewport(1366, 768);
  let saved: Record<string, unknown> | undefined;
  api.mockReset().mockImplementation(async (url, { data }) => {
    if (url.endsWith('.options')) return { message: options };
    if (url.endsWith('.detail'))
      return {
        message: {
          ...settings,
          task: { ...source, status: 'Pending', assigned_to: 'doc' },
          plan: { title: '出院回访', contact_basis: '隔离验证' },
          contact: {},
          inpatient_record: 'IP-1',
          source_valid: true,
          history: [],
          capabilities: { can_record: true },
          draft: saved
            ? {
                record: { name: 'R1', modified: 'v2', outcome: 'Completed' },
                values: saved,
              }
            : null,
        },
      };
    expect(data.action).toBe('save_record');
    saved = data.data.values;
    return { message: { accepted: true } };
  });
  await view({ kind: 'Task', name: 'task1' });
  await page.getByText('成功联系').click();
  await page.getByRole('combobox', { name: '联系对象' }).click();
  await page.getByText('患者本人').click();
  await page.getByText('否', { exact: true }).last().click();
  await page.getByText('需要后续处置').click();
  await expect.element(page.getByText('复诊提醒日期（选填）')).toBeVisible();
  await page.getByRole('button', { name: '保存记录草稿' }).click();
  await expect
    .element(page.getByRole('button', { name: '确认归档' }))
    .toBeVisible();
  expect(saved).toMatchObject({
    answers: { q1: false },
    outcome: 'Completed',
    needs_action: 'Yes',
    performed_at: null,
  });
  expect(saved).not.toHaveProperty('revisit_on');
});
it('keeps the hospital date and authorization in a plan and reuses the request after a lost reply', async () => {
  await page.viewport(1366, 768);
  const ids: string[] = [];
  const rules = {
    mode: 'Nodes',
    schema: 'rehab-followup-v2',
    interval_days: null,
    repeat_count: null,
    nodes: [{ key: 'n01', label: '出院后核对', offset_days: 0 }],
    questions: [],
  };
  const template = {
    title: '回访',
    name: 'TPL',
    followup_type: '常规',
    version: 1,
    reference: '隔离验收',
  };
  const plan = {
    ...source,
    name: 'plan',
    title: '患者计划',
    followup_type: '常规',
    modified: 'rev1',
    status: 'Draft',
    starts_on: '2026-12-18',
    assigned_to: 'doc',
    assigned_role: 'Rehab Physician',
    inpatient_record: 'IP1',
    contact_basis: '仅隔离测试',
  };
  api.mockReset().mockImplementation(async (url, { data }) => {
    if (url.endsWith('.options'))
      return {
        message: {
          ...options,
          templates: [template],
          assignees: [
            { name: 'doc', role: 'Rehab Physician', full_name: '医师甲' },
          ],
          source: {
            ...source,
            discharged_at: '2026-12-16 09:00:00',
            inpatient_record: 'IP1',
          },
        },
      };
    if (url.endsWith('.detail'))
      return {
        message:
          data.doctype === 'Rehab Followup Plan'
            ? {
                ...settings,
                plan,
                policy: { rules, template },
                tasks: [],
                source_valid: true,
                capabilities: { can_manage: true, can_confirm: true },
              }
            : { template, rules },
      };
    if (url.endsWith('.receipt')) return { message: { found: false } };
    expect(data.action).toBe('update_plan');
    expect(data.data).toMatchObject({
      expected_modified: 'rev1',
      contact_basis: '仅隔离测试',
      template: 'TPL',
      starts_on: '2026-12-18',
    });
    ids.push(data.request_id);
    if (ids.length === 1) throw new Error('network');
    return { message: { accepted: true, target_name: 'plan' } };
  });
  await view({ kind: 'Plan', name: 'plan' });
  await page.getByRole('button', { name: '编辑计划草稿' }).click();
  const save = page.getByRole('button', { name: '保存计划草稿' });
  await save.click();
  await vi.waitFor(() => expect(ids).toHaveLength(1));
  await save.click();
  await expect
    .element(page.getByRole('button', { name: '确认并生成随访任务' }))
    .toBeVisible();
  expect(ids).toEqual([ids[0], ids[0]]);
});
