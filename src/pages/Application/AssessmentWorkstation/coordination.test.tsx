import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import InitialReport from '../DoctorWorkstation/InitialReport';
import { ReviewInbox } from '../DoctorWorkstation/ReportHistory';
import type { Context } from '../DoctorWorkstation/service';
import { DepartmentQuality, TaskActions, TeamInbox } from './Coordination';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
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
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const row = {
  name: 'task-1',
  patient: 'P1',
  version: 't1',
  template: '测试量表',
  due_date: '2026-11-30',
  stage: 'Initial',
  status: 'Assigned',
  worker: '测试治疗师',
  encounter: 'E1',
};
const content = {
  problems: [
    {
      title: '功能问题',
      observation: '基线值',
      selected: true,
      source: row.name,
      priority: '高',
      severity: '中度',
      domain: '运动功能',
    },
  ],
  request: '',
  conclusion: '原结论',
  recommendations: '',
  precautions: '',
};
const context = {
  context: { patient: 'P1', key: 'pe:E1' },
  can_open: true,
  visit: { row: { name: 'E1', patient_name: '合成患者', kind: 'outpatient' } },
} as unknown as Context;
const report = {
  ...context.context,
  author: '医师甲',
  number: '报告一',
  version: 'r1',
  report: content,
  confirmed: true,
  rows: [{ ...row, status: 'Completed', title: row.template, total_score: 0 }],
};

it('filters current department tasks by overdue date and requires a reason for a change', async () => {
  const records = vi.fn();
  api.mockReset().mockImplementation(async (url, params) => {
    if (url.endsWith('.department'))
      return {
        message: {
          company: '隔离医院',
          department: '治疗科',
          date: '2026-12-01',
          rows: [
            row,
            { ...row, due_date: '2026-12-02', name: 'task-2', patient: 'P2' },
          ],
          unassigned: 1,
          late: 1,
        },
      };
    if (url.endsWith('.candidates'))
      return { message: [{ value: 'U2', label: '同科治疗师' }] };
    records(params.data.data);
    return { message: {} };
  });
  await mount(<DepartmentQuality />);
  await button('评估质控').click();
  await button('已逾期 1').click();
  await expect.element(page.getByText('P2')).not.toBeInTheDocument();
  await button('改派').click();
  await button('发起改派').click();
  expect(records).not.toHaveBeenCalled();
  await page.getByRole('combobox', { name: '接收治疗师' }).click();
  await page.getByText('同科治疗师', { exact: true }).click();
  await page.getByLabelText('改派原因').fill('临时调整');
  await button('发起改派').click();
  await expect.poll(() => records.mock.calls.length).toBe(1);
  expect(records.mock.calls[0][0]).toMatchObject({
    receiver: 'U2',
    name: row.name,
    action: 'offer',
    version: 't1',
    note: '临时调整',
  });
});
it('accepts only after explicit confirmation and updates the queue', async () => {
  const refresh = vi.fn();
  const submit = vi.fn();
  api.mockReset().mockImplementation(async (url, params) => {
    if (url.endsWith('.inbox'))
      return {
        message: {
          pending: [],
          transfers: [
            {
              ...row,
              name: 'transfer-1',
              task: row.name,
              reason: '调班',
              sender: '负责人',
            },
          ],
        },
      };
    submit(params.data.data);
    return { message: {} };
  });
  await mount(<TeamInbox refresh={refresh} />);
  await button('协作待办').click();
  await button('接收').click();
  expect(submit).not.toHaveBeenCalled();
  await button('确认接收').click();
  await expect.poll(() => refresh.mock.calls.length).toBe(1);
  expect(submit.mock.calls[0][0]).toMatchObject({
    action: 'accept',
    name: 'transfer-1',
    version: 't1',
  });
});
it('lets the task owner reply to a clinical question without submitting any scores', async () => {
  const submit = vi.fn();
  api.mockReset().mockImplementation(async (url, p) => {
    if (url.endsWith('.task_state'))
      return {
        message: {
          events: [],
          invite: { note: '请会评', discipline: '作业治疗', actor: '医师甲' },
          version: 'v2',
        },
      };
    submit(p.data.data);
    return { message: {} };
  });
  await mount(<TaskActions name="task-1" title="测试量表" />);
  await button('协作与异常').click();
  await button('回复专业意见').click();
  await page.getByLabelText('专业意见与建议').fill('复核意见');
  await button('发送回复').click();
  await expect.poll(() => submit.mock.calls.length).toBe(1);
  expect(submit.mock.calls[0][0]).toMatchObject({
    action: 'reply',
    note: '复核意见',
    version: 'v2',
  });
  expect(submit.mock.calls[0][0]).not.toHaveProperty('responses');
});
it('blocks confirmation of a complete scale while waiting for a professional opinion', async () => {
  api.mockReset().mockResolvedValue({
    message: {
      ...report,
      confirmed: false,
      checks: ['测试量表 · 待专业意见'],
    },
  });
  await mount(
    <InitialReport
      context={context}
      goals={vi.fn()}
      close={vi.fn()}
      onActivity={vi.fn()}
    />,
  );
  await expect.element(page.getByText('测试量表 · 待专业意见')).toBeVisible();
  await expect.element(button('确认评定并制定目标')).toBeDisabled();
});
it('requires an independent reviewer and explicit reason to submit amended content', async () => {
  const submit = vi.fn();
  api.mockReset().mockImplementation(async (url, p) => {
    if (url.endsWith('.report')) return { message: report };
    if (url.endsWith('.reviewers'))
      return { message: [{ value: 'review2', label: '授权医师' }] };
    submit(p.data.data);
    return { message: {} };
  });
  await mount(
    <InitialReport
      context={context}
      goals={vi.fn()}
      close={vi.fn()}
      onActivity={vi.fn()}
    />,
  );
  await button('申请更正').click();
  await page.getByLabelText('综合评定结论', { exact: true }).fill('更正后结论');
  await button('提交更正申请').click();
  await button('提交审核').click();
  expect(submit).not.toHaveBeenCalled();
  await page.getByRole('combobox', { name: '独立审核医师' }).click();
  await page.getByText('授权医师', { exact: true }).click();
  await page.getByLabelText('更正原因').fill('修订文字');
  await button('提交审核').click();
  await expect.poll(() => submit.mock.calls.length).toBe(1);
  expect(submit.mock.calls[0][0]).toMatchObject({
    reason: '修订文字',
    reviewer: 'review2',
    version: 'r1',
    report: { conclusion: '更正后结论' },
  });
});
it('compares the two versions and requires an opinion before approval', async () => {
  const submit = vi.fn();
  api.mockReset().mockImplementation(async (url, p) => {
    if (url.endsWith('.inbox'))
      return {
        message: [
          {
            ...report,
            name: 'new-1',
            proposed: { ...content, conclusion: '修正结论' },
            reason: '核对',
            actor: '申请医师',
            at: '2026-12-03',
          },
        ],
      };
    submit(p.data.data);
    return { message: {} };
  });
  await mount(<ReviewInbox disabled={false} />);
  await button('评定更正审核').click();
  await expect
    .element(page.getByText('修正结论', { exact: false }))
    .toBeVisible();
  await expect.element(button('审核通过')).toBeDisabled();
  await page.getByPlaceholder('审核意见（必填）').fill('已逐项核对');
  await button('审核通过').click();
  expect(submit).not.toHaveBeenCalled();
  await page.getByRole('button', { name: /OK|确定|确 定/ }).click();
  await expect.poll(() => submit.mock.calls.length).toBe(1);
  expect(submit.mock.calls[0][0]).toMatchObject({
    name: 'new-1',
    decision: 'approve',
    version: 'r1',
    opinion: '已逐项核对',
  });
});

