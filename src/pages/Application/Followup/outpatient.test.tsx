import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import OutpatientInbox from './OutpatientInbox';
import OutpatientPlan from './OutpatientPlan';
import { contactValues } from './Record';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const scope = { patient: 'P01', encounter: 'pe:V1', episode: 'C01' };
const source = {
  ...scope,
  patient_name: '门诊隔离患者',
  company: '隔离机构',
  course: '疗程一',
  physician: '测试医师',
  modified: 'c1',
  now: '2026-12-21 14:10:00',
  closed_at: '2026-12-19 10:00:00',
  history: [],
  timezone: 'Asia/Shanghai',
};
const draft = {
  status: 'Draft',
  title: '阶段随访',
  basis: '已获联系授权',
  purpose: '了解恢复情况',
  due_on: '2026-12-21',
  modified: 'v1',
};
const active = { ...draft, status: 'Active', modified: 'v2' };
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
async function view(inbox = false) {
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        {inbox ? (
          <OutpatientInbox close={() => {}} />
        ) : (
          <OutpatientPlan scope={scope} report={() => {}} />
        )}
      </App>
    </ConfigProvider>,
  );
}
it('filters due plans by hospital day and keeps unsaved contact entries on return', async () => {
  await page.viewport(390, 844);
  api.mockReset().mockImplementation(async (url, { params }) => {
    if (url.endsWith('.inbox'))
      return {
        message: {
          counts: {
            due: 1,
            all: 1,
            overdue: 0,
            week: 0,
            active: 1,
            history: 0,
            today: 1,
            revisit: 0,
            draft: 0,
          },
          today: '2026-12-21',
          rows: params.bucket === 'today' ? [{ ...source, ...active }] : [],
          page_size: 20,
          total: 1,
        },
      };
    expect(params).toEqual(scope);
    return { message: { ...source, plan: active } };
  });
  await view(true);
  await page.getByRole('button', { name: /今日到期/ }).click();
  await page.getByRole('button', { name: /门诊隔离患者/ }).click();
  await button('登记随访').click();
  await page.getByText('未接通', { exact: true }).click();
  await page.getByLabelText('联系情况或未完成原因').fill('无人接听');
  await button('返回待办').click();
  await button('继续编辑').click();
  await expect
    .element(page.getByLabelText('联系情况或未完成原因'))
    .toHaveValue('无人接听');
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  expect(api.mock.calls.every(([, c]) => c.method === 'GET')).toBe(true);
});
it('edits a draft, checks activation separately, and excludes fields from earlier actions', async () => {
  await page.viewport(1366, 768);
  const commands: unknown[] = [];
  api.mockReset().mockImplementation(async (url, { data }) => {
    if (url.endsWith('.workspace'))
      return { message: { ...source, plan: draft } };
    const command = data.data;
    commands.push(command);
    return {
      message: {
        ...source,
        plan:
          command.action === 'draft'
            ? { ...draft, ...command.fields, modified: 'edited' }
            : active,
      },
    };
  });
  await view();
  await button('修改草稿').click();
  await page.getByLabelText('随访重点').fill('核对执行情况');
  await button('保存计划草稿').click();
  await button('核对启用').click();
  await button('确认启用').click();
  await expect.element(page.getByText('请先完成核对')).toBeVisible();
  expect(commands).toHaveLength(1);
  await page.getByRole('checkbox', { name: /已核对本次接诊/ }).click();
  await button('确认启用').click();
  await button('登记随访').click();
  await expect
    .element(page.getByRole('checkbox', { name: /已核对本次联系/ }))
    .not.toBeChecked();
  expect(commands).toMatchObject([
    {
      ...scope,
      version: 'c1',
      action: 'draft',
      expected: 'v1',
      fields: { purpose: '核对执行情况', due_on: '2026-12-21' },
    },
    {
      ...scope,
      action: 'activate',
      expected: 'edited',
      fields: { confirmed: true },
    },
  ]);
});
it('shows home guidance only after verification and removes it on switching contacts', async () => {
  await page.viewport(1366, 768);
  api.mockReset().mockResolvedValue({ message: { ...source, plan: active } });
  await view();
  await button('登记随访').click();
  await page.getByText('成功联系').click();
  await page.getByRole('combobox', { name: /联系对象/ }).click();
  await page.getByText('患者本人').click();
  await expect.element(page.getByText('居家康复指导')).not.toBeInTheDocument();
  await page.getByText('是', { exact: true }).click();
  await page.getByLabelText('实际指导内容').fill('本次沟通内容');
  await page.getByRole('combobox', { name: /联系对象/ }).click();
  await page.getByText('监护人').click();
  await expect.element(page.getByText('居家康复指导')).not.toBeInTheDocument();
  await page.getByText('是', { exact: true }).click();
  await expect.element(page.getByLabelText('实际指导内容')).toHaveValue('');
  expect(
    contactValues({
      answers: {},
      outcome: 'NoAnswer',
      identity_confirmed: true,
      respondent: 'Guardian',
      home: { program: 'x', precautions: 'y', feedback: '' },
    }),
  ).not.toHaveProperty('home');
});
it('retries the same review safely without recording an actual encounter for a blank reference', async () => {
  await page.viewport(1366, 768);
  const changes: string[] = [];
  api.mockReset().mockImplementation(async (url, { data }) => {
    if (url.endsWith('.workspace'))
      return {
        message: {
          ...source,
          plan: { ...active, due_on: null, revisit_on: '2026-12-22' },
        },
      };
    expect(data.data.fields).toEqual({ reason: '人工核对', encounter: '' });
    changes.push(data.data.request);
    if (changes.length === 1) throw new Error('offline');
    return {
      message: {
        ...source,
        plan: { ...active, due_on: null },
        history: [
          {
            sequence: 1,
            action: 'review',
            visit_checked: false,
            reviewed_on: '2026-12-22',
          },
        ],
      },
    };
  });
  await view();
  await button('核对复诊').click();
  await page.getByLabelText('复诊提醒处理说明').fill('人工核对');
  await page.getByRole('checkbox', { name: /已核对患者/ }).click();
  await button('确认处理提醒').click();
  await expect
    .element(page.getByText('内容仍保留，请核对后重试。'))
    .toBeVisible();
  await button('确认处理提醒').click();
  await expect
    .element(page.getByText(/已处理提醒，未关联复诊记录/))
    .toBeVisible();
  expect(changes).toEqual([expect.any(String), changes[0]]);
});
it('never displays the record for a mismatched course', async () => {
  api.mockReset().mockResolvedValue({
    message: { ...source, episode: 'other', plan: active },
  });
  await view();
  await expect.element(page.getByText('暂时无法办理门诊随访')).toBeVisible();
  await expect.element(page.getByText('门诊隔离患者')).not.toBeInTheDocument();
  expect(api).toHaveBeenCalledTimes(1);
});

