import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TaskChange from './TaskChange';
import TreatmentTasks from './TreatmentTasks';
import type { Task } from './taskService';

const remote = vi.hoisted(() => ({ taskGet: vi.fn(), taskPost: vi.fn() }));
vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('./taskService', async (original) => ({
  ...(await original<typeof import('./taskService')>()),
  ...remote,
}));
const task: Task = {
  name: 'T-07',
  modified: 'v1',
  patient_name: '示例患者',
  rehab_order: 'O-07',
  assigned_to: '张老师',
  starts_at: '2026-12-03 09:00:00',
  ends_at: '2026-12-03 09:30:00',
  status: 'Scheduled',
  room: '运动训练室',
  rehab_collaborators: [{ therapist: '王老师' }],
  rehab_equipments: [{ equipment: '训练床' }],
};
const therapy = { name: '运动训练', modified: 'v2' };
const options = {
  task,
  episodes: [{ name: 'C-01', title: '示例疗程' }],
  timezone: 'Asia/Shanghai',
  planning: {
    teams: [],
    resources: [
      {
        resource_type: 'Room',
        name: '运动训练室',
        resource_name: '运动训练室',
      },
      { resource_type: 'Room', name: 'R-02', resource_name: '训练二室' },
    ],
    therapists: [],
  },
};
const details = {
  task,
  capabilities: { can_join: true },
  sessions: [],
  user: '王老师',
  events: [
    {
      action: '登记',
      actor: '王老师',
      event_time: task.starts_at,
      reason: '已核对信息',
    },
  ],
};
const preview = {
  preview_token: 'preview-v1',
  impacts: [{ object: '原预约', current: '待执行', handling: '保留历史' }],
  targets: [{ name: '王老师', role: '治疗师' }],
};
beforeEach(async () => {
  await page.viewport(1280, 860);
  remote.taskPost.mockReset();
  remote.taskGet.mockReset();
  remote.taskGet.mockImplementation(async (method) =>
    method === 'get_context'
      ? { can_read: true, can_plan: false }
      : method === 'get_task'
        ? details
        : { data: [task], total: 1, success: true },
  );
  remote.taskPost.mockImplementation(async (_module, method, data) =>
    method === 'get_options'
      ? options
      : method === 'preview'
        ? preview
        : { task: task.name, action: data.action, change: 'C-02' },
  );
});
it('shows the task, collaborators, equipment and history, with only the allowed participation action', async () => {
  await render(
    <App>
      <TreatmentTasks therapy={therapy} />
    </App>,
  );
  await page.getByRole('button', { name: task.patient_name }).click();
  const drawer = page.getByRole('dialog');
  await expect.element(drawer.getByText('待到场')).toBeVisible();
  await drawer.getByRole('tab', { name: '全部设备' }).click();
  await expect.element(drawer.getByText('训练床')).toBeVisible();
  await drawer.getByRole('tab', { name: '操作记录' }).click();
  await expect.element(drawer.getByText('已核对信息')).toBeVisible();
  expect(
    drawer.getByRole('button', { name: '取消预约' }).elements(),
  ).toHaveLength(0);
  await drawer.getByRole('button', { name: '本人确认到场' }).click();
  const modal = page.getByRole('dialog').filter({ hasText: '核对本次任务' });
  await expect.element(modal.getByText(task.patient_name)).toBeVisible();
  await modal.getByRole('button', { name: /确\s*[认定]|提\s*交/ }).click();
  expect(remote.taskPost).toHaveBeenCalledWith(
    'therapy_scheduling',
    'participation',
    expect.objectContaining({
      name: task.name,
      expected_modified: task.modified,
      action: 'join',
    }),
  );
});
it('withholds the task queue when reading is denied', async () => {
  remote.taskGet.mockResolvedValue({ can_read: false, can_plan: false });
  await render(
    <App>
      <TreatmentTasks therapy={therapy} />
    </App>,
  );
  await expect
    .element(page.getByText('当前账号没有治疗任务读取权限'))
    .toBeVisible();
  expect(remote.taskGet.mock.calls.map(([method]) => method)).toEqual([
    'get_context',
  ]);
});
it.each(['Cancel', 'Reschedule'] as const)(
  'previews %s and collects two fresh confirmations after an edit',
  async (action) => {
    await page.viewport(390, 844);
    const slot = {
      starts_at: '2026-12-04 10:00:00',
      ends_at: '2026-12-04 10:30:00',
      room: task.room,
      equipment_list: [],
      collaborators: [],
    };
    const saved = vi.fn();
    await render(
      <App>
        <TaskChange
          task={task}
          action={action}
          initialSlot={action === 'Reschedule' ? slot : undefined}
          onSaved={saved}
          onClose={() => {}}
        />
      </App>,
    );
    const modal = page.getByRole('dialog');
    await expect
      .element(modal.getByText('原预约', { exact: true }))
      .toBeVisible();
    await expect
      .element(modal.getByText('示例疗程', { exact: true }))
      .toBeVisible();
    if (action === 'Cancel') {
      await modal.getByRole('combobox').nth(1).click();
      await page.getByText('待重新安排', { exact: true }).click();
    } else {
      await modal.getByRole('combobox', { name: /治疗场地/ }).click();
      await page.getByText('训练二室', { exact: true }).click();
    }
    const reason = modal.getByRole('textbox', { name: /变更原因/ });
    await reason.fill('核对预约安排');
    await modal.getByRole('button', { name: '预览实际影响' }).click();
    await expect.element(modal.getByText('保留历史')).toBeVisible();
    if (action === 'Reschedule') {
      await expect
        .element(modal.getByText('所选新时段', { exact: true }))
        .toBeVisible();
      await expect
        .element(
          modal.getByText(
            '2026-12-04 10:00 至 2026-12-04 10:30（Asia/Shanghai）',
          ),
        )
        .toBeVisible();
      expect(
        modal.getByText('训练二室', { exact: true }).elements().length,
      ).toBeGreaterThanOrEqual(2);
    }
    const acknowledge = modal.getByRole('checkbox', { name: '已核对影响范围' });
    const targets = modal.getByRole('checkbox', { name: '已核对通知对象' });
    await acknowledge.click();
    await targets.click();
    await reason.fill('调整预约安排');
    await modal.getByRole('button', { name: '预览实际影响' }).click();
    await expect.element(acknowledge).not.toBeChecked();
    await expect.element(targets).not.toBeChecked();
    await acknowledge.click();
    await targets.click();
    await modal.getByRole('button', { name: '确认影响并保存' }).click();
    expect(remote.taskPost).toHaveBeenCalledWith(
      'schedule_change_api',
      'confirm',
      expect.objectContaining({
        action,
        name: task.name,
        episode: 'C-01',
        reason: '调整预约安排',
        acknowledged: true,
        targets_confirmed: true,
        preview_token: 'preview-v1',
        ...(action === 'Cancel'
          ? { next_step: 'Replan' }
          : { starts_at: slot.starts_at, room: 'R-02' }),
      }),
    );
    expect(saved).toHaveBeenCalledOnce();
    expect(saved).toHaveBeenCalledWith(
      action === 'Cancel'
        ? undefined
        : { starts_at: slot.starts_at, ends_at: slot.ends_at, room: 'R-02' },
    );
  },
);

