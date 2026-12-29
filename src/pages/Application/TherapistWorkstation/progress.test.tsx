import { App, ConfigProvider } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TaskDrawer from './TaskDrawer';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const task = {
  name: 'T-1',
  patient: 'P-1',
  rehab_order: 'O-1',
  company: '机构',
  therapy_type: '训练',
  starts_at: '2026-12-01 09:00',
  ends_at: '2026-12-01 09:30',
  status: 'Accepted',
  modified: 'tv1',
  execution: {},
};
const execution = {
  name: 'E-1',
  modified: 'v1',
  status: 'Running',
  actual_start: '2026-12-01 09:01',
};
const run = {
  execution,
  units: ['分钟'],
  observations: [],
  can_record: true,
  can_save_draft: true,
};
const detail = {
  task,
  run,
  identity: { patient_name: '示例患者' },
  now: '2026-12-01 09:21',
  own: true,
  visit: { name: 'VISIT1' },
  episodes: [],
  capabilities: {},
  arrival: { label: '已到场待核验', status: 'Present' },
  qualification: { passed: true },
  plans: [],
};
const draft = {
  name: 'd1',
  execution: execution.name,
  status: 'Saved',
  form_kind: 'End',
  revision: 1,
  based_on: 'v1',
  recorded_at: '2026-12-01 09:21:00',
  content: {
    result: '阶段记录',
    amount: '',
    reaction: '',
    unit: '',
    time_mode: 'Now',
  },
};
const drawer = () => page.getByRole('dialog', { name: /治疗任务/ });
const button = (name: string) =>
  drawer().getByRole('button', { name, exact: true });
