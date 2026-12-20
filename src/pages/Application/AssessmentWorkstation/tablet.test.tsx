import { App, ConfigProvider } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import TaskDrawer from './TaskDrawer';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
async function mount(status: string) {
  await page.viewport(1024, 768);
  const act = vi.fn();
  api.mockReset().mockImplementation(async (url: string, { data }) => {
    if (url.endsWith('assessment_self.handle')) {
      act(data.data);
      status = data.data.action;
    }
    return {
      message: {
        task: {
          name: 'T1',
          patient: 'P1',
          assigned_to: 'staff',
          stage: 'Initial',
          status: 'Assigned',
          modified: 'v1',
          due_date: '2026-12-20',
          assessment_template: '隔离量表',
          responses: [1, 2].map((idx) => ({
            idx,
            parameter: '项目' + idx,
            answered: 0,
            score: null,
            minimum_score: 0,
            maximum_score: 3,
          })),
        },
        capabilities: { can_edit: true, can_submit: true },
        identity: { name: 'P1', patient_name: '合成人员' },
        timezone: 'Asia/Shanghai',
        self_report: {
          status,
          version: 'v1',
          answers:
            status === 'submitted'
              ? [{ title: '项目1', label: '原始选项甲' }]
              : undefined,
        },
      },
    };
  });
  await render(
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      theme={{ token: { motion: false } }}
    >
      <App>
        <TaskDrawer name="T1" patient="P1" close={vi.fn()} saved={vi.fn()} />
      </App>
    </ConfigProvider>,
  );
  return act;
}
it('navigates tablet questions and keeps zero, progress and review across rotation and mode changes', async () => {
  await mount('new');
  await button('平板模式').click();
  await expect.element(button('0 分')).toBeVisible();
  expect(
    button('0 分').element().getBoundingClientRect().height,
  ).toBeGreaterThanOrEqual(44);
  await button('0 分').click();
  await expect.element(button('发起患者自评')).toBeDisabled();
  await button('下一题').click();
  await page.viewport(768, 1024);
  await button('2 分').click();
  await button('核对结果').click();
  await expect.element(button('提交评估')).toBeVisible();
  await button('逐题填写').click();
  await button('跳转到第1题').click();
  await expect.element(button('0 分')).toHaveAttribute('aria-pressed', 'true');
  await button('标准模式').click();
  await expect
    .element(button('2 分').last())
    .toHaveAttribute('aria-pressed', 'true');
});
it('holds professional scoring until explicit review and adoption', async () => {
  const act = await mount('submitted');
  await expect.element(button('0 分').first()).toBeDisabled();
  await button('自评待核对').click();
  await expect.element(page.getByText('原始选项甲')).toBeVisible();
  await button('退回重填').click();
  await expect.element(button('确认退回重填')).toBeDisabled();
  await button('上一步').click();
  await button('核对采纳').click();
  expect(act).not.toHaveBeenCalled();
  await button('确认采纳为评分草稿').click();
  await expect.element(button('已采纳自评')).toBeVisible();
  expect(act.mock.calls[0][0]).toMatchObject({
    name: 'T1',
    action: 'adopt',
    version: 'v1',
    confirmed: true,
  });
});