it('requires a next step for an exception and never finalizes an incomplete assessment', async () => {
  const submit = vi.fn();
  api.mockReset().mockImplementation(async (url, p) => {
    if (url.endsWith('.task_state'))
      return { message: { events: [], version: 'task-v2' } };
    submit(p.data.data);
    return { message: {} };
  });
  await mount(<TaskActions name="task-1" title="测试量表" />);
  await button('协作与异常').click();
  await button('登记异常').click();
  await page.getByRole('combobox', { name: '异常类型' }).click();
  await userEvent.keyboard('{Enter}');
  await page.getByLabelText('现场情况').fill('暂停');
  await button('保存异常').click();
  expect(submit).not.toHaveBeenCalled();
  await page.getByLabelText('后续安排').fill('请医师核对');
  await button('保存异常').click();
  await expect.poll(() => submit.mock.calls.length).toBe(1);
  expect(submit.mock.calls[0][0]).toMatchObject({
    name: 'task-1',
    version: 'task-v2',
    action: 'issue',
    reason: '患者暂不能配合',
    note: '暂停',
    plan: '请医师核对',
  });
});
it('links an invitation to an existing assignee and the current encounter', async () => {
  const submit = vi.fn();
  api.mockReset().mockImplementation(async (url, p) => {
    if (url.endsWith('.report'))
      return {
        message: {
          ...report,
          confirmed: false,
          rows: [
            { ...report.rows[0], team: { version: 'event-v1', events: [] } },
          ],
        },
      };
    submit(p.data.data);
    return { message: {} };
  });
  await mount(
    <InitialReport
      context={context}
      goals={vi.fn()}
      close={vi.fn()}
      onActivity={vi.fn()}
    />,
  );
  await button('征集专业意见').click();
  await page.getByLabelText('会评专业').fill('作业治疗');
  await page.getByLabelText('需要协助评估的问题').fill('请补充意见');
  await button('发送邀请').click();
  await expect.poll(() => submit.mock.calls.length).toBe(1);
  expect(submit.mock.calls[0][0]).toMatchObject({
    name: 'task-1',
    patient: 'P1',
    key: 'pe:E1',
    version: 'event-v1',
    action: 'invite',
    discipline: '作业治疗',
    note: '请补充意见',
  });
});