const responses = (...values: unknown[]) => {
  for (const message of values) api.mockResolvedValueOnce({ message });
};
beforeEach(async () => {
  api.mockReset();
  await page.viewport(390, 844);
});
async function mount() {
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <TaskDrawer name={task.name} onClose={vi.fn()} onChanged={vi.fn()} />
      </App>
    </ConfigProvider>,
  );
}
it('stores partial facts with version checks, restores the draft and finishes only on a separate submission', async () => {
  responses(
    detail,
    { draft, is_current: true, execution_status: 'Running' },
    { ...detail, run: { ...run, draft } },
    {},
    {
      ...detail,
      run: {
        ...run,
        execution: { ...execution, status: 'Ended', actual_end: task.ends_at },
        can_record: false,
      },
    },
  );
  await mount();
  await expect.element(drawer().getByText(/已执行约 20 分钟/)).toBeVisible();
  await button('结束治疗').click();
  const result = drawer().getByLabelText('实际治疗结果');
  await result.fill('阶段记录');
  await button('保存草稿').click();
  await expect.element(drawer().getByText(/本人草稿 · 第 1 版/)).toBeVisible();
  expect(api.mock.calls[1][0]).toMatch(/execution_draft_api.save_draft$/);
  expect(api.mock.calls[1][1].data).toMatchObject({
    form_kind: 'End',
    name: 'T-1',
    expected_modified: 'v1',
    draft_revision: '',
    request_id: expect.any(String),
  });
  expect(JSON.parse(api.mock.calls[1][1].data.content_json)).toEqual(
    draft.content,
  );
  expect(api.mock.calls.some(([url]) => url.endsWith('.command'))).toBe(false);
  await button('结束治疗').click();
  await expect.element(result).toHaveValue('阶段记录');
  await drawer().getByLabelText('实际执行量').fill('20');
  await drawer()
    .getByRole('combobox', { name: /执行量单位/ })
    .click();
  await page.getByText('分钟', { exact: true }).last().click();
  await drawer().getByLabelText('患者反应').fill('实际反应');
  await button('确认结束治疗').click();
  await expect
    .element(drawer().getByText('治疗已结束，尚未提交治疗记录'))
    .toBeVisible();
  expect(api.mock.calls[3][1].data).toMatchObject({
    action: 'execution_finish',
    data: {
      draft_revision: 'd1',
      time_mode: 'Now',
      amount: '20',
      unit: '分钟',
      result: '阶段记录',
      reaction: '实际反应',
    },
  });
});
it('requires a reason for recorded finishes and preserves the exact hospital timestamp', async () => {
  const actualEnd = '2026-12-01 09:11:00.123456';
  responses(
    detail,
    {},
    {
      ...detail,
      run: {
        ...run,
        execution: { ...execution, status: 'Ended', actual_end: actualEnd },
        can_record: false,
      },
    },
  );
  await mount();
  await button('结束治疗').click();
  await drawer().getByLabelText('实际执行量').fill('10');
  await drawer()
    .getByRole('combobox', { name: /执行量单位/ })
    .click();
  await page.getByText('分钟', { exact: true }).last().click();
  await drawer().getByLabelText('实际治疗结果').fill('模拟结果');
  await drawer().getByLabelText('患者反应').fill('模拟反应');
  await drawer()
    .getByRole('checkbox', { name: /补录已发生/ })
    .click();
  await expect.element(button('保存草稿')).not.toBeInTheDocument();
  await drawer().getByLabelText('实际结束时间（医院时间）').fill(actualEnd);
  await button('确认结束治疗').click();
  await expect.element(drawer().getByText('请输入补录说明')).toBeVisible();
  expect(api).toHaveBeenCalledTimes(1);
  await drawer().getByLabelText('补录说明').fill('模拟计时记录');
  await button('确认结束治疗').click();
  await expect
    .element(drawer().getByText('治疗已结束，尚未提交治疗记录'))
    .toBeVisible();
  expect(api.mock.calls[1][1].data).toMatchObject({
    action: 'execution_finish',
    data: {
      time_mode: 'Recorded',
      actual_end: actualEnd,
      entry_reason: '模拟计时记录',
    },
  });
});
it('retains input on stale save and never silently finishes or replaces the server version', async () => {
  responses(detail, { draft, is_current: false, execution_status: 'Running' });
  await mount();
  await button('结束治疗').click();
  const notes = drawer().getByLabelText('患者反应');
  await notes.fill('本页记录');
  await button('保存草稿').click();
  await expect
    .element(drawer().getByText(/草稿版本或执行状态已变化/))
    .toBeVisible();
  await expect.element(notes).toHaveValue('本页记录');
  expect(api).toHaveBeenCalledTimes(2);
});
it('requires a reason to mark a missed call and checks both arrival and task versions', async () => {
  const queued = {
    ...detail,
    task: { ...task, status: 'Scheduled' },
    run: { units: [], observations: [] },
    arrival: {
      queue_number: 'K00001',
      calls: 1,
      status: 'Called',
      label: '已叫号',
      modified: 'av1',
    },
    checkin_actions: ['checkin_miss', 'checkin_present', 'checkin_call'],
    capabilities: { can_accept: true },
  };
  responses(
    queued,
    {},
    {
      ...queued,
      arrival: { ...queued.arrival, status: 'Missed', label: '已过号' },
      checkin_actions: ['checkin_requeue'],
    },
  );
  await mount();
  await expect.element(drawer().getByText(/已叫号 1 次/)).toBeVisible();
  await button('登记过号').click();
  await button('登记过号').click();
  expect(api).toHaveBeenCalledOnce();
  await drawer().getByLabelText('办理原因').fill('未应答');
  await button('登记过号').click();
  await expect.element(button('重新排队')).toBeVisible();
  await expect.element(button('确认接单')).not.toBeInTheDocument();
  expect(api.mock.calls[1][1].data).toMatchObject({
    action: 'checkin_miss',
    data: {
      name: 'T-1',
      expected_modified: 'av1',
      task_version: 'tv1',
      reason: '未应答',
    },
  });
});
it('displays old combined warnings without changing the stored receipt', async () => {
  const delay = '实际结束超出排定时段，须复核执行偏差；原始时间保留。';
  const recorded =
    '本人补录实际结束时间；实际发生与录入时间分别保留，须按院内规则复核。';
  const ended = {
    ...execution,
    status: 'Ended',
    actual_end: detail.now,
    clinical_notice: `${delay}；${recorded}`,
  };
  responses({
    ...detail,
    task: { ...task, status: 'Completed' },
    run: { ...run, execution: ended, can_record: false },
  });
  await mount();
  await expect
    .element(drawer().getByText(delay + recorded, { exact: true }))
    .toBeVisible();
  expect(ended.clinical_notice).toBe(`${delay}；${recorded}`);
  expect(api).toHaveBeenCalledOnce();
});
it('keeps original precautions and allergy information on separate labelled lines', async () => {
  responses({
    ...detail,
    episode: 'EP',
    run: { units: [], observations: [] },
    onsite: {
      can_verify: true,
      clinical_ready: true,
      identity: { name: 'I-1' },
      risk: {
        precautions: '用例说明；请核实。',
        allergies: '模拟资料待核实',
        checks: [{ key: 'A', label: '用例核验' }],
      },
    },
  });
  await mount();
  await button('核对治疗风险').click();
  await expect
    .element(drawer().getByText('注意事项 用例说明；请核实。', { exact: true }))
    .toBeVisible();
  await expect
    .element(drawer().getByText('过敏信息 模拟资料待核实', { exact: true }))
    .toBeVisible();
  expect(api).toHaveBeenCalledOnce();
});
it('displays reviewed interruption without enabling billing or resubmission', async () => {
  responses({
    ...detail,
    run: {
      ...run,
      can_record: false,
      execution: {
        ...execution,
        status: 'Interrupted',
        actual_end: detail.now,
      },
    },
    handoff: {
      status: 'Reviewed',
      received: true,
      receiver: '主诊医师',
      reason: '模拟原因',
      handling: '已报告',
      decision: 'Hold',
    },
  });
  await mount();
  await expect.element(drawer().getByText(/主诊医师 · 已接收/)).toBeVisible();
  await expect
    .element(drawer().getByText(/继续暂停，待进一步处理/))
    .toBeVisible();
  await expect
    .element(button('提交治疗记录并完成任务'))
    .not.toBeInTheDocument();
  expect(api).toHaveBeenCalledOnce();
});
it.each([
  ['Referred', '收费状态由收费岗核对'],
  ['Pending', '待收费核对'],
  ['Blocked', '待补齐条件'],
  ['NotEnabled', '项目未开启执行计费'],
  ['Invoiced', '已提交'],
])('shows %s at handoff without creating an invoice', async (state, label) => {
  responses({
    ...detail,
    task: { ...task, status: 'Completed', therapy_session: 'SESSION-1' },
    billing: { state },
    run: {
      ...run,
      can_record: false,
      execution: { ...execution, status: 'Ended', actual_end: task.ends_at },
    },
  });
  await mount();
  await expect
    .element(drawer().getByText(label, { exact: true }))
    .toBeVisible();
  await expect
    .element(drawer().getByText('SESSION-1', { exact: true }))
    .toBeVisible();
  expect(api).toHaveBeenCalledOnce();
  const body = drawer().element().querySelector('.ant-drawer-body');
  if (!body) throw new Error('Missing treatment drawer');
  expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
});