const newSlot = {
  starts_at: '2026-12-05 08:00:00',
  ends_at: '2026-12-05 08:30:00',
  room: 'R-02',
};
const receipt = { task: task.name, action: 'Reschedule', change: 'CHG-01' };
async function openChange() {
  const saved = vi.fn();
  await render(
    <App>
      <TaskChange
        task={task}
        action="Reschedule"
        initialSlot={{ ...newSlot, collaborators: [], equipment_list: [] }}
        onSaved={saved}
        onClose={() => {}}
      />
    </App>,
  );
  return { saved, modal: page.getByRole('dialog') };
}
async function readyToConfirm() {
  const { saved, modal } = await openChange();
  const reason = modal.getByRole('textbox', { name: /变更原因/ });
  await reason.fill('调整训练安排');
  await modal.getByRole('button', { name: '预览实际影响' }).click();
  await modal.getByRole('checkbox', { name: '已核对影响范围' }).click();
  await modal.getByRole('checkbox', { name: '已核对通知对象' }).click();
  return {
    saved,
    modal,
    reason,
    confirm: modal.getByRole('button', { name: '确认影响并保存' }),
  };
}
it('shows the original room label after a retry for incomplete scheduling data', async () => {
  remote.taskPost
    .mockResolvedValueOnce({ ...options, episodes: null })
    .mockResolvedValueOnce({
      ...options,
      planning: {
        ...options.planning,
        resources: [
          {
            name: task.room,
            resource_type: 'Room',
            resource_name: '一楼训练室',
          },
        ],
      },
    });
  const { modal } = await openChange();
  await expect.element(modal.getByText(/返回的预约资料不完整/)).toBeVisible();
  await expect
    .element(modal.getByRole('button', { name: '预览实际影响' }))
    .toBeDisabled();
  await modal.getByRole('button', { name: /重\s*试/ }).click();
  await expect.element(modal.getByText(/09:30 · 一楼训练室/)).toBeVisible();
  expect(remote.taskPost.mock.calls.map(([, method]) => method)).toEqual([
    'get_options',
    'get_options',
  ]);
});

