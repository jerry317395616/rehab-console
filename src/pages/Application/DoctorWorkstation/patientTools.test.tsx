import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import DoctorWorkstation from './index';
import OrderJourney from './OrderJourney';
import type { OrderDetail } from './service';

const api = vi.hoisted(() => vi.fn());
const outpatientSources = [{ kind: 'outpatient', today: true }];
vi.mock('@umijs/max', () => ({
  request: api,
  history: { block: () => () => {} },
}));

it('opens the current doctor’s outpatient picker for an overview handoff', async () => {
  api.mockImplementation(async (url, config) => {
    if (url.endsWith('.get_options'))
      return {
        message: {
          doctor: [{ value: 'D-1' }],
          patient_sources: outpatientSources,
        },
      };
    expect(url).toMatch(/\.get_patient_choices$/);
    expect(config.params).toMatchObject({
      scope: 'mine',
      view: 'today',
      kind: 'outpatient',
    });
    return {
      message: {
        data: [{ patient: 'P-1', patient_name: '概览测试患者' }],
        total: 1,
      },
    };
  });
  await render(
    <App>
      <DoctorWorkstation initialPicker />
    </App>,
  );
  await expect
    .element(page.getByRole('dialog', { name: '选择患者及就诊' }))
    .toBeVisible();
  await expect.element(page.getByText('概览测试患者')).toBeVisible();
});

it('opens the original submission sheet from a formal order and returns to the order', async () => {
  const visit = {
    key: 'pe:V7',
    name: 'V7',
    kind: 'outpatient',
    patient_name: '甲',
    patient: 'P1',
  };
  const order = {
    name: 'RHB-ORDER-1',
    doctype: 'Rehab Order',
    kind: 'Treatment',
    title: 'YZ-1',
    status: 'Authorized',
    order_items: [{ kind: 'Treatment', order_item: 'YZ-1' }],
  };
  const source = {
    name: 'SHEET-1',
    doctype: 'Rehab Clinical Workspace',
    creation: '2026-12-03 09:00:00',
    positions: [2],
    plans: [
      {
        name: 'PL1',
        title: '训练方案',
        revision: 3,
        line: 4,
        status: 'Effective',
        episode: 'E1',
      },
    ],
  };
  api.mockImplementation(async (url, config) => {
    if (url.endsWith('.get_options'))
      return { message: { doctor: [], patient_sources: outpatientSources } };
    if (url.endsWith('.get_context'))
      return {
        message: {
          context: visit,
          visit: { row: visit, values: {} },
          records: [order],
        },
      };
    if (url.endsWith('.tracking')) {
      expect(config.params).toMatchObject({
        patient: 'P1',
        key: 'pe:V7',
        name: order.name,
      });
      return {
        message: {
          patient: 'P1',
          key: 'pe:V7',
          name: order.name,
          assignments: null,
          tasks: [
            { name: 'T1', starts: '2026-12-04 11:00:00', status: 'Completed' },
          ],
          sessions: [
            {
              name: 'S1',
              starts: '2026-12-04 11:05:00',
              title: '治疗完成',
              body: '不应展示治疗记录全文',
            },
          ],
        },
      };
    }
    expect(url).toMatch(/\.get_order$/);
    if (config.params.name === source.name) {
      expect(config.params.doctype).toBe(source.doctype);
      return {
        message: {
          row: {
            ...source,
            kind: 'OrderDraft',
            title: '医嘱开单清单',
            status: 'Completed',
          },
          content: {},
        },
      };
    }
    expect(config.params).toEqual({ name: order.name, doctype: order.doctype });
    return {
      message: { row: order, content: {}, opening_sources: [source] },
    };
  });
  await render(
    <App>
      <DoctorWorkstation initialEncounter="pe:V7" />
    </App>,
  );
  await page.getByRole('button', { name: 'YZ-1', exact: true }).click();
  await page.getByRole('tab', { name: '医嘱时间线' }).click();
  await expect
    .element(page.getByText('2026-12-04 11:00 · 预约时段'))
    .toBeVisible();
  await expect
    .element(page.getByText('2026-12-04 11:05 · 实际治疗 · 已提交'))
    .toBeVisible();
  await expect.element(page.getByText(/责任分派可能不完整/)).toBeVisible();
  expect(page.getByText('不应展示治疗记录全文').query()).toBeNull();
  await page.getByRole('tab', { name: '开单来源' }).click();
  await expect.element(page.getByText('训练方案 · V3 · 第 4 项')).toBeVisible();
  await page.getByRole('button', { name: 'SHEET-1' }).click();
  await expect.element(page.getByText('开单清单已处理')).toBeVisible();
  await page.getByRole('button', { name: '返回正式医嘱' }).click();
  await expect.element(page.getByText(order.name)).toBeVisible();
});

