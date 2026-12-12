import { App, ConfigProvider } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TaskDrawer from './TaskDrawer';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));

const task = {
  name: 'T-27',
  patient: 'P-27',
  modified: 'task-version',
  company: '测试机构',
  rehab_order: 'O-27',
  therapy_type: '训练',
  status: 'Accepted',
  assigned_to: 'therapist',
  execution: {},
};
const execution = {
  name: 'E-27',
  modified: 'execution-version',
  actor: task.assigned_to,
  treatment_task: task.name,
  status: 'Running',
  actual_start: '2026-12-01 09:00',
};
const detail = {
  now: '2026-12-01 09:03',
  task,
  identity: { patient_name: '虚拟患者' },
  own: true,
  visit: { key: 'pe:V-27', name: 'V-27' },
  episodes: [],
  capabilities: {},
  arrival: { label: '候诊中', status: 'Waiting' },
  qualification: { passed: true },
  plans: [],
  responsible_name: '本次治疗师',
  run: { execution, units: ['分钟'], observations: [], can_record: true },
};
const receiver = { value: 'physician', label: '负责医师' };
const nurse = { value: 'nurse', label: '负责护士' };
const state = {
  task,
  execution,
  receivers: [receiver, nurse],
  can_register: true,
};
const stateURL = '/api/method/rehab.interruption_api.get_state';
const commandURL = '/api/method/rehab.therapist_console.command';
const drawer = () => page.getByRole('dialog', { name: /治疗任务/ });
const save = () => drawer().getByRole('button', { name: '确认中断并交接' });
const select = () => drawer().getByRole('combobox', { name: /负责医护接收人/ });
const refresh = () => drawer().getByRole('button', { name: '重新加载接收人' });
const confirm = () =>
  drawer().getByRole('checkbox', { name: /已核对本次执行记录/ });
const commandCalls = () => api.mock.calls.filter(([url]) => url === commandURL);

beforeEach(async () => {
  await page.viewport(390, 844);
  api.mockReset();
  api.mockResolvedValueOnce({ message: detail });
});

