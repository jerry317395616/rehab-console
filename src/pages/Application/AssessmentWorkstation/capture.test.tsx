import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import DeviceCapture, { type CaptureStage } from './DeviceCapture';
import type { Workspace } from './service';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const metric = {
  label: '合成测量',
  source: 'first',
  unit: '分',
  idx: 1,
  parameter: '题甲',
};
const device = {
  value: 'DV1',
  stamp: 'frozen',
  code: 'DEV01',
  protocol: 'v1',
  firmware: 'fw1',
  label: '隔离设备',
  approval: '隔离核验',
  fields: [metric],
};
const base = {
  version: 'rev1',
  modified: 'v1',
  devices: [device],
  timezone: 'Asia/Shanghai',
  history: [],
};
const open = {
  status: 'open',
  session: '0123456789abcdef0123456789abcdef',
  expires: '2026-12-20 09:15',
  title: device.label,
  firmware: device.firmware,
  approval: device.approval,
  protocol: device.protocol,
};
const received = {
  ...open,
  status: 'received',
  captured: '2026-12-20 09:05',
  record: 'record-A',
  rows: [
    { ...metric, value: '0' },
    { label: '原值', unit: 'u', value: '0.25', source: 'raw' },
  ],
};
const current = {
  task: { name: 'T1', assessment_template: '隔离量表', modified: 'v1' },
  identity: { name: 'P1', patient_name: '合成人员', episode: { name: 'PE1' } },
  timezone: 'Asia/Shanghai',
} as Workspace;
async function mount(status: CaptureStage, width = 1024) {
  const sync = vi.fn();
  await page.viewport(width, 768);
  await render(
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      theme={{ token: { motion: false } }}
    >
      <App>
        <DeviceCapture
          data={{ ...current, capture_status: status }}
          disabled={false}
          sync={sync}
        />
      </App>
    </ConfigProvider>,
  );
  return sync;
}
it('requires binding, polls the session, separates unscored readings and adopts only after review', async () => {
  let reads = 0;
  const writes = vi.fn();
  api.mockReset().mockImplementation(async (url: string, options) => {
    if (url.endsWith('.status')) {
      reads++;
      return {
        message: {
          ...base,
          version: 'rev' + reads,
          current: reads === 1 ? undefined : reads === 2 ? open : received,
        },
      };
    }
    writes(options.data.data);
    return { message: { status: options.data.data.action } };
  });
  const sync = await mount('idle');
  await button('设备采集').click();
  await page.getByLabelText('评估设备').click();
  await page.getByTitle('隔离设备 · DEV01', { exact: true }).click();
  await expect.element(button('开始接收')).toBeDisabled();
  await page.getByRole('checkbox').click();
  await button('开始接收').click();
  await expect.element(page.getByText(/接收至 2026/)).toBeVisible();
  expect(writes.mock.calls[0][0]).toMatchObject({
    name: 'T1',
    stamp: 'frozen',
    device: 'DV1',
    version: 'rev1',
    confirmed: true,
    action: 'open',
  });
  await expect
    .element(page.getByText(/原始记录号 record-A/), { timeout: 9000 })
    .toBeVisible();
  await expect.element(page.getByText('仅供参考')).toBeVisible();
  await expect.element(button('采纳为评分草稿')).toBeDisabled();
  expect(writes).toHaveBeenCalledTimes(1);
  await page.getByRole('checkbox').click();
  await button('采纳为评分草稿').click();
  await expect.poll(() => sync.mock.calls.length).toBe(1);
  expect(writes.mock.calls[1][0]).toMatchObject({
    name: 'T1',
    action: 'adopt',
    version: 'rev3',
  });
  expect(writes.mock.calls[1][0]).not.toHaveProperty('measurements');
}, 18000);
it('isolated input can only be dismissed with a reason', async () => {
  api.mockReset().mockResolvedValueOnce({
    message: {
      ...base,
      current: { status: 'isolated', reason: '单位不匹配' },
    },
  });
  api.mockResolvedValueOnce({ message: { status: 'cancel' } });
  const sync = await mount('isolated', 390);
  await button('采集异常').click();
  await expect.element(page.getByText(/单位不匹配/)).toBeVisible();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  expect(button('采纳为评分草稿').query()).toBeNull();
  await button('结束接收').click();
  await expect.element(button('确认结束')).toBeDisabled();
  await page.getByLabelText('结束原因').fill('待重新核对设备');
  await button('确认结束').click();
  await expect.poll(() => sync.mock.calls.length).toBe(1);
  expect(api.mock.lastCall?.[1].data.data).toMatchObject({
    action: 'cancel',
    reason: '待重新核对设备',
  });
});
it('a newer draft blocks adoption even if the dialog was opened on a waiting task', async () => {
  api.mockReset().mockResolvedValue({
    message: { ...base, modified: 'v2', current: received },
  });
  const sync = await mount('received', 768);
  await button('设备结果待核对').click();
  await expect.element(page.getByText(/当前任务已变更/)).toBeVisible();
  expect(button('采纳为评分草稿').query()).toBeNull();
  await button('关闭并重新载入').click();
  expect(sync).toHaveBeenCalledOnce();
});

it('unconfigured equipment does not expose a start action', async () => {
  api.mockReset().mockResolvedValue({
    message: { ...base, devices: [], blocked: '本机构尚未配置评估设备映射' },
  });
  const sync = await mount('idle');
  await button('设备采集').click();
  await expect.element(page.getByText(/尚未配置/)).toBeVisible();
  expect(button('开始接收').query()).toBeNull();
  await button('关闭').click();
  expect(sync).not.toHaveBeenCalled();
});