it('identifies the missing visit access and can reopen the workstation after authorization', async () => {
  api.mockReset();
  api
    .mockRejectedValueOnce({
      response: {
        status: 403,
        data: {
          _server_messages: JSON.stringify([
            JSON.stringify({ message: '缺少门诊接诊或住院记录读取权限。' }),
          ]),
        },
      },
    })
    .mockResolvedValue({
      message: { doctor: [], patient_sources: outpatientSources },
    });
  await render(
    <App>
      <DoctorWorkstation />
    </App>,
  );
  await expect
    .element(page.getByText(/当前账号无法读取就诊来源/))
    .toBeVisible();
  expect(api).toHaveBeenCalledTimes(1);
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect
    .element(page.getByRole('button', { name: '选择患者' }))
    .toBeVisible();
});

it('explains missing searchable sources before issuing any patient query', async () => {
  api
    .mockReset()
    .mockResolvedValue({ message: { doctor: [], patient_sources: [] } });
  await render(
    <App>
      <DoctorWorkstation />
    </App>,
  );
  await expect
    .element(page.getByText('当前账号没有可查询的就诊来源'))
    .toBeVisible();
  await expect
    .element(page.getByRole('button', { name: '选择患者' }))
    .toBeDisabled();
  expect(api).toHaveBeenCalledTimes(1);
});

it('opens the exact encounter handed over by registration without selecting the patient a second time', async () => {
  api.mockImplementation(async (url, config) => {
    if (url.endsWith('.get_options'))
      return { message: { doctor: [], patient_sources: outpatientSources } };
    expect(url).toMatch(/\.get_context$/);
    expect(config.params.key).toBe('pe:V7');
    const row = {
      key: 'pe:V7',
      name: 'V7',
      kind: 'outpatient',
      patient_name: '甲',
      patient: 'P1',
    };
    return {
      message: { context: row, visit: { row, values: {} }, records: [] },
    };
  });
  await render(
    <App>
      <DoctorWorkstation initialEncounter="pe:V7" />
    </App>,
  );
  await expect.element(page.getByText('本次就诊 V7')).toBeVisible();
});

it('leaves the workstation without a selected patient if the encounter lookup is denied', async () => {
  api.mockImplementation(async (url) => {
    if (url.endsWith('.get_options'))
      return { message: { doctor: [], patient_sources: outpatientSources } };
    throw new Error('无权访问就诊');
  });
  await render(
    <App>
      <DoctorWorkstation initialEncounter="pe:restricted" />
    </App>,
  );
  await expect
    .element(page.getByText('无法打开登记时选择的就诊'))
    .toBeVisible();
  await expect
    .element(page.getByRole('button', { name: '选择患者' }))
    .toBeVisible();
});

