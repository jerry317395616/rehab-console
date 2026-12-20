import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ProgressButton } from './index';
import { checked, type Dataset } from './model';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const scope = { patient: 'P-DEMO', key: 'ip:V-DEMO' };
const points = [0, 2, 4].map((score, i) => ({
  name: 'R' + i,
  stage: ['Initial', 'Interim', 'Final'][i],
  at: '2026-11-0' + (i + 1) + ' 12:34:56',
  dimensions: [score, score, score],
  worker: '隔离人员',
  items: [
    { value: score, state: 'Answered' },
    { value: null, state: 'Skipped' },
  ],
  score,
  conclusion: '阶段结论 ' + i,
  advice: '示例建议',
}));
const group = {
  visit: scope.key,
  id: 'A',
  fingerprint: 'digest',
  stamp: 'stamp',
  title: '隔离量表',
  direction: 'HigherBetter' as const,
  points,
  items: ['问题甲', '问题乙'],
  axes: ['甲', '乙', '丙'].map((label) => ({ low: 0, high: 4, label })),
  baseline: 0,
  delta: 4,
  change: '改善',
  goals: [
    {
      name: 'g',
      episode: 'course',
      title: '目标一',
      observation: '合成基线',
      target: '预期表现',
      observed: '目标评价',
      due: '2026-12-01',
      baseline: 'R0',
      outcome: 'Partially Achieved',
    },
  ],
  summary: '隔离摘要，初评 0 分。',
  printable: false,
};
const d: Dataset = {
  ...scope,
  patient_name: '合成患者',
  company: '隔离机构',
  groups: [group],
};
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
async function mount(summary?: (s: string) => void) {
  await page.viewport(1366, 768);
  await render(
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      theme={{ token: { motion: false } }}
    >
      <App>
        <ProgressButton
          bound={summary ? { ...scope, episode: 'course' } : scope}
          summary={summary}
        />
      </App>
    </ConfigProvider>,
  );
  await button('疗效分析').click();
}
it('honours encounter and linked course on readback', () => {
  expect(() => checked(d, { ...scope, patient: 'wrong' })).toThrow();
  expect(() => checked(d, { ...scope, key: 'pe:wrong' })).toThrow();
  expect(() =>
    checked({ ...d, episode: 'course' }, { ...scope, episode: 'course' }),
  ).toThrow();
  expect(() =>
    checked({ ...d, groups: [{ ...group, visit: 'ip:other' }] }, scope),
  ).toThrow();
});
it('changes the comparison point, preserves zero and distinguishes skipped answers', async () => {
  api.mockReset().mockResolvedValue({ message: d });
  await mount();
  await expect
    .element(page.getByRole('img', { name: /理论范围/ }))
    .toBeVisible();
  await button('中评 2026-11-02 12:34:56 2分').click();
  await page.getByRole('tab', { name: '逐题对比' }).click();
  await expect.element(page.getByText('+2', { exact: true })).toBeVisible();
  await expect
    .element(page.getByRole('cell', { name: '0', exact: true }))
    .toBeVisible();
  expect(page.getByText('已跳过', { exact: true }).elements()).toHaveLength(2);
  await page.getByRole('tab', { name: '评估结论' }).click();
  await expect.element(page.getByText(/阶段结论 1/)).toBeVisible();
  await page.getByRole('tab', { name: '目标达成' }).click();
  await expect
    .element(page.getByText('部分达成', { exact: true }))
    .toBeVisible();
});
it('lets the reader preview but not print without authorization', async () => {
  api.mockReset().mockResolvedValue({ message: d });
  await mount();
  await button('预览报告').click();
  await expect
    .element(page.getByText('康复疗效分析报告', { exact: true }))
    .toBeVisible();
  await expect.element(button('打印 / 另存为 PDF')).toBeDisabled();
  expect(api).toHaveBeenCalledTimes(1);
});
it('requires explicit summary insertion and re-reads the same version', async () => {
  const clinical = {
    ...d,
    episode: 'course',
    groups: [{ ...group, episode: 'course' }],
  };
  api.mockReset().mockResolvedValue({ message: clinical });
  const insert = vi.fn();
  await mount(insert);
  await button('引用至小结').click();
  expect(insert).not.toHaveBeenCalled();
  await button('确认追加').click();
  await expect.poll(() => insert.mock.calls.length).toBe(1);
  expect(insert.mock.calls[0][0]).toContain('R0、R1、R2');
  expect(api).toHaveBeenCalledTimes(2);
});
it('prevents appending an outdated analysis', async () => {
  const clinical = {
    ...d,
    episode: 'course',
    groups: [{ ...group, episode: 'course' }],
  };
  api
    .mockReset()
    .mockResolvedValueOnce({ message: clinical })
    .mockResolvedValue({ message: { ...clinical, groups: [] } });
  const insert = vi.fn();
  await mount(insert);
  await button('引用至小结').click();
  await button('确认追加').click();
  await expect.poll(() => api.mock.calls.length).toBe(2);
  await expect.element(page.getByRole('alert')).toBeVisible();
  expect(insert).not.toHaveBeenCalled();
});
it('disables comparisons when results from another patient are returned', async () => {
  api.mockReset().mockResolvedValue({ message: { ...d, patient: 'other' } });
  await mount();
  await expect.element(page.getByRole('alert')).toBeVisible();
  await expect.element(button('预览报告')).not.toBeInTheDocument();
});
it('uses audited preparation before opening the print dialog', async () => {
  const printable = { ...d, groups: [{ ...group, printable: true }] };
  api
    .mockReset()
    .mockResolvedValueOnce({ message: printable })
    .mockResolvedValue({ message: { ...printable, groups: [] } });
  await mount();
  await button('预览报告').click();
  await button('打印 / 另存为 PDF').click();
  await expect.poll(() => api.mock.calls.length).toBe(2);
  expect(api.mock.calls[1][0]).toContain('assessment_progress.prepare');
  expect(api.mock.calls[1][1].data.data).toMatchObject({
    ...scope,
    id: 'A',
    stamp: 'stamp',
  });
  await expect.element(page.getByRole('alert')).toBeVisible();
  expect(document.querySelector('iframe[title="疗效分析报告打印"]')).toBeNull();
});