it('blocks a missing or closed episode and requires explicit selection if several are available', async () => {
  remote.taskPost
    .mockResolvedValueOnce({
      ...options,
      episodes: [{ name: 'C-03', title: '已结束', status: 'Closed' }],
    })
    .mockResolvedValueOnce({
      ...options,
      episodes: [...options.episodes, { name: 'C-02', title: '另一疗程' }],
    });
  const { modal } = await openChange();
  await expect.element(modal.getByText(/未找到可用的关联疗程/)).toBeVisible();
  const previewButton = modal.getByRole('button', { name: '预览实际影响' });
  await expect.element(previewButton).toBeDisabled();
  await modal.getByRole('button', { name: /重\s*试/ }).click();
  await expect.element(previewButton).toBeEnabled();
  await modal.getByRole('textbox', { name: /变更原因/ }).fill('核对唯一疗程');
  await previewButton.click();
  expect(remote.taskPost.mock.calls.map(([, method]) => method)).toEqual([
    'get_options',
    'get_options',
  ]);
  await modal.getByRole('combobox').first().click();
  await page.getByText('另一疗程', { exact: true }).click();
  await previewButton.click();
  await expect.element(modal.getByText('保留历史')).toBeVisible();
  expect(remote.taskPost).toHaveBeenLastCalledWith(
    'schedule_change_api',
    'preview',
    expect.objectContaining({ episode: 'C-02' }),
  );
});
it('recovers a lost confirmation once, even on a second click', async () => {
  const { saved, confirm } = await readyToConfirm();
  let rejectRequest!: (error: Error) => void;
  remote.taskPost
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectRequest = reject;
        }),
    )
    .mockResolvedValueOnce({ ...receipt, found: true });
  const button = confirm.element() as HTMLButtonElement;
  button.click();
  button.click();
  await expect
    .poll(() => remote.taskPost.mock.calls.at(-1)?.[1])
    .toBe('confirm');
  await expect.element(confirm).toBeDisabled();
  rejectRequest(new Error('connection interrupted'));
  await expect.poll(() => saved.mock.calls.length).toBe(1);
  expect(saved).toHaveBeenCalledWith(newSlot);
  const calls = remote.taskPost.mock.calls;
  expect(calls.map(([, method]) => method)).toEqual([
    'get_options',
    'preview',
    'confirm',
    'recover',
  ]);
  expect(calls[3][2]).toEqual({ request_id: calls[2][2].request_id });
});
it('does not offer a preview to a read-only operator', async () => {
  remote.taskPost.mockResolvedValueOnce({ ...options, can_manage: false });
  const { modal } = await openChange();
  await expect.element(modal.getByText(/没有预约变更权限/)).toBeVisible();
  await expect
    .element(modal.getByRole('button', { name: '预览实际影响' }))
    .toBeDisabled();
  await expect
    .element(modal.getByRole('textbox', { name: /变更原因/ }))
    .toBeDisabled();
  expect(remote.taskPost).toHaveBeenCalledOnce();
});
it('drops a preview returned after its input was edited', async () => {
  const { modal } = await openChange();
  const reason = modal.getByRole('textbox', { name: /变更原因/ });
  await reason.fill('第一次');
  let resolvePreview!: (value: typeof preview) => void;
  remote.taskPost.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolvePreview = resolve;
      }),
  );
  const button = modal.getByRole('button', { name: '预览实际影响' });
  await button.click();
  await expect
    .poll(() => remote.taskPost.mock.calls.at(-1)?.[1])
    .toBe('preview');
  await reason.fill('第二次');
  resolvePreview(preview);
  await button.click();
  await expect.element(modal.getByText('保留历史')).toBeVisible();
  expect(remote.taskPost.mock.calls.map(([, method]) => method)).toEqual([
    'get_options',
    'preview',
    'preview',
  ]);
  await expect
    .element(
      modal.getByRole('region', { name: '本次操作预览' }).getByText('第二次'),
    )
    .toBeVisible();
});
it('locks uncertain edits, rejects a mismatched receipt and retries only the original request on demand', async () => {
  const { saved, modal, reason, confirm } = await readyToConfirm();
  remote.taskPost
    .mockRejectedValueOnce({
      response: { status: 417, data: { rehab_keep_request: true } },
    })
    .mockResolvedValueOnce({ ...receipt, found: true, task: 'T-999' })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ found: false })
    .mockResolvedValueOnce(receipt);
  await confirm.click();
  await expect
    .element(modal.getByText(/返回的变更记录与本次预约不一致/))
    .toBeVisible();
  await expect.element(reason).toBeDisabled();
  const lookup = modal.getByRole('button', { name: '查询原请求结果' });
  await lookup.click();
  await expect.element(modal.getByText(/操作失败/)).toBeVisible();
  await lookup.click();
  const retry = modal.getByRole('button', { name: '用原请求重试' });
  await expect.element(retry).toBeVisible();
  expect(saved).not.toHaveBeenCalled();
  await retry.click();
  await expect.poll(() => saved.mock.calls.length).toBe(1);
  const calls = remote.taskPost.mock.calls;
  expect(calls.map(([, method]) => method)).toEqual([
    'get_options',
    'preview',
    'confirm',
    'recover',
    'recover',
    'recover',
    'confirm',
  ]);
  expect(calls[6][2]).toEqual(calls[2][2]);
  expect(saved).toHaveBeenCalledWith(newSlot);
});
it('invalidates the preview after a conflict and requires fresh acknowledgement', async () => {
  const { saved, modal, confirm } = await readyToConfirm();
  remote.taskPost.mockRejectedValueOnce({
    response: {
      status: 417,
      data: { _server_messages: JSON.stringify([{ message: '时段已被占用' }]) },
    },
  });
  await confirm.click();
  await expect.element(modal.getByText('时段已被占用')).toBeVisible();
  expect(saved).not.toHaveBeenCalled();
  expect(remote.taskPost.mock.calls.map(([, method]) => method)).toEqual([
    'get_options',
    'preview',
    'confirm',
  ]);
  await modal.getByRole('button', { name: '预览实际影响' }).click();
  await expect
    .element(modal.getByRole('checkbox', { name: '已核对影响范围' }))
    .not.toBeChecked();
  await expect
    .element(modal.getByRole('checkbox', { name: '已核对通知对象' }))
    .not.toBeChecked();
});
