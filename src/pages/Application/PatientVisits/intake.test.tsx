import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import PatientIntake from '../PatientIntake';
import PatientVisits from './index';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));

const existing = {
  key: 'pe:V18',
  name: 'V18',
  kind: 'outpatient',
  date: '2026-11-30',
  time: '09:30',
  company: '示例医院',
  department: '康复科',
  practitioner_name: '接诊医师',
  patient: 'P17',
  patient_name: '示例患者',
  status: 'Open',
};

function backend(withVisit: boolean) {
  const preview = vi.fn();
  api.mockReset().mockImplementation(async (url, config) => {
    const method = String(url).split('.').pop();
    const params = config.params;
    switch (method) {
      case 'get_options':
        return {
          message: {
            can_create: true,
            site_now: '2026-11-30 09:00:00',
            write_fields: ['patient'],
            companies: [],
            departments: [],
          },
        };
      case 'references':
        return { message: [] };
      case 'get_patients':
        expect(params).toMatchObject({
          keyword: '13700001111',
          status: 'Active',
        });
        return {
          message: {
            data: [{ name: 'P17', patient_name: '示例患者', sex: 'Male' }],
            total: 1,
            success: true,
          },
        };
      case 'get_visits':
        if (params.patient && params.view === 'current') {
          expect(params).toMatchObject({
            patient: 'P17',
            kind: 'outpatient',
            date_from: '2026-11-30',
            date_to: '2026-11-30',
          });
          return {
            message: {
              data: withVisit ? [existing] : [],
              total: withVisit ? 1 : 0,
              success: true,
            },
          };
        }
        return { message: { data: [], total: 0, success: true } };
      case 'get_detail':
        expect(params.key).toBe(existing.key);
        return {
          message: { row: existing, values: {}, related: {}, history: [] },
        };
      case 'preview_save':
        preview(config.data.data);
        return {
          message: { token: 'V19-token', notice: '核对接诊', changes: [] },
        };
      case 'confirm_save':
        throw new Error('保存后连接中断');
      case 'get_receipt':
        expect(params.request_id).toBe(preview.mock.calls[0][0].request_id);
        return { message: { key: 'pe:V19' } };
      default:
        throw new Error(String(method));
    }
  });
  return preview;
}

async function selectExistingPatient() {
  await page.getByRole('button', { name: '登记就诊' }).click();
  await page.getByRole('searchbox', { name: '查找患者' }).fill('13700001111');
  await page.getByRole('button', { name: '查找患者' }).click();
  const result = page.getByRole('row').filter({ hasText: 'P17' });
  await expect.element(result.getByText('男', { exact: true })).toBeVisible();
  expect(result.element().textContent).not.toContain('Male');
  await page.getByRole('button', { name: '选择患者' }).click();
}

