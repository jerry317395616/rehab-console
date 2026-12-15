import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import DoctorWorkstation from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({
  request: api,
  history: { block: () => () => {} },
}));
const patient = 'P-TEST';
const key = 'pe:V-TEST';
const name = 'TASK-TEST';
const execution = 'RUN-TEST';
const visit = {
  key,
  patient,
  name: 'V-TEST',
  patient_name: '隔离验收',
  kind: 'outpatient',
};
const row = {
  name,
  patient,
  execution,
  actor_name: '执行甲',
  receiver_name: '医生乙',
  therapy_type: '合成项目',
  actual_end: '2026-12-12 10:18:00',
  status: 'PendingReview',
};
const base = {
  task: { name, patient, therapy_type: row.therapy_type },
  handoff: {
    execution,
    treatment_task: name,
    patient,
    encounter_key: key,
    receiver_name: '医生乙',
    reason: '模拟中断',
    handling: '模拟交接事项',
  },
  execution: {
    name: execution,
    treatment_task: name,
    patient,
    encounter_key: key,
    actor_name: row.actor_name,
    actual_start: '2026-12-12 10:00:00',
    actual_end: row.actual_end,
    amount: 18,
    unit: '分钟',
    result: '未完成',
    reaction: '现场观察内容',
  },
  time_zone: 'Asia/Shanghai',
  events: [],
  status: 'PendingReview',
  can_receive: true,
  can_review: true,
};
const received = {
  name: 'E1',
  action: 'Received',
  event_time: '2026-12-12 10:20:00',
  actor_name: '医生乙',
  content: '交接已读',
};
const first = {
  ...received,
  name: 'E2',
  action: 'Review',
  decision: 'Hold',
  content: '原复核依据',
};
const next = {
  ...first,
  name: 'E3',
  decision: 'NoFurther',
  content: '复核后续安排',
};