it('keeps both clinical tools on the selected visit and protects an unsaved course', async () => {
  const row = {
    key: 'pe:V42',
    name: 'V42',
    patient: 'P17',
    patient_name: '用例患者',
    kind: 'outpatient',
    completion_blocker: '完成接诊需要门诊接诊（Patient Encounter）的提交权限。',
    date: '2026-11-30',
    status: 'Open',
    company: '用例医院',
  };
  api.mockImplementation(async (url, config) => {
    const method = String(url).split('.').pop();
    switch (method) {
      case 'get_options':
        return {
          message: {
            doctor: [{ value: 'D1' }],
            patient_sources: outpatientSources,
          },
        };
      case 'get_patient_choices':
      case 'get_patient_encounters':
        return { message: { data: [row], total: 1 } };
      case 'get_context':
        return {
          message: { context: row, visit: { row, values: {} }, records: [] },
        };
      case 'workspace':
        expect(config.params).toMatchObject({
          patient: 'P17',
          encounter_key: 'pe:V42',
        });
        return {
          message: {
            editable: true,
            can_read_plan: false,
            can_create_plan: false,
            plan_missing_permissions: ['read', 'create'],
            teams: [],
            episodes: [],
            goals: [],
            orders: [],
          },
        };
      case 'episodes':
        expect(config.params).toMatchObject({
          patient: 'P17',
          encounter: 'pe:V42',
        });
        return { message: [] };
      default:
        throw Error(`未预期的接口 ${method}`);
    }
  });
  await render(
    <App>
      <DoctorWorkstation />
    </App>,
  );
  await page.getByRole('button', { name: '选择患者' }).click();
  await page.getByRole('radio', { name: /用例患者/ }).click();
  await page.getByRole('radio', { name: /V42/ }).click();
  await page.getByRole('button', { name: '进入本次就诊' }).click();
  await expect.element(page.getByText(/完成接诊需要门诊接诊/)).toBeVisible();
  await page.getByRole('button', { name: '疗程与治疗计划' }).click();
  const identity = page
    .getByRole('dialog', { name: /疗程与治疗计划/ })
    .getByRole('region', { name: '患者核对' });
  await expect.element(identity.getByText('患者编号 P17')).toBeVisible();
  await expect.element(identity.getByText('本次就诊 V42')).toBeVisible();
  await expect.element(page.getByText(/还缺少读取、新建权限/)).toBeVisible();
  await page.getByRole('button', { name: '建立疗程' }).click();
  await expect
    .element(
      page
        .getByRole('region', { name: '疗程办理核对' })
        .getByText('本次就诊 V42', { exact: true }),
    )
    .toBeVisible();
  await page.getByLabelText('疗程名称').fill('尚未保存的疗程');
  await page
    .getByRole('dialog', { name: /疗程与治疗计划/ })
    .getByRole('button', { name: 'Close' })
    .click();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect
    .element(page.getByLabelText('疗程名称'))
    .toHaveValue('尚未保存的疗程');
  await page
    .getByRole('dialog', { name: /疗程与治疗计划/ })
    .getByRole('button', { name: 'Close' })
    .click();
  await page.getByRole('button', { name: '放弃并关闭' }).click();
  await page.getByRole('button', { name: '患者病历与结案' }).click();
  await page.getByRole('tab', { name: '医患沟通与疗程小结' }).click();
  await expect
    .element(page.getByText(/本次就诊尚无可查看的康复疗程/))
    .toBeVisible();
});

it('does not project treatment sessions across encounters and restores the trace on retry', async () => {
  const bound = { patient: 'P1', key: 'pe:V1' };
  const base = { ...bound, name: 'order-1', assignments: [], tasks: [] };
  const session = {
    name: 's1',
    starts: '2026-12-03 12:30:00',
    title: '来自其他就诊',
  };
  api
    .mockResolvedValueOnce({
      message: { ...base, key: 'pe:other', sessions: [session] },
    })
    .mockResolvedValueOnce({ message: { ...base, sessions: [] } });
  const record = {
    row: {
      name: 'order-1',
      doctype: 'Rehab Order',
      kind: 'Treatment',
      status: 'Authorized',
      title: '康复训练',
      modified: '1',
      author: '医师',
      reviewer: '',
      can_edit: false,
      can_cancel: false,
      can_review: false,
      can_stop: false,
      stop_state: 'Scheduled',
      stop_at: '2026-12-05 11:20:00',
    },
    content: { sessions_planned: 3 },
  } satisfies OrderDetail;
  await render(<OrderJourney bound={bound} record={record} />);
  await expect.element(page.getByText('无法补充执行轨迹')).toBeVisible();
  expect(page.getByText(/来自其他就诊/).query()).toBeNull();
  await page.getByRole('button', { name: '重新加载' }).click();
  await expect.element(page.getByText('已提交治疗记录 0 条')).toBeVisible();
  await expect.element(page.getByText(/计划停止 · 尚未生效/)).toBeVisible();
});