it('archives a verified contact with actual time and guidance under the exact visit', async () => {
  await page.viewport(1366, 768);
  let saved: unknown;
  api.mockReset().mockImplementation(async (url, { data }) => {
    if (url.endsWith('.workspace'))
      return { message: { ...source, plan: active } };
    saved = data.data;
    return {
      message: {
        ...source,
        plan: { ...active, modified: 'v3', due_on: null },
        history: [
          { action: 'contact', sequence: 3, values: data.data.fields.values },
        ],
      },
    };
  });
  await view();
  await button('登记随访').click();
  await page.getByText('成功联系').click();
  await page.getByRole('combobox', { name: /联系对象/ }).click();
  await page.getByText('患者本人').click();
  await page.getByText('是', { exact: true }).click();
  await page.getByRole('combobox', { name: /联系渠道/ }).click();
  await page.getByText('电话', { exact: true }).click();
  const date = page.getByPlaceholder('按实际发生时间填写');
  await date.fill('2026-12-21 13:00:00');
  await userEvent.keyboard('{Enter}');
  await page.getByLabelText('随访结论').fill('已完成隔离核对');
  await page.getByText('无需后续处置').click();
  await page.getByLabelText('实际指导内容').fill('本次已沟通');
  await page.getByRole('checkbox', { name: /已核对本次联系/ }).click();
  await button('确认归档随访记录').click();
  await expect.element(page.getByText('归档前请填写此项')).toBeVisible();
  expect(saved).toBeUndefined();
  await page.getByLabelText('注意事项').fill('按本次记录核对');
  await page.getByRole('checkbox', { name: /已核对本次联系/ }).click();
  await button('确认归档随访记录').click();
  await expect.element(button('结束计划')).toBeVisible();
  expect(saved).toMatchObject({
    ...scope,
    expected: 'v2',
    action: 'contact',
    fields: {
      confirmed: true,
      next_on: null,
      values: {
        method: 'Telephone',
        performed_at: '2026-12-21 13:00:00',
        identity_confirmed: true,
        home: {
          program: '本次已沟通',
          precautions: '按本次记录核对',
          feedback: '',
        },
      },
    },
  });
});
