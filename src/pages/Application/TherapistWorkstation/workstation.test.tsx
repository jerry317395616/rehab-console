import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TherapistWorkstation from './index';
import TaskDrawer from './TaskDrawer';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));

it.each([false, true])(
  'opens an empty identity check for a selected phone task (rescheduled: %s)',
  async (rescheduled) => {
    await page.viewport(390, 844);
    const row = {
      name: 'TASK-1',
      patient_name: '用例患者',
      therapy_type: '训练项目',
      rehab_order: 'ORDER-1',
      starts_at: '2026-12-01 09:00',
      ends_at: '2026-12-01 09:30',
      assigned_to_name: '用例治疗师',
      phase: 'Arrival',
    };
    const requests: Record<string, unknown>[] = [];
    api.mockImplementation(async (url, config) => {
      if (url.endsWith('.options'))
        return {
          message: {
            date: '2026-12-01',
            timezone: 'Asia/Shanghai',
            scope: 'mine',
          },
        };
      if (url.endsWith('.queue')) {
        requests.push(config.params);
        return { message: { success: true, total: 1, data: [row] } };
      }
      expect(url).toMatch(/\.detail$/);
      expect(config.params.name).toBe('TASK-1');
      return {
        message: {
          task: {
            ...row,
            status: 'Scheduled',
            patient: 'P-1',
            modified: 'v1',
            execution: {},
          },
          identity: { patient_name: row.patient_name },
          visit: { name: 'VISIT-1' },
          own: true,
          responsible_name: '用例治疗师',
          timezone: 'Asia/Shanghai',
          now: '2026-12-01 09:00',
          arrival: rescheduled
            ? {
                label: '原安排已变更，请重新核对',
                status: 'Stale',
                queue_number: 'K-OLD',
                actual_at: '2026-12-01 08:11',
              }
            : { label: '未到达', status: 'Not Arrived' },
          can_arrive: true,
          episodes: [],
          qualification: { passed: true },
          capabilities: {},
          plans: [],
          run: { units: [], observations: [] },
        },
      };
    });
    await render(
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <TherapistWorkstation />
        </App>
      </ConfigProvider>,
    );
    await expect.element(page.getByText(row.patient_name)).toBeVisible();
    await page.getByRole('button', { name: '后一天' }).click();
    await expect.poll(() => requests.at(-1)?.date).toBe('2026-12-02');
    await page.getByRole('button', { name: '今天' }).click();
    await page.getByLabelText('搜索治疗任务').fill('训练');
    await userEvent.keyboard('{Enter}');
    await page.getByRole('tab', { name: '待到诊' }).click();
    await expect
      .poll(() => requests.at(-1))
      .toMatchObject({
        date: '2026-12-01',
        keyword: '训练',
        tab: 'Arrival',
        scope: 'mine',
      });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      window.innerWidth + 1,
    );
    await page.getByRole('button', { name: '打开任务' }).click();
    const drawer = page.getByRole('dialog');
    await expect.element(drawer.getByText('VISIT-1')).toBeVisible();
    if (rescheduled) {
      await expect
        .element(drawer.getByText('改约前的签到已失效'))
        .toBeVisible();
      expect(drawer.element().textContent).not.toMatch(/K-OLD|08:11/);
    }
    await drawer
      .getByRole('button', { name: rescheduled ? '重新登记到诊' : '登记到诊' })
      .click();
    const context = drawer.getByRole('region', { name: '患者核对' });
    await expect.element(context.getByText('本次就诊 VISIT-1')).toBeVisible();
    await expect.element(context.getByText('任务 TASK-1')).toBeVisible();
    await expect.element(context.getByText('康复医嘱 ORDER-1')).toBeVisible();
    expect(context.element().textContent).not.toContain('P-1');
    await expect
      .element(drawer.getByLabelText('现场核对的患者编号'))
      .toHaveValue('');
    await expect
      .element(drawer.getByLabelText('现场核对的患者姓名'))
      .toHaveValue('');
    await expect
      .element(drawer.getByLabelText('现场核对的患者编号'))
      .toBeVisible();
    await expect
      .element(drawer.getByLabelText('现场核对的患者姓名'))
      .toBeVisible();
    expect(drawer.element().scrollWidth).toBeLessThanOrEqual(
      window.innerWidth + 1,
    );
  },
);