it.each([390, 768, 1366])(
  'keeps patient identity, status and authorized actions reachable at %i px',
  async (width) => {
    await page.viewport(width, 844);
    backend(false);
    const fallback = api.getMockImplementation();
    if (!fallback) throw new Error('缺少测试接口');
    api.mockImplementation(async (url, config) => {
      if (String(url).endsWith('.get_options')) {
        const response = await fallback(url, config);
        return { message: { ...response.message, can_create: false } };
      }
      if (String(url).endsWith('.get_visits')) {
        return {
          message: {
            data: [
              existing,
              {
                ...existing,
                key: 'pe:V20',
                name: 'V20',
                patient: 'P20',
                can_edit: true,
              },
            ],
            total: 2,
            success: true,
          },
        };
      }
      return fallback(url, config);
    });
    await render(
      <App>
        <PatientVisits />
      </App>,
    );
    const first = page.getByRole('row').filter({ hasText: 'V18' });
    const second = page.getByRole('row').filter({ hasText: 'V20' });
    await expect.element(first.getByText(/P17/)).toBeVisible();
    await expect.element(second.getByText(/P20/)).toBeVisible();
    await expect
      .element(first.getByText('进行中', { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole('button', { name: '登记就诊' }))
      .not.toBeInTheDocument();
    await expect
      .element(first.getByRole('button', { name: /更多就诊操作/ }))
      .not.toBeInTheDocument();
    const details = first.getByRole('button', { name: '查看详情' });
    expect(details.element().getBoundingClientRect().right).toBeLessThanOrEqual(
      window.innerWidth,
    );
    await second.getByRole('button', { name: '更多就诊操作 V20' }).click();
    await expect
      .element(page.getByRole('menuitem', { name: '修改资料' }))
      .toBeVisible();
    await expect
      .element(page.getByRole('menuitem', { name: '作废接诊' }))
      .not.toBeInTheDocument();
  },
);

it('shows the date query scope and clears it when the full visit list is available', async () => {
  backend(false);
  const fallback = api.getMockImplementation();
  if (!fallback) throw new Error('缺少就诊测试接口');
  const notice = '按日期仅显示门诊记录。';
  api.mockImplementation(async (url, config) => {
    if (String(url).endsWith('.get_visits')) {
      return {
        message: {
          data: [existing],
          total: 1,
          success: true,
          scope_notice: config.params.view === 'today' ? notice : undefined,
        },
      };
    }
    return fallback(url, config);
  });
  await render(
    <App>
      <PatientVisits />
    </App>,
  );
  await expect.element(page.getByText(notice)).toBeVisible();
  await page.getByText('全部就诊', { exact: true }).click();
  await expect.element(page.getByText(notice)).not.toBeInTheDocument();
  await expect
    .element(page.getByText(existing.patient_name, { exact: true }))
    .toBeVisible();
});

it('hands the patient returned by first-time registration to the visit form, even if the visit preview needs a retry', async () => {
  const visitPreview = backend(false);
  const visitApi = api.getMockImplementation();
  if (!visitApi) throw new Error('缺少就诊测试接口');
  const createPatient = vi.fn(() => ({
    message: { name: 'PAT-NEW', replayed: false },
  }));
  let failPreview = true;
  api.mockImplementation(async (url, config) => {
    const method = String(url).split('.').pop();
    if (String(url).includes('.patient_registration_console.')) {
      if (method === 'get_options')
        return {
          message: {
            can_create: true,
            read_fields: [],
            write_fields: ['first_name', 'sex'],
            genders: [{ value: 'Female', label: '女' }],
            countries: [],
            identity_types: [],
            sources: [],
          },
        };
      if (method === 'get_patients')
        return { message: { data: [], total: 0, success: true } };
      if (method === 'preview_save') {
        expect(config.data.data.values.sex).toBe('Female');
        return {
          message: {
            token: 'archive-token',
            can_confirm: true,
            candidates: [],
            changes: [],
            notice: '查重完成',
          },
        };
      }
      if (method === 'confirm_save') return createPatient();
    }
    if (method === 'get_visits' && config.params.patient === 'PAT-NEW')
      return { message: { data: [], total: 0, success: true } };
    if (method === 'preview_save' && failPreview) {
      failPreview = false;
      throw new Error('网络暂时不可用');
    }
    return visitApi(url, config);
  });
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <PatientVisits allowRegistration />
      </App>
    </ConfigProvider>,
  );
  await page.getByRole('button', { name: '登记就诊' }).click();
  await page.getByRole('searchbox', { name: '查找患者' }).fill('林宁');
  await page.getByRole('button', { name: '查找患者' }).click();
  await page.getByRole('button', { name: '新建患者档案' }).click();
  await page.getByLabelText('性别').click();
  await expect
    .element(page.getByRole('option', { name: '女' }))
    .toBeInTheDocument();
  await userEvent.keyboard('{Enter}');
  await page.getByRole('button', { name: '查重并预览' }).click();
  await page.getByRole('button', { name: '保存并继续登记' }).click();
  await page.getByRole('button', { name: '核对并预览' }).click();
  await expect
    .element(page.getByText('操作失败，请核对资料或重新加载。'))
    .toBeVisible();
  await page.getByRole('button', { name: '核对并预览' }).click();
  await expect
    .element(page.getByRole('button', { name: '确认保存接诊' }))
    .toBeVisible();
  expect(visitPreview.mock.calls[0][0].values.patient).toBe('PAT-NEW');
  expect(createPatient).toHaveBeenCalledOnce();
});

it('continues the exact same-day visit without creating another encounter', async () => {
  const preview = backend(true);
  const openDoctor = vi.fn();
  await render(
    <App>
      <PatientVisits onOpenWorkstation={openDoctor} />
    </App>,
  );
  await selectExistingPatient();
  await expect
    .element(page.getByText('接诊医师', { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole('button', { name: '另建一次门诊' }))
    .toBeVisible();
  await page.getByRole('button', { name: '继续本次就诊' }).click();
  await page.getByRole('button', { name: '进入医生工作站' }).click();
  expect(openDoctor).toHaveBeenCalledWith('pe:V18');
  expect(preview).not.toHaveBeenCalled();
});

it('retains the selected patient for a new visit and resolves an uncertain save by the original receipt', async () => {
  const preview = backend(false);
  const openDoctor = vi.fn();
  await render(
    <App>
      <PatientVisits onOpenWorkstation={openDoctor} />
    </App>,
  );
  await selectExistingPatient();
  await page.getByRole('button', { name: '核对并预览' }).click();
  await page.getByRole('button', { name: '确认保存接诊' }).click();
  await page.getByRole('button', { name: '进入医生工作站' }).click();
  expect(preview).toHaveBeenCalledTimes(1);
  expect(preview.mock.calls[0][0].values.patient).toBe('P17');
  expect(openDoctor).toHaveBeenCalledWith('pe:V19');
  await page.getByRole('button', { name: '继续登记下一位' }).click();
  await expect
    .element(page.getByRole('searchbox', { name: '查找患者' }))
    .toHaveValue('');
});

it('returns to the same unsaved visit after dismissing the discard confirmation', async () => {
  const preview = backend(false);
  await page.viewport(390, 844);
  await render(
    <App>
      <PatientVisits />
    </App>,
  );
  await selectExistingPatient();
  const editor = page.getByRole('dialog').filter({ hasText: '新建门诊接诊' });
  const note = page.getByRole('textbox', { name: /操作说明/ });
  await note.fill('同名患者编号已核对');
  await editor.getByRole('button', { name: /取\s*消/ }).click();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await expect.element(note).toHaveValue('同名患者编号已核对');
  await editor.getByRole('button', { name: '核对并预览' }).click();
  await expect
    .element(editor.getByRole('button', { name: '确认保存接诊' }))
    .toBeVisible();
  await editor.getByRole('button', { name: '返回填写' }).click();
  await expect.element(note).toHaveValue('同名患者编号已核对');
  expect(preview).toHaveBeenCalledTimes(1);
  expect(
    api.mock.calls.some(([url]) => String(url).endsWith('.confirm_save')),
  ).toBe(false);
});

it('scrolls only the visit rows, keeps the header and pagination in place and refits a shorter viewport', async () => {
  await page.viewport(1366, 768);
  backend(false);
  const original = api.getMockImplementation();
  if (!original) throw new Error('缺少就诊测试接口');
  api.mockImplementation(async (url, config) => {
    if (!String(url).endsWith('.get_visits')) return original(url, config);
    const size = Number(config.params.page_size);
    const offset = (Number(config.params.current) - 1) * size;
    return {
      message: {
        success: true,
        total: 128,
        data: Array.from({ length: size }, (_, i) => ({
          ...existing,
          key: `pe:V${offset + i + 1}`,
          name: `V${offset + i + 1}`,
        })),
      },
    };
  });
  await render(
    <App>
      <div style={{ height: '80dvh' }}>
        <PatientIntake initialTab="visits" visits profiles={false} />
      </div>
    </App>,
  );
  await expect
    .element(page.getByRole('cell', { name: 'V50', exact: true }))
    .toBeInTheDocument();
  await expect
    .element(page.getByRole('tab', { name: '患者档案' }))
    .not.toBeInTheDocument();
  const heading = page.getByRole('columnheader', { name: '就诊号' }).element();
  const footer = page.getByText('共 128 条就诊').element();
  const body = document.querySelector<HTMLElement>('.ant-table-body');
  if (!body) throw new Error('缺少就诊表格滚动区');
  const headerTop = heading.getBoundingClientRect().top;
  const footerTop = footer.getBoundingClientRect().top;
  const oldHeight = body.clientHeight;
  expect(footerTop).toBeLessThan(window.innerHeight);
  body.scrollTop = body.scrollHeight;
  expect(body.scrollTop).toBeGreaterThan(100);
  expect(heading.getBoundingClientRect().top).toBe(headerTop);
  expect(footer.getBoundingClientRect().top).toBe(footerTop);
  await page.viewport(1366, 600);
  await expect.poll(() => body.clientHeight).toBeLessThan(oldHeight);
  expect(footer.getBoundingClientRect().bottom).toBeLessThan(
    window.innerHeight,
  );
});

function adviceMock() {
  const preview = backend(false);
  const fallback = api.getMockImplementation();
  if (!fallback) throw Error('没有测试数据');
  api.mockImplementation(async (url, config) => {
    if (url.endsWith('.get_options')) {
      const previous = await fallback(url, config);
      return {
        message: {
          ...previous.message,
          write_fields: [
            'company',
            'patient',
            'practitioner',
            'rehab_visit_type',
          ],
          companies: [{ label: '示例医院', value: 'C' }],
          departments: [{ label: '康复科', value: '康复科' }],
        },
      };
    }
    if (url.endsWith('.references'))
      return { message: [{ value: 'D1', label: '原接诊医生' }] };
    if (url.endsWith('.intake_advice'))
      return {
        message: {
          patient: 'P17',
          company: 'C',
          recent: {
            key: 'pe:V0',
            date: '2026-11-18',
            name: '原接诊医生',
            doctor: { label: '原接诊医生', value: 'D1' },
            department: '康复科',
          },
          episode: { title: '既有疗程', name: 'E1', key: 'pe:V0' },
          booking: { times: ['09:45'], pending: { total: 2 } },
        },
      };
    return fallback(url, config);
  });
  return preview;
}

it('offers a scoped booking handoff without saving another encounter', async () => {
  await page.viewport(390, 844);
  const preview = adviceMock();
  const booking = vi.fn();
  await render(
    <App>
      <PatientVisits onBooking={booking} />
    </App>,
  );
  await selectExistingPatient();
  await expect.element(page.getByText('今日治疗 09:45')).toBeVisible();
  await page.getByRole('button', { name: '办理治疗预约' }).click();
  expect(booking).toHaveBeenCalledWith({
    patient: 'P17',
    company: 'C',
    workbench: true,
  });
  expect(preview).not.toHaveBeenCalled();
});
it('applies the prior eligible physician and return-visit type only on demand', async () => {
  await page.viewport(1366, 850);
  const preview = adviceMock();
  await render(
    <App>
      <PatientVisits />
    </App>,
  );
  await selectExistingPatient();
  await expect.element(page.getByText(/既有疗程/)).toBeVisible();
  await page.getByRole('button', { name: '复诊并选用原医生' }).click();
  await page.getByRole('button', { name: '核对并预览' }).click();
  await expect
    .poll(() => preview.mock.calls[0]?.[0].values)
    .toMatchObject({
      patient: 'P17',
      company: 'C',
      practitioner: 'D1',
      rehab_visit_type: '复诊',
    });
});

it.each([true, false])(
  'checks permission again and keeps the selected patient ID across intake tabs (still authorized: %s)',
  async (authorized) => {
    await page.viewport(390, 844);
    const preview = backend(true);
    const original = api.getMockImplementation();
    if (!original) throw new Error('缺少就诊测试接口');
    let reads = 0;
    api.mockImplementation(async (url, config) => {
      const method = String(url).split('.').pop();
      if (method === 'get_options') {
        const response = await original(url, config);
        const archive = String(url).includes('.patient_registration_console.');
        return {
          message: {
            ...response.message,
            read_fields: [],
            genders: [],
            can_create: archive ? false : ++reads === 1 || authorized,
            can_read_visits: true,
            can_read_outpatient: true,
          },
        };
      }
      if (method === 'get_patients') {
        return {
          message: {
            success: true,
            total: 2,
            data: ['P17', 'P18'].map((name) => ({
              name,
              patient_name: existing.patient_name,
              status: name === 'P17' ? 'Active' : 'Disabled',
            })),
          },
        };
      }
      return original(url, config);
    });
    await render(
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <PatientIntake initialTab="profiles" visits profiles />
        </App>
      </ConfigProvider>,
    );
    const action = { name: '登记就诊' };
    const active = page.getByRole('row').filter({ hasText: 'P17' });
    const inactive = page.getByRole('row').filter({ hasText: 'P18' });
    await expect.element(active.getByRole('button', action)).toBeVisible();
    await expect
      .element(inactive.getByRole('button', action))
      .not.toBeInTheDocument();
    await active.getByRole('button', action).click();
    if (authorized) {
      await expect
        .element(page.getByRole('button', { name: '继续本次就诊' }))
        .toBeVisible();
      await expect.element(page.getByText('患者编号 P17')).toBeVisible();
      await expect
        .element(page.getByRole('button', { name: '另建一次门诊' }))
        .toBeVisible();
    } else {
      await expect
        .element(page.getByText('当前无法登记门诊，请核对就诊权限。'))
        .toBeVisible();
      expect(
        api.mock.calls.some(
          ([url, config]) =>
            String(url).endsWith('.get_visits') && config.params.patient,
        ),
      ).toBe(false);
      await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    }
    expect(preview).not.toHaveBeenCalled();
  },
);

it('keeps custom dates effective on a phone, clears them on return to today, and resets the search', async () => {
  await page.viewport(390, 844);
  backend(false);
  const params = () =>
    api.mock.calls
      .filter(([url]) => String(url).endsWith('.get_visits'))
      .at(-1)?.[1].params;
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <PatientVisits />
      </App>
    </ConfigProvider>,
  );
  const query = page.getByRole('searchbox', { name: '姓名、患者编号或就诊号' });
  await query.fill('P17');
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => params()?.keyword).toBe('P17');
  await page.getByRole('button', { name: '更多筛选' }).click();
  await expect.element(page.getByText(/指定日期范围后/)).toBeVisible();
  const start = document.querySelector<HTMLInputElement>(
    '.ant-modal .ant-picker-input input',
  );
  if (!start) throw new Error('缺少日期输入');
  await userEvent.click(start);
  const panel = () =>
    document.querySelector<HTMLElement>(
      '.ant-picker-dropdown .ant-picker-panel',
    );
  await expect.poll(() => panel()?.clientWidth).toBeGreaterThan(0);
  const popup = panel()?.closest('.ant-picker-dropdown');
  expect(popup?.getBoundingClientRect().right).toBeLessThanOrEqual(391);
  const pick = async (i: number) => {
    const day = panel()?.querySelectorAll<HTMLElement>(
      'td.ant-picker-cell-in-view',
    )[i];
    if (!day) throw new Error('缺少日期');
    await userEvent.click(day);
    return day.title;
  };
  const from = await pick(1);
  const to = await pick(5);
  await page.getByRole('button', { name: '应用筛选' }).click();
  await expect.poll(params).toMatchObject({
    view: 'all',
    date_from: from,
    date_to: to,
    keyword: 'P17',
  });
  await expect
    .element(page.getByRole('button', { name: `移除筛选 ${from} 至 ${to}` }))
    .toBeVisible();
  await page.getByText('今日就诊', { exact: true }).click();
  await expect.poll(() => params()?.view).toBe('today');
  expect(params().date_from).toBeFalsy();
  expect(params().date_to).toBeFalsy();
  await page.getByRole('button', { name: '重置筛选' }).click();
  await expect.poll(() => params()?.keyword).toBe('');
  await expect.element(query).toHaveValue('');
});

it('only offers direct workstation entry for an active encounter and passes its exact key', async () => {
  await page.viewport(1366, 768);
  backend(false);
  const original = api.getMockImplementation();
  if (!original) throw new Error('缺少就诊测试接口');
  const open = vi.fn();
  api.mockImplementation(async (url, config) => {
    if (String(url).endsWith('.get_visits'))
      return {
        message: {
          data: [
            { ...existing, reception_state: 'waiting' },
            {
              ...existing,
              name: 'V20',
              key: 'pe:V20',
              reception_state: 'active',
            },
          ],
          total: 2,
          success: true,
        },
      };
    return original(url, config);
  });
  await render(
    <App>
      <PatientVisits onOpenWorkstation={open} />
    </App>,
  );
  const enter = page.getByRole('button', { name: '进入诊疗' });
  await expect.element(enter).toBeVisible();
  await enter.click();
  expect(open).toHaveBeenCalledWith('pe:V20');
  expect(open).toHaveBeenCalledOnce();
});