const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
async function open(read: () => unknown, write = vi.fn(), width = 1366) {
  await page.viewport(width, 850);
  api.mockReset().mockImplementation(async (url, config) => {
    if (url.endsWith('doctor_pathway.workspace'))
      return {
        message: {
          ...config.params,
          goals: [],
          episodes: [],
          plans: [],
          reports: [],
          orders: [],
        },
      };
    switch (url.split('.').at(-1)) {
      case 'get_options':
        return {
          message: {
            doctor: [{ value: 'D' }],
            patient_sources: [{ kind: 'outpatient', today: true }],
          },
        };
      case 'get_context':
        return {
          message: {
            context: visit,
            visit: { row: visit, values: {} },
            records: [],
          },
        };
      case 'get_interruptions':
        expect(config.params).toEqual({ key });
        return { message: { rows: [row], total: 1 } };
      case 'get_interruption':
        expect(config.params).toEqual({ key, name });
        return { message: await read() };
      default:
        expect(config.method).toBe('POST');
        return { message: await write(url.split('.').at(-1), config.data) };
    }
  });
  await render(
    <App>
      <DoctorWorkstation initialEncounter={key} />
    </App>,
  );
  await button('中断交接').click();
  await button('查看交接').click();
}
it('binds the receipt to this encounter and requires acknowledgement before receiving on a narrow screen', async () => {
  const write = vi
    .fn()
    .mockResolvedValue({ event: received, recovered: false });
  await open(
    () =>
      write.mock.calls.length
        ? { ...base, can_receive: false, events: [received] }
        : base,
    write,
    390,
  );
  await expect.element(page.getByText('模拟交接事项')).toBeVisible();
  await expect.element(page.getByText('18 分钟')).toBeVisible();
  await button('接收交接').click();
  await button('确认接收').click();
  await expect.element(page.getByText('请核对中断事实后确认。')).toBeVisible();
  expect(write).not.toHaveBeenCalled();
  await page.getByRole('checkbox', { name: /已核对患者/ }).click();
  expect(
    button('确认接收').element().getBoundingClientRect().right,
  ).toBeLessThanOrEqual(390);
  await button('确认接收').click();
  await expect.element(page.getByText('已接收中断交接')).toBeVisible();
  await expect.element(page.getByText('交接已读')).toBeVisible();
  expect(write).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledWith('receive_interruption', {
    key,
    name,
    request_id: expect.any(String),
    acknowledged: 1,
  });
  await expect.element(button('接收交接')).not.toBeInTheDocument();
});
it('retries an unconfirmed review with the same request and retains every prior review', async () => {
  const write = vi
    .fn()
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValue({ event: next, recovered: true });
  await open(
    () => ({
      ...base,
      can_receive: false,
      status: 'Reviewed',
      ...(write.mock.calls.length === 2
        ? { events: [received, first, next], review: next }
        : { events: [received, first], review: first }),
    }),
    write,
  );
  await button('追加复核').click();
  await page.getByLabelText('复核结论').click();
  await page.getByTitle('本次无需补做', { exact: true }).click();
  await page.getByLabelText('医师复核意见及后续安排依据').fill('复核后续安排');
  await page.getByRole('checkbox', { name: /已核对患者/ }).click();
  await button('确认复核').click();
  await expect.element(button('确认复核')).toBeDisabled();
  await button('重试原请求').click();
  await expect
    .element(page.getByText('已核实原请求，复核意见已保存'))
    .toBeVisible();
  await expect.element(page.getByText('处理记录（3）')).toBeVisible();
  await expect.element(page.getByText('原复核依据')).toBeVisible();
  expect(write).toHaveBeenCalledTimes(2);
  expect(write.mock.calls[0]).toEqual(write.mock.calls[1]);
  expect(write).toHaveBeenCalledWith('review_interruption', {
    key,
    name,
    request_id: expect.any(String),
    acknowledged: 1,
    decision: 'NoFurther',
    content: next.content,
    expected_review: 'E2',
  });
});
it('does not offer writes to readers and rejects an unrelated execution on refresh', async () => {
  const read = vi
    .fn()
    .mockReturnValueOnce({ ...base, can_receive: false, can_review: false })
    .mockReturnValue({
      ...base,
      execution: { ...base.execution, encounter_key: 'pe:OTHER' },
    });
  await open(read);
  await expect.element(page.getByText('现场观察内容')).toBeVisible();
  await expect.element(button('接收交接')).not.toBeInTheDocument();
  await expect.element(button('医师复核')).not.toBeInTheDocument();
  await button('刷新记录').click();
  await expect
    .element(
      page.getByText('返回的交接记录与本次就诊或执行记录不一致，请重新加载。'),
    )
    .toBeVisible();
  await expect.element(page.getByText('现场观察内容')).not.toBeInTheDocument();
  await expect.element(button('医师复核')).not.toBeInTheDocument();
});
it('withdraws details and write actions if access is revoked during receipt', async () => {
  const write = vi.fn().mockRejectedValue({ response: { status: 403 } });
  await open(() => base, write);
  await button('接收交接').click();
  await page.getByRole('checkbox', { name: /已核对患者/ }).click();
  await button('确认接收').click();
  await expect
    .element(page.getByText('当前账号没有执行此操作的权限，请重新核对授权。'))
    .toBeVisible();
  await expect.element(page.getByText('现场观察内容')).not.toBeInTheDocument();
  await expect.element(button('确认接收')).not.toBeInTheDocument();
  await expect.element(button('重试原请求')).not.toBeInTheDocument();
});
it('guards unsaved content and retains the successful review receipt if refresh fails', async () => {
  const write = vi.fn().mockResolvedValue({ event: first, recovered: false });
  const read = vi
    .fn()
    .mockResolvedValueOnce(base)
    .mockRejectedValueOnce(Error('network'))
    .mockResolvedValue({
      ...base,
      can_receive: false,
      events: [received, first],
      review: first,
    });
  await open(read, write);
  await button('医师复核').click();
  await page.getByLabelText('复核结论').click();
  await page.getByTitle('继续暂停，待进一步处理', { exact: true }).click();
  await page.getByLabelText('医师复核意见及后续安排依据').fill(first.content);
  await button('返回交接列表').click();
  await button('继续核对').click();
  await page.getByRole('checkbox', { name: /并同时接收交接/ }).click();
  await button('确认复核').click();
  await expect.element(page.getByText('复核意见已保存')).toBeVisible();
  await expect
    .element(page.getByText('操作失败，请核对资料或重新加载。'))
    .toBeVisible();
  await button('刷新记录').click();
  await expect.element(page.getByText('处理记录（2）')).toBeVisible();
  expect(write).toHaveBeenCalledOnce();
  expect(write.mock.calls[0][1]).toMatchObject({
    expected_review: '',
    acknowledged: 1,
  });
});
