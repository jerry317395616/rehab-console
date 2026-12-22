import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import Consultations from './Consultations';
import PatientIntake from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));

const visitor = {
  key: 'pe:V18',
  name: 'V18',
  patient: 'P19',
  patient_name: '示例患者',
  date: '2026-12-18',
  kind: 'outpatient',
  time: '09:32',
  department: '骨科',
  practitioner_name: '接诊医生',
  company: '示例机构',
  status: 'Open',
  modified: 'm1',
  reception_state: 'waiting',
};

function fixture(ward = false, consult = false) {
  const saved = vi.fn();
  api.mockReset().mockImplementation(async (url, config) => {
    const body = config.data?.data;
    switch (String(url).split('.').pop()) {
      case 'get_options':
        return {
          message: {
            can_create: false,
            site_now: '2026-12-18 10:00:00',
            write_fields: [],
            companies: [],
            departments: [],
            can_read_outpatient: true,
            can_consult: consult,
            can_read_inpatient: ward,
          },
        };
      case 'get_visits':
        return { message: { data: [], total: 0, success: true } };
      case 'board': {
        const count = saved.mock.calls.length;
        const row = ward
          ? {
              ...visitor,
              kind: 'inpatient',
              key: 'ip:V18',
              status: 'Admitted',
              reception_state: undefined,
              can_receive: true,
            }
          : {
              ...visitor,
              actions: count ? ['call', 'priority'] : ['arrive', 'absent'],
              flow: count
                ? {
                    version: 'v2',
                    ticket: '0018',
                    arrival: '2026-12-18 09:36:00',
                  }
                : {},
            };
        return {
          message: {
            rows: [row],
            total: 1,
            counts: { waiting: 1 },
            day: '2026-12-18',
            modes: ward ? ['床旁康复', '治疗区康复'] : undefined,
          },
        };
      }
      case 'change':
      case 'receive':
        saved(body);
        return {
          message: { key: body.key, ticket: ward ? undefined : '0018' },
        };
      default:
        throw new Error(url);
    }
  });
  return saved;
}
const intake = (
  <App>
    <PatientIntake profiles={false} visits initialTab="visits" />
  </App>
);
it.each([390, 1366])(
  'registers arrival, displays the same ticket, then calls the right encounter at %i px',
  async (width) => {
    await page.viewport(width, 860);
    const saved = fixture();
    await render(intake);
    await page.getByRole('tab', { name: '候诊管理' }).click();
    await expect
      .element(page.getByRole('tab', { name: '康复会诊' }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('tab', { name: '住院康复' }))
      .not.toBeInTheDocument();
    const row = page.getByRole('row').filter({ hasText: '示例患者' });
    const signup = row.getByRole('button', { name: '确认签到' });
    await expect.element(signup).toBeVisible();
    expect(signup.element().getBoundingClientRect().right).toBeLessThanOrEqual(
      width,
    );
    await signup.click();
    const dialog = page.getByRole('dialog');
    await expect.element(dialog.getByText(/P19/)).toBeVisible();
    await dialog.getByRole('button', { name: '确认签到' }).click();
    await expect.element(row.getByText('候诊号 0018')).toBeVisible();
    expect(saved.mock.calls[0][0]).toMatchObject({
      key: 'pe:V18',
      patient: 'P19',
      modified: 'm1',
      action: 'arrive',
      version: '',
    });
    await row.getByRole('button', { name: /叫\s*号/ }).click();
    await dialog.getByRole('button', { name: /叫\s*号/ }).click();
    await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
    expect(saved.mock.calls[1][0]).toMatchObject({
      key: 'pe:V18',
      action: 'call',
      version: 'v2',
    });
    expect(saved.mock.calls[1][0].request_id).not.toEqual(
      saved.mock.calls[0][0].request_id,
    );
  },
);

it('requires a mode and a reason when receiving an inpatient', async () => {
  await page.viewport(1366, 860);
  const saved = fixture(true, true);
  await render(intake);
  await page.getByRole('tab', { name: '住院康复' }).click();
  await page.getByRole('button', { name: '接收住院康复' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').click();
  await page.getByText('床旁康复', { exact: true }).last().click();
  await dialog.getByRole('textbox').fill('隔离站接收');
  await dialog.getByRole('button', { name: '接收住院康复' }).click();
  await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(saved.mock.calls[0][0]).toMatchObject({
    key: 'ip:V18',
    mode: '床旁康复',
    reason: '隔离站接收',
  });
});

it.each([true, false])(
  'limits department routing and named physician actions with routing=%s',
  async (routing) => {
    await page.viewport(1366, 860);
    const entered = vi.fn();
    const record = {
      name: 'C102',
      status: 'Submitted',
      modified: 'm1',
      source_department: '骨科',
      target_department: '康复科',
      recipient: '会诊医生甲',
      company: '示例机构',
      expected_at: '2026-12-18 11:30',
      kind: 'inpatient',
      ...(routing
        ? {}
        : {
            patient: 'P19',
            patient_name: '示例患者',
            application: { reason: '申请原因', clinical_question: '示例问题' },
          }),
    };
    api.mockReset().mockImplementation(async (url, config) => {
      entered(config.data.data);
      return {
        message: String(url).endsWith('inbox')
          ? { rows: [record], total: 1 }
          : record,
      };
    });
    await render(
      <App>
        <Consultations routing={routing} />
      </App>,
    );
    await page.getByRole('button', { name: /办\s*理/ }).click();
    const drawer = page.getByRole('dialog');
    await expect
      .element(drawer.getByRole('button', { name: '会诊改派' }))
      .toBeVisible();
    const accept = drawer.getByRole('button', { name: '接收会诊' });
    if (routing) {
      await expect.element(accept).not.toBeInTheDocument();
      await expect.element(page.getByText('示例患者')).not.toBeInTheDocument();
      expect(entered.mock.calls[0][0].box).toBe('department');
    } else {
      await expect.element(drawer.getByText('示例问题')).toBeVisible();
      await accept.click();
      await page
        .getByRole('dialog')
        .last()
        .getByRole('button', { name: '接收会诊' })
        .click();
      await vi.waitFor(() =>
        expect(entered).toHaveBeenCalledWith(
          expect.objectContaining({
            action: 'accept',
            box: 'received',
            name: 'C102',
            modified: 'm1',
          }),
        ),
      );
    }
  },
);

it.each(['Accepted', 'Returned'])(
  'submits the reviewed consultation data for %s',
  async (status) => {
    await page.viewport(1366, 900);
    const request = {
      reason: '申请事由',
      clinical_question: '待评估问题',
      contact: '住院病区',
      expected_at: '2026-12-18 11:30:00',
    };
    const accepted = status === 'Accepted';
    const record = {
      name: 'C104',
      status,
      modified: 'm2',
      company: '示例医院',
      kind: 'inpatient',
      patient: 'P19',
      patient_name: '示例患者',
      key: 'ip:V18',
      source_department: '骨科',
      target_department: '康复科',
      recipient: '会诊医生甲',
      expected_at: request.expected_at,
      application: request,
    };
    const process = vi.fn();
    api.mockReset().mockImplementation(async (url, config) => {
      if (String(url).endsWith('process')) process(config.data.data);
      return {
        message: String(url).endsWith('inbox')
          ? { rows: [record], total: 1 }
          : record,
      };
    });
    await render(
      <App>
        <Consultations />
      </App>,
    );
    if (!accepted) {
      await page.getByRole('combobox', { name: '会诊范围' }).click();
      await page.getByText('我申请的', { exact: true }).last().click();
    }
    await page.getByRole('button', { name: /办\s*理/ }).click();
    const verb = accepted ? '提交意见' : '重新申请';
    await page.getByRole('button', { name: verb }).click();
    const form = page.getByRole('dialog').last();
    if (accepted) {
      await form.getByRole('combobox').click();
      await page.getByText('适宜康复', { exact: true }).last().click();
      await form.getByRole('textbox', { name: '评估意见' }).fill('示例意见');
      await form
        .getByRole('textbox', { name: '后续康复建议' })
        .fill('示例建议');
    }
    await form.getByRole('button', { name: verb }).click();
    await vi.waitFor(() => expect(process).toHaveBeenCalledTimes(1));
    expect(process.mock.calls[0][0]).toMatchObject({
      name: 'C104',
      action: accepted ? 'feedback' : 'resubmit',
      modified: 'm2',
      content: accepted
        ? {
            outcome: 'Suitable',
            assessment: '示例意见',
            plan: '示例建议',
            reason: '',
            reassessment: '',
          }
        : request,
    });
  },
);

it.each(['pe:V18', 'ip:W22'])(
  'hands the consultation opinion back only to its original encounter %s',
  async (key) => {
    await page.viewport(1366, 900);
    const open = vi.fn();
    const record = {
      name: 'C107',
      status: 'Feedback',
      modified: 'm3',
      company: '示例医院',
      kind: key.startsWith('pe:') ? 'outpatient' : 'inpatient',
      key,
      patient: 'P19',
      patient_name: '示例患者',
      source_department: '骨科',
      target_department: '康复科',
      recipient: '会诊医生甲',
      expected_at: '2026-12-18 11:30:00',
    };
    const feedback = {
      outcome: 'Suitable',
      assessment: '合成评估意见',
      plan: '另行安排康复接诊',
    };
    fixture(true, true);
    const intakeApi = api.getMockImplementation();
    if (!intakeApi) throw new Error('Missing intake fixture');
    api.mockImplementation(async (url, config) => {
      if (!String(url).includes('consult_console.'))
        return intakeApi(url, config);
      const body = config.data.data;
      if (String(url).endsWith('inbox')) {
        const rows = body.box === 'sent' ? [record] : [];
        return { message: { rows, total: rows.length } };
      }
      if (
        String(url).endsWith('detail') &&
        body.box === 'sent' &&
        body.name === record.name
      )
        return { message: { ...record, feedback } };
      throw new Error(url);
    });
    await render(
      <App>
        <PatientIntake
          profiles={false}
          visits
          initialTab="visits"
          onOpenWorkstation={open}
        />
      </App>,
    );
    await page.getByRole('tab', { name: '康复会诊' }).click();
    await page.getByRole('combobox', { name: '会诊范围' }).click();
    await page.getByText('我申请的', { exact: true }).last().click();
    await page.getByRole('button', { name: /查\s*看/ }).click();
    const dialog = page.getByRole('dialog');
    await expect.element(dialog.getByText(feedback.plan)).toBeVisible();
    await expect
      .element(dialog.getByText(/治疗请由有权限的医师另行下达/))
      .toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: '更正意见' }))
      .not.toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
    await dialog.getByRole('button', { name: '返回原就诊' }).click();
    expect(open).toHaveBeenCalledExactlyOnceWith(key);
    expect(
      api.mock.calls.some(([url]) =>
        String(url).endsWith('consult_console.process'),
      ),
    ).toBe(false);
  },
);
