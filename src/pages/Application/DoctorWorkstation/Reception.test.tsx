import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import DoctorWorkstation from './index';
import type { Entry, ReceptionQuery } from './receptionApi';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({
  request: api,
  history: { block: () => () => {} },
}));
const day = '2026-12-16';
const row: Entry = {
  patient: 'P-01',
  patient_name: '示例甲',
  age: 0,
  sex: '女',
  name: 'TEST-001',
  key: 'pe:TEST-001',
  action: 'start',
  state: 'waiting',
  modified: 'stamp',
  department: '康复医学科',
  practitioner_name: '医师甲',
  registered: `${day} 08:30:00`,
  company: '隔离机构',
  date: day,
  time: '8:16:42',
  visit_type: '初诊',
  native_status: 'Open',
  reason: '登记资料',
};
const options = {
  doctor: [{ value: 'doc1' }],
  can_open: true,
  site_now: `${day} 10:30:00`,
  timezone: 'Asia/Shanghai',
  patient_sources: [
    { kind: 'outpatient', today: true },
    { kind: 'inpatient', today: true },
  ],
};
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const message = (value: unknown) => ({ message: value });
function list(rows: Entry[]) {
  const counts: Record<string, number> = {
    waiting: 0,
    active: 0,
    completed: 0,
    cancelled: 0,
  };
  for (const entry of rows)
    counts[entry.state] = (counts[entry.state] || 0) + 1;
  return message({
    rows,
    total: rows.length,
    counts,
    all: rows.length,
    today: day,
    updated: options.site_now,
  });
}
async function open(width = 1366) {
  await page.viewport(width, width === 390 ? 844 : 768);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <div style={{ height: 'calc(100dvh - 16px)' }}>
          <DoctorWorkstation />
        </div>
      </App>
    </ConfigProvider>,
  );
}
function context(entry: Entry) {
  const visit = {
    ...entry,
    status: 'Open',
    can_complete: true,
    docstatus: 0,
    kind: 'outpatient',
  };
  return message({
    context: visit,
    visit: { row: visit, values: {}, related: {} },
    can_open: true,
    records: [],
  });
}
it('starts only the selected visit, keeps the clinical view and returns after confirmed completion with the same filters', async () => {
  const queries: ReceptionQuery[] = [];
  let completed = false;
  api.mockReset().mockImplementation(async (url, config) => {
    const data = config.data?.data;
    if (url.endsWith('.get_options')) return message(options);
    if (url.endsWith('.queue')) {
      queries.push(data);
      return list(completed ? [] : [row]);
    }
    if (url.endsWith('.start')) {
      expect(data).toEqual({
        key: row.key,
        patient: row.patient,
        modified: row.modified,
      });
      return context(row);
    }
    if (url.endsWith('.workspace'))
      return message({
        key: row.key,
        patient: row.patient,
        editable: true,
        now: options.site_now,
        episodes: [],
        goals: [],
        plans: [],
        reports: [],
        orders: [],
        teams: [],
        closure: { summaries: [], assessments: [] },
      });
    if (url.endsWith('.preview_complete'))
      return message({ token: 'complete', notice: '核对接诊' });
    if (url.endsWith('.confirm_complete')) {
      completed = true;
      return message({ key: row.key });
    }
    throw Error(url);
  });
  await open();
  await expect.element(button('今日门诊 1')).toBeVisible();
  expect(queries[0]).toMatchObject({
    kind: 'outpatient',
    scope: 'mine',
    view: 'day',
  });
  await button('待接诊 1').click();
  await expect.element(page.getByText('女 · 0 岁')).toBeVisible();
  await expect.element(page.getByText(/2026-12-16.*08:16$/)).toBeVisible();
  expect(queries.at(-1)?.state).toBe('waiting');
  await button('开始接诊').click();
  await expect.element(button('切换患者')).toBeVisible();
  await expect
    .element(page.getByRole('region', { name: '接诊统计' }))
    .not.toBeInTheDocument();
  await page
    .getByRole('navigation', { name: '诊疗进程' })
    .getByText('接诊随访')
    .click();
  await page.getByLabelText('完成说明').fill('隔离验收');
  await button('预览完成接诊').click();
  await expect.element(page.getByText('核对接诊')).toBeVisible();
  await button('确认完成接诊').click();
  await expect.element(button('待接诊 0')).toBeVisible();
  expect(queries.at(-1)?.state).toBe('waiting');
  expect(completed).toBe(true);
  expect(api.mock.calls.filter(([url]) => url.endsWith('.start'))).toHaveLength(
    1,
  );
});
it('retains the search across refresh and uses native inpatient states without starting an outpatient encounter', async () => {
  const queries: ReceptionQuery[] = [];
  api.mockReset().mockImplementation(async (url, config) => {
    if (url.endsWith('.get_options')) return message(options);
    if (url.endsWith('.queue')) {
      const q = config.data.data;
      queries.push(q);
      if (q.kind === 'inpatient')
        return list([
          {
            ...row,
            key: 'ip:IP01',
            name: 'IP01',
            action: 'enter',
            state: 'Admitted',
          },
        ]);
      return list(
        q.view === 'current'
          ? [{ ...row, state: 'active', action: 'continue' }]
          : [],
      );
    }
    throw Error(url);
  });
  await open(390);
  await button('查看跨日未完成').click();
  await expect.element(button('继续接诊')).toBeVisible();
  await expect.element(page.getByText(/2026-12-16.*08:16$/)).toBeVisible();
  await page.getByLabelText('搜索患者或就诊').fill('TEST-001');
  await page.getByRole('button', { name: /查\s*询/ }).click();
  await vi.waitFor(() => expect(queries.at(-1)?.keyword).toBe('TEST-001'));
  const before = queries.length;
  await button('刷新队列').click();
  await vi.waitFor(() => expect(queries.length).toBeGreaterThan(before));
  expect(queries.at(-1)).toMatchObject({
    view: 'current',
    keyword: 'TEST-001',
  });
  await page.getByRole('tab', { name: '住院患者' }).click();
  await expect.element(button('进入诊疗')).toBeVisible();
  expect(queries.at(-1)).toMatchObject({
    kind: 'inpatient',
    view: 'current',
    keyword: '',
  });
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  expect(api.mock.calls.some(([url]) => url.endsWith('.start'))).toBe(false);
});
it('ignores superseded results and rejects a mismatched patient response', async () => {
  let previous: (result: unknown) => void = () => {};
  const first = new Promise((resolve) => {
    previous = resolve;
  });
  api.mockReset().mockImplementation(async (url, config) => {
    if (url.endsWith('.get_options')) return message(options);
    if (url.endsWith('.queue'))
      return config.data.data.scope === 'mine'
        ? first
        : list([{ ...row, state: 'completed', action: 'view' }]);
    if (url.endsWith('.get_context'))
      return context({ ...row, patient: 'other', patient_name: '错误患者' });
    throw Error(url);
  });
  await open();
  await page.getByText('授权范围').click();
  await expect.element(button('已完成 1')).toBeVisible();
  previous(list([row]));
  await page.getByRole('button', { name: /查\s*看$/ }).click();
  await expect.element(page.getByText(/返回的患者或就诊不匹配/)).toBeVisible();
  await expect.element(button('已完成 1')).toBeVisible();
  expect(page.getByText('错误患者').elements()).toHaveLength(0);
  expect(api.mock.calls.some(([url]) => url.endsWith('.start'))).toBe(false);
});