it('refreshes eligibility at the server boundary and retries only a transient read', async () => {
  let reads = 0;
  api.mockImplementation(async (url) => {
    if (!url.endsWith('.detail')) throw Error('unexpected command');
    reads++;
    if (reads === 2) throw { response: { status: 504 } };
    return {
      message: {
        task: {
          name: 'TASK-R',
          status: 'Accepted',
          patient: 'P',
          modified: 'V',
          therapy_type: '模拟训练',
          execution: {},
        },
        identity: { patient_name: '用例' },
        own: true,
        episode: 'EP',
        episodes: [],
        plans: [],
        capabilities: {},
        visit: { key: 'pe:V', name: 'V' },
        arrival: { label: '已到诊', status: 'Waiting' },
        qualification: { passed: true },
        run: { units: [], observations: [] },
        onsite: {
          can_verify: true,
          clinical_ready: true,
          identity: true,
          risk_check: true,
        },
        start_window:
          reads === 1
            ? { reason: '未到预约开始时间', refresh_after_ms: 350 }
            : {},
      },
    };
  });
  const changed = vi.fn();
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <TaskDrawer name="TASK-R" onClose={vi.fn()} onChanged={changed} />
      </App>
    </ConfigProvider>,
  );
  const drawer = page.getByRole('dialog', { name: /治疗任务/ });
  await expect
    .element(drawer.getByText('未到预约开始时间'))
    .toBeInTheDocument();
  await expect
    .element(drawer.getByRole('button', { name: '开始治疗' }))
    .toBeVisible();
  expect(reads).toBe(3);
  expect(changed).not.toHaveBeenCalled();
});

it('keeps edited fields and the request id on retry, and distinguishes a saved task from a failed reload', async () => {
  await page.viewport(390, 768);
  const changed = vi.fn();
  const actions: { request: string; action: string; data: { note: string } }[] =
    [];
  let attempts = 0;
  api.mockImplementation(async (url, config) => {
    if (url.endsWith('.command')) {
      actions.push(config.data);
      if (actions.length === 1) throw new Error('interrupted');
      return { message: {} };
    }
    expect(url).toMatch(/\.detail$/);
    if (++attempts === 2) throw new Error('offline');
    return {
      message: {
        task: {
          name: 'TASK-2',
          modified: 'version1',
          patient: 'P2',
          status: actions.length ? 'Accepted' : 'Scheduled',
          therapy_type: '训练',
          execution: {},
        },
        identity: { patient_name: '模拟患者' },
        own: true,
        visit: { key: 'pe:V-2', name: 'V-2' },
        episode: 'EP-2',
        episodes: [],
        capabilities: { can_accept: !actions.length },
        arrival: { label: '已到诊', status: 'Waiting' },
        qualification: { passed: true },
        plans: [],
        run: { units: [], observations: [] },
      },
    };
  });
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <TaskDrawer name="TASK-2" onClose={vi.fn()} onChanged={changed} />
      </App>
    </ConfigProvider>,
  );
  const drawer = page.getByRole('dialog', { name: /治疗任务/ });
  await drawer.getByRole('button', { name: '确认接单' }).click();
  const note = drawer.getByLabelText('接单交接说明');
  await note.fill('交接说明测试');
  await drawer.getByRole('button', { name: /返\s*回/ }).click();
  await page.getByRole('button', { name: '继续填写' }).click();
  await expect.element(note).toHaveValue('交接说明测试');
  const save = drawer.getByRole('button', { name: '确认保存' });
  await save.click();
  await expect
    .element(drawer.getByRole('button', { name: '刷新任务' }))
    .toBeVisible();
  await expect.element(note).toHaveValue('交接说明测试');
  expect(changed).not.toHaveBeenCalled();
  await save.click();
  await expect
    .element(drawer.getByText('已接单', { exact: true }))
    .toBeVisible();
  await expect
    .element(drawer.getByText('最新任务详情加载失败，请刷新任务。'))
    .toBeVisible();
  expect(actions).toHaveLength(2);
  expect(actions[0]).toMatchObject({
    action: 'execution_claim',
    data: { note: '交接说明测试' },
  });
  expect(actions[0].request).toBeTruthy();
  expect(actions[1].request).toEqual(actions[0].request);
  await drawer.getByRole('button', { name: '刷新任务' }).click();
  await expect.element(drawer.getByText('V-2', { exact: true })).toBeVisible();
  await expect
    .element(drawer.getByText('已接单', { exact: true }))
    .toBeVisible();
  expect(actions).toHaveLength(2);
});