async function open() {
  const changed = vi.fn();
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <TaskDrawer name={task.name} onClose={vi.fn()} onChanged={changed} />
      </App>
    </ConfigProvider>,
  );
  const action = drawer().getByRole('button', { name: '登记中断并交接' });
  await expect.element(action).toBeVisible();
  expect(api).toHaveBeenCalledOnce();
  await action.click();
  expect(api).toHaveBeenNthCalledWith(
    2,
    stateURL,
    expect.objectContaining({
      method: 'POST',
      data: { name: task.name },
      skipErrorHandler: true,
    }),
  );
  return changed;
}
async function choose(label: string) {
  await select().click();
  await page.getByText(label, { exact: true }).last().click();
}
it('limits the receiver to assigned clinical staff and sends only the verified execution payload', async () => {
  api
    .mockResolvedValueOnce({ message: state })
    .mockResolvedValueOnce({ message: {} })
    .mockResolvedValueOnce({
      message: { ...detail, run: { ...detail.run, can_record: false } },
    });
  const changed = await open();
  await choose(receiver.label);
  await confirm().click();
  await choose(nurse.label);
  await expect.element(confirm()).not.toBeChecked();
  await drawer().getByLabelText('中断原因').fill('模拟中断原因');
  await drawer().getByLabelText('现场处理及待交接事项').fill('模拟交接情况');
  await drawer().getByLabelText('实际执行量').fill('5');
  await drawer()
    .getByRole('combobox', { name: /执行量单位/ })
    .click();
  await page.getByText('分钟', { exact: true }).last().click();
  await drawer().getByLabelText('实际治疗结果').fill('测试结果');
  await drawer().getByLabelText('患者反应').fill('测试反应');
  await save().click();
  await expect.element(drawer().getByText('请核对后勾选确认')).toBeVisible();
  expect(commandCalls()).toHaveLength(0);
  await confirm().click();
  await save().click();
  await expect
    .element(drawer().getByText('已登记治疗中断及交接事项'))
    .toBeVisible();
  expect(changed).toHaveBeenCalledOnce();
  expect(commandCalls()).toHaveLength(1);
  expect(commandCalls()[0][1].data).toEqual({
    action: 'interrupt_submit',
    request: expect.any(String),
    data: {
      name: task.name,
      expected_modified: execution.modified,
      receiver: nurse.value,
      reason: '模拟中断原因',
      handling: '模拟交接情况',
      amount: '5',
      unit: '分钟',
      result: '测试结果',
      reaction: '测试反应',
      time_mode: 'Now',
    },
  });
  expect(api.mock.calls.some(([url]) => url.includes('directory'))).toBe(false);
});
it.each([
  ['empty', { ...state, receivers: [] }, '暂无可接收交接的负责医护'],
  ['denied', { ...state, can_register: false }, '当前不能登记中断'],
  [
    'other task',
    { ...state, task: { ...task, name: 'T-2' } },
    '治疗任务或执行记录已变化',
  ],
  [
    'other actor',
    { ...state, execution: { ...execution, actor: 'someone' } },
    '治疗任务或执行记录已变化',
  ],
  [
    'stale',
    { ...state, execution: { ...execution, modified: 'v2' } },
    '治疗任务或执行记录已变化',
  ],
  [
    'invalid',
    { ...state, receivers: [{ value: '', label: '无效人员' }] },
    '接收人信息不完整',
  ],
] as const)(
  'blocks submission for %s state without falling back to a directory',
  async (_, data, text) => {
    api.mockResolvedValueOnce({ message: data });
    await open();
    await expect.element(drawer().getByText(text)).toBeVisible();
    await expect.element(save()).toBeDisabled();
    await expect.element(select()).toBeDisabled();
    await expect.element(confirm()).toBeDisabled();
    expect(api).toHaveBeenCalledTimes(2);
    expect(drawer().element().scrollWidth).toBeLessThanOrEqual(
      window.innerWidth + 1,
    );
  },
);
it('resets the receiver and explicit check on reload while preserving the interruption notes', async () => {
  let resolveReload!: (result: unknown) => void;
  api
    .mockRejectedValueOnce({ response: { status: 403 } })
    .mockResolvedValueOnce({ message: state })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveReload = resolve;
        }),
    );
  await open();
  await expect
    .element(drawer().getByText('无法加载本任务的负责医护'))
    .toBeVisible();
  await expect.element(save()).toBeDisabled();
  await refresh().click();
  await choose(receiver.label);
  const notes = drawer().getByLabelText('中断原因');
  await notes.fill('保留填写内容');
  await confirm().click();
  await refresh().click();
  await expect.element(drawer().getByText(/正在核对执行记录/)).toBeVisible();
  await expect.element(save()).toBeDisabled();
  await expect.element(select()).toBeDisabled();
  resolveReload({ message: { ...state, receivers: [nurse] } });
  await expect.element(select()).toBeEnabled();
  await expect.element(confirm()).not.toBeChecked();
  await expect.element(notes).toHaveValue('保留填写内容');
  await expect
    .element(drawer().getByText(receiver.label, { exact: true }))
    .not.toBeInTheDocument();
  await choose(nurse.label);
  expect(api.mock.calls.slice(1).map(([url]) => url)).toEqual([
    stateURL,
    stateURL,
    stateURL,
  ]);
  expect(commandCalls()).toHaveLength(0);
});
it('discards a stale receiver response after leaving and reopening the form', async () => {
  let resolveLate!: (result: unknown) => void;
  api
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLate = resolve;
        }),
    )
    .mockResolvedValueOnce({ message: { ...state, receivers: [] } });
  await open();
  await drawer()
    .getByRole('button', { name: /返\s*回/ })
    .click();
  await drawer().getByRole('button', { name: '登记中断并交接' }).click();
  await expect
    .element(drawer().getByText('暂无可接收交接的负责医护'))
    .toBeVisible();
  resolveLate({ message: state });
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await expect.element(save()).toBeDisabled();
  await expect.element(select()).toBeDisabled();
  expect(commandCalls()).toHaveLength(0);
});
