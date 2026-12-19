import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ReceptionTools from './ReceptionTools';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const context = { company: '示例机构', department: '示例康复科' };
const choice = (value: string) => ({ value, label: value });
const opts = {
  can_create: true,
  can_read_outpatient: true,
  can_read_inpatient: false,
  companies: [choice(context.company)],
  departments: [choice(context.department)],
  appointment_types: [choice('普通门诊')],
  site_now: '2026-12-19 10:00',
  states: {},
  write_fields: [],
  clinical_fields: [],
};

async function open(his: boolean, width = 1366) {
  await page.viewport(width, 880);
  const save = vi.fn();
  api.mockReset().mockImplementation(async (url, config) => {
    const p = config.data.data;
    const entry = {
      name: 'Q1',
      code: 'SABC12345',
      his,
      created: '2026-12-19 09:32',
      patient_name: '示例甲',
    };
    switch (String(url).split('.').pop()) {
      case 'inbox':
        return { message: { rows: [entry], his } };
      case 'inspect':
        return {
          message: {
            profile: { first_name: '示例甲', dob: '1980-02-09', sex: 'Female' },
            number: entry.code,
            stamp: 'v1',
            possible: his,
            known: his,
            candidates: his ? [choice('P1')] : [],
            create: !his,
            practitioner: his ? 'DR101' : undefined,
            appointment_type: '普通门诊',
            visit_type: '复诊',
          },
        };
      case 'doctors':
        return { message: [choice('示例医生')] };
      case 'issue':
        return { message: { token: 'x'.repeat(43), seconds: 600 } };
      case 'resolve':
        save(p);
        return { message: { status: 'accepted', key: 'pe:V1' } };
      default:
        throw Error(url);
    }
  });
  await render(
    <App>
      <ReceptionTools initial={context} opts={opts} refresh={() => {}} />
    </App>,
  );
  await page.getByRole('button', { name: /接待服务/ }).click();
  await expect.element(page.getByText('SABC12345')).toBeVisible();
  return save;
}
it.each([true, false])(
  'reviews a submitted registration before the encounter, HIS=%s',
  async (his) => {
    const submit = await open(his);
    await page.getByRole('button', { name: '核对登记' }).click();
    const modal = page.getByRole('dialog').last();
    if (his) {
      await expect.element(modal.getByText('DR101')).toBeVisible();
      await expect
        .element(modal.getByText('新建患者档案'))
        .not.toBeInTheDocument();
    } else {
      await modal.getByText('新建患者档案').click();
      await modal.getByRole('combobox').first().click();
      await page.getByText('示例医生', { exact: true }).last().click();
      await modal.getByRole('combobox').last().click();
      await page.getByText('普通门诊', { exact: true }).last().click();
      await modal.getByText('初诊', { exact: true }).click();
    }
    await modal.getByRole('textbox', { name: '就诊原因' }).fill('现场核对');
    await modal.getByRole('checkbox').click();
    await modal.getByRole('button', { name: '确认登记' }).click();
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(submit.mock.calls[0][0]).toMatchObject({
      name: 'Q1',
      patient: his ? 'P1' : '',
      confirm: true,
      action: 'accept',
      stamp: 'v1',
      ...(his
        ? {}
        : {
            practitioner: '示例医生',
            appointment_type: '普通门诊',
            visit_type: '初诊',
          }),
    });
  },
);
it('issues a scannable registration code on small screens', async () => {
  await open(false, 390);
  await page.getByRole('button', { name: /生成预登记码/ }).click();
  await expect.element(page.getByText(/一人一码/)).toBeVisible();
  expect(document.querySelector('canvas, .ant-qrcode svg')).toBeTruthy();
  expect(api.mock.calls.at(-1)?.[1].data.data).toMatchObject({
    ...context,
    kind: 'register',
  });
});
