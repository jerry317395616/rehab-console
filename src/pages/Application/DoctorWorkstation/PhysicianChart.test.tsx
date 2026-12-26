import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import PhysicianChart from './PhysicianChart';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
vi.mock('./WriterFrame', async () => {
  const { useEffect } = await import('react');
  const { ReadOnly } =
    await vi.importActual<typeof import('./WriterFrame')>('./WriterFrame');
  return {
    ReadOnly,
    default: ({
      initial,
      onChange,
      onReady,
    }: {
      initial: string;
      onChange: (s: string) => void;
      onReady: (r: boolean) => void;
    }) => {
      useEffect(() => {
        onReady(true);
      }, [onReady]);
      return (
        <textarea
          aria-label="模拟病历正文"
          defaultValue={initial}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    },
  };
});
const identity = {
  patient: 'PATIENT',
  patient_name: '隔离示例',
  company: '测试机构',
  department: '康复科',
  name: 'VISIT',
  kind: 'outpatient',
  time: '8:16:42',
};
const bound = { patient: 'PATIENT', key: 'pe:VISIT' };
const summary = {
  note_key: 'N1',
  encounter_key: bound.key,
  patient: bound.patient,
  status: 'Draft',
  revision: 2,
  creation: '2026-12-15 08:00:00',
  author: '医师甲',
  title: '本人上次记录',
};
const versions = [summary, { ...summary, revision: 1 }];
const detail = {
  ...summary,
  identity,
  editable: true,
  client_id: '1'.repeat(32),
  html: '第二版',
  refs: [],
  versions,
};
const source = {
  kind: 'assessment',
  title: '运动功能',
  name: 'T1',
  body: '示例评分',
  stamp: 'source1',
};
const mount = async (
  write: (data: Record<string, unknown>) => Promise<unknown>,
  withHistory = false,
  saved: Record<string, unknown> = detail,
) => {
  await page.viewport(1366, 850);
  api.mockReset().mockImplementation(async (url: string, { params, data }) => {
    const method = url.split('.').at(-1);
    if (method === 'workspace')
      return {
        message: {
          ...bound,
          identity,
          history: withHistory ? [summary] : [],
          templates: [],
          episodes: [],
          writable: true,
        },
      };
    if (method === 'check_outpatient')
      return {
        message: {
          phase: '初诊',
          review: ['诊断', '处理意见'],
          unresolved: data.data.html.includes('{{'),
        },
      };
    if (method === 'references') return { message: { rows: [source] } };
    if (method === 'detail')
      return {
        message:
          params.revision === 1
            ? { ...detail, revision: 1, html: '第一版' }
            : saved,
      };
    if (method === 'save') return { message: await write(data.data) };
    throw new Error('unexpected');
  });
  await render(
    <App>
      <PhysicianChart
        patient={bound.patient}
        encounter={bound.key}
        onActivityChange={() => {}}
      />
    </App>,
  );
};
const editor = () => page.getByLabelText('模拟病历正文');
const save = () => page.getByRole('button', { name: /保存草稿/ });
const paper = (title: string) =>
  document
    .querySelector<HTMLIFrameElement>(`iframe[title="${title}"]`)
    ?.contentDocument?.querySelector('#pages');

it('prints an untemplated draft with visit identity, normalized time and authorized references without editing the source', async () => {
  const write = vi.fn().mockResolvedValue({ ...summary, revision: 1 });
  await mount(write);
  await editor().fill('手写正文');
  await page.getByRole('tab', { name: '引用资料' }).click();
  await page.getByRole('button', { name: /运动功能.*引用/ }).click();
  await save().click();
  await expect.element(page.getByText(/已保存 · V1/)).toBeVisible();
  await expect.element(page.getByText(/测试机构 · 08:16/)).toBeVisible();
  await page.getByRole('button', { name: /分页预览/ }).click();
  const proof = () => paper('病历草稿分页预览');
  await expect.poll(() => proof()?.textContent).toContain('示例评分');
  expect(proof()?.querySelectorAll('.sheet')).toHaveLength(1);
  expect(proof()?.querySelector('h1')?.textContent).toBe('门诊康复病历');
  for (const text of [
    '患者编号 PATIENT',
    '就诊编号 VISIT',
    '隔离示例',
    '08:16',
    '手写正文',
    '评估结果 · 运动功能 · T1',
    '草稿',
  ]) {
    expect(proof()?.textContent).toContain(text);
  }
  await expect.element(editor()).toHaveValue('手写正文');
  expect(write).toHaveBeenCalledTimes(1);
  expect(write.mock.calls[0][0].html).toBe('手写正文');
});

it('uses the selected version and omits unavailable or changed source content from printable history', async () => {
  await mount(vi.fn(), true, {
    ...detail,
    identity: { ...identity, name: 'ORIGINAL', time: '7:10:42' },
    refs: [
      { ...source, body: '已失效原文', unavailable: true },
      { ...source, body: '旧结果', changed: true },
    ],
  });
  await page.getByRole('button', { name: /本人上次记录/ }).click();
  const proof = () => paper('病历正文预览')?.textContent;
  await expect.poll(proof).toContain('原资料已失效或无权查看');
  expect(proof()).toContain('原资料已变化');
  expect(proof()).toContain('就诊编号 ORIGINAL');
  expect(proof()).toContain('07:10');
  expect(proof()).not.toMatch(/VISIT|旧结果|运动功能|已失效原文|source1/);
});

it('keeps a template’s own heading, patient fields and citations without adding a second set', async () => {
  await mount(vi.fn(), true, {
    ...detail,
    template: { name: 'T', title: '复诊', revision: 2 },
    html: '<h1>复诊病历</h1><p>患者编号 PATIENT 就诊编号 VISIT</p><p>示例评分</p>',
    refs: [source],
  });
  await page.getByRole('button', { name: /本人上次记录/ }).click();
  const proof = () => paper('病历正文预览');
  await expect.poll(() => proof()?.textContent).toContain('复诊病历');
  expect(proof()?.querySelectorAll('h1')).toHaveLength(1);
  expect(proof()?.textContent?.match(/患者编号/g)).toHaveLength(1);
  expect(proof()?.textContent?.match(/示例评分/g)).toHaveLength(1);
  expect(proof()?.querySelector('.record-heading')).toBeNull();
});

it('retains unsaved edits on failure and sends only authorized reference pointers on retry', async () => {
  const write = vi
    .fn()
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValue({ ...summary, revision: 1 });
  await mount(write);
  await editor().fill('保留此病历正文');
  await page.getByRole('tab', { name: '引用资料' }).click();
  await page.getByRole('button', { name: /运动功能.*引用/ }).click();
  await save().click();
  await expect.element(page.getByText(/本次编辑仍在当前窗口/)).toBeVisible();
  await expect.element(editor()).toHaveValue('保留此病历正文');
  await save().click();
  await expect.element(page.getByText(/已保存 · V1/)).toBeVisible();
  expect(write.mock.calls[1][0]).toEqual(write.mock.calls[0][0]);
  expect(write.mock.calls[1][0].refs).toEqual([
    { kind: 'assessment', name: 'T1', stamp: 'source1' },
  ]);
});
it('serializes autosaves and sends changes made while the first request is in flight against its revision', async () => {
  let resolve: (v: unknown) => void = () => {};
  const pending = new Promise((r) => {
    resolve = r;
  });
  const write = vi
    .fn()
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(summary);
  await mount(write);
  await editor().fill('第一次');
  await expect.poll(() => write.mock.calls.length, { timeout: 6000 }).toBe(1);
  await editor().fill('后续输入');
  resolve({ ...summary, revision: 1 });
  await expect.poll(() => write.mock.calls.length, { timeout: 6000 }).toBe(2);
  expect(write.mock.calls[1][0]).toMatchObject({
    expected: 1,
    html: '后续输入',
    complete: false,
  });
  await expect.element(page.getByText(/已保存 · V2/)).toBeVisible();
});
it('restores an older snapshot by appending to the latest revision', async () => {
  const write = vi.fn().mockResolvedValue({ ...summary, revision: 3 });
  await mount(write, true);
  await page.getByRole('button', { name: /本人上次记录/ }).click();
  await page.getByLabelText('选择病历版本').click();
  await page.getByTitle(/V1 ·/).click();
  await page.getByRole('button', { name: '恢复此版本' }).click();
  await page.getByRole('button', { name: '恢复为新版本' }).click();
  await expect.element(editor()).toHaveValue('第一版');
  await save().click();
  await expect.poll(() => write.mock.calls.length).toBe(1);
  expect(write.mock.calls[0][0]).toMatchObject({
    client_id: detail.client_id,
    expected: 2,
    html: '第一版',
  });
});

it('checks outpatient sections before signing and keeps the editor open for corrections', async () => {
  const write = vi.fn().mockResolvedValue({ ...summary, revision: 1 });
  await mount(write);
  await editor().fill('主诉：示例');
  await page.getByRole('button', { name: /完成病历/ }).click();
  await expect.element(page.getByText('初诊病历核对')).toBeVisible();
  await expect.element(page.getByText(/诊断、处理意见$/)).toBeVisible();
  await page.getByRole('button', { name: '继续编辑' }).click();
  await editor().fill('{{patient}}');
  await page.getByRole('button', { name: /完成病历/ }).click();
  await expect.element(page.getByText(/请填写正文并处理未替换/)).toBeVisible();
  expect(write.mock.calls.every(([v]) => !v.complete)).toBe(true);
});
