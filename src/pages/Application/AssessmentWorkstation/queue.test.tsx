import { App, ConfigProvider } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import AssessmentWorkstation from './index';
import type { QueueFilters, QueuePage, Task } from './service';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));

function task(i: number): Task {
  return {
    name: `ASSESSMENT-2026-${i}`,
    patient_name: `示例患者${i}`,
    patient: `PAT-2026-${i}`,
    assessment_template: '日常生活活动能力评估量表（修订版）',
    department: '康复医学科',
    assigned_to: 'therapist-with-a-long-name@example.invalid',
    stage: 'Initial',
    status: 'Assigned',
    self_status: i === 3 ? 'submitted' : undefined,
    due_date: '2026-12-12',
  };
}

const query = vi.fn<(filters: QueueFilters) => Promise<QueuePage>>();
beforeEach(() => {
  query.mockReset().mockResolvedValue({
    tasks: Array.from({ length: 20 }, (_, idx) => task(idx)),
    has_more: true,
    page: 1,
  });
  api.mockReset().mockImplementation(async (url, config) => {
    expect(url).toMatch(/assessment_workbench_api\.get_tasks$/);
    expect(config).toMatchObject({ method: 'GET', params: { patient: '' } });
    return { message: await query(config.params) };
  });
});

async function mount(width = 1366) {
  await page.viewport(width, 768);
  await render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App style={{ height: '100dvh' }}>
        <AssessmentWorkstation />
      </App>
    </ConfigProvider>,
  );
}

it.each([1366, 820, 390, 320])(
  'keeps filters and pagination visible while the assessment queue scrolls at %i px',
  async (width) => {
    await mount(width);
    const first = page.getByText('示例患者0', { exact: true });
    await expect.element(first).toBeVisible();
    await expect
      .element(page.getByText('自评待核对', { exact: true }).first())
      .toBeVisible();
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'mine',
        view: 'pending',
        page: 1,
        search: '',
      }),
    );
    const body = first.element().closest('.ant-table-body');
    if (!body) throw new Error('Expected a scrollable queue');
    const toolbar = page.getByLabelText('搜索评估任务').element();
    const pager = page
      .getByRole('navigation', { name: '评估任务分页' })
      .element();
    await vi.waitFor(() => {
      expect(body.clientHeight).toBeGreaterThan(400);
      expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
      expect(body.scrollWidth).toBeLessThanOrEqual(body.clientWidth + 1);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        width + 1,
      );
      expect(pager.getBoundingClientRect().bottom).toBeLessThanOrEqual(768);
      expect(body.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        pager.getBoundingClientRect().top + 1,
      );
    });
    const top = toolbar.getBoundingClientRect().top;
    const bottom = pager.getBoundingClientRect().top;
    body.scrollTop = body.scrollHeight;
    await expect
      .element(page.getByText('示例患者19', { exact: true }))
      .toBeVisible();
    expect(body.scrollTop).toBeGreaterThan(0);
    expect(toolbar.getBoundingClientRect().top).toBe(top);
    expect(pager.getBoundingClientRect().top).toBe(bottom);
    await expect
      .element(page.getByRole('button', { name: '下一页' }))
      .toBeEnabled();
  },
);

it('preserves the chosen scope when clearing stage, keyword and overdue status and ignores stale responses', async () => {
  await mount();
  await page.getByRole('combobox', { name: '任务范围' }).click();
  await page.getByText('授权范围', { exact: true }).last().click();
  await expect.poll(() => query.mock.calls.at(-1)?.[0].scope).toBe('visible');
  const search = page.getByLabelText('搜索评估任务');
  await search.fill('  活动  ');
  let finish!: (page: QueuePage) => void;
  query.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await userEvent.keyboard('{Enter}');
  await expect.poll(() => query.mock.calls.at(-1)?.[0].search).toBe('活动');
  const open = page.getByRole('button', { name: '打开评估' }).first();
  await expect.element(open).not.toBeInTheDocument();
  await page.getByRole('combobox', { name: '评估阶段' }).click();
  await page.getByText('中期评估', { exact: true }).last().click();
  await expect.poll(() => query.mock.calls.at(-1)?.[0].stage).toBe('Interim');
  query.mockResolvedValueOnce({ tasks: [], has_more: false });
  await page.getByRole('tab', { name: '已逾期' }).click();
  const clear = page.getByRole('button', { name: '清除筛选' });
  await expect.element(clear).toBeVisible();
  expect(query).toHaveBeenLastCalledWith(
    expect.objectContaining({
      search: '活动',
      scope: 'visible',
      stage: 'Interim',
      view: 'overdue',
      page: 1,
    }),
  );
  finish({ tasks: [task(42)], has_more: false });
  await clear.click();
  await expect.element(open).toBeVisible();
  await expect.element(search).toHaveValue('');
  await expect.element(page.getByText('示例患者42')).not.toBeInTheDocument();
  expect(query).toHaveBeenLastCalledWith(
    expect.objectContaining({
      search: '',
      scope: 'visible',
      stage: '',
      view: 'pending',
      page: 1,
    }),
  );
});

it('recovers from an invalid page and a permission error without showing stale tasks or querying a wider scope', async () => {
  await mount(390);
  const open = page.getByRole('button', { name: '打开评估' }).first();
  await expect.element(open).toBeVisible();
  query.mockResolvedValueOnce({ tasks: [task(1)], has_more: true, page: 2 });
  await page.getByRole('button', { name: '刷新评估任务' }).click();
  await expect
    .element(page.getByText('评估任务数据不完整，请重新查询。'))
    .toBeVisible();
  await expect.element(open).not.toBeInTheDocument();
  const retry = page.getByRole('button', { name: '重新查询' });
  query.mockRejectedValueOnce({ response: { status: 403 } });
  await retry.click();
  await expect.element(page.getByText(/没有执行此操作的权限/)).toBeVisible();
  await expect.element(open).not.toBeInTheDocument();
  await retry.click();
  await expect.element(open).toBeVisible();
  expect(
    query.mock.calls.every(
      ([params]) =>
        params.scope === 'mine' &&
        params.view === 'pending' &&
        params.page === 1,
    ),
  ).toBe(true);
});

it('steps back after refreshing a depleted last page without widening the active filter', async () => {
  await mount();
  await page.getByRole('tab', { name: '填写中' }).click();
  const next = page.getByRole('button', { name: '下一页' });
  await expect.element(next).toBeEnabled();
  query.mockResolvedValueOnce({ tasks: [task(20)], page: 2, has_more: false });
  await next.click();
  await expect.element(page.getByText('示例患者20')).toBeVisible();
  await expect.element(next).toBeDisabled();
  query.mockResolvedValueOnce({ tasks: [], page: 2, has_more: false });
  await page.getByRole('button', { name: '刷新评估任务' }).click();
  await expect
    .element(page.getByText('示例患者0', { exact: true }))
    .toBeVisible();
  expect(query).toHaveBeenLastCalledWith(
    expect.objectContaining({
      view: 'progress',
      page: 1,
      scope: 'mine',
    }),
  );
  await expect
    .element(page.getByRole('button', { name: '上一页' }))
    .toBeDisabled();
});

it('switches from a patient group to only that patient’s matching tasks', async () => {
  api.mockReset().mockImplementation(async (_, config) => ({
    message:
      config.params.layout === 'patient'
        ? {
            tasks: [
              {
                ...task(1),
                group_size: 2,
                group_total: 3,
                group_completed: 1,
                titles: ['量表甲', '量表乙'],
              },
            ],
            counts: { pending: 2, completed: 1 },
            has_more: false,
            date: '2026-12-12',
          }
        : { tasks: [task(1)], has_more: false },
  }));
  await mount();
  await expect.element(page.getByText('1 / 3')).toBeVisible();
  await page.getByRole('button', { name: '查看 2 项' }).click();
  await expect
    .poll(() => api.mock.calls.at(-1)?.[1].params)
    .toMatchObject({
      layout: 'task',
      patient: task(1).patient,
      scope: 'mine',
      page: 1,
    });
  await page.getByText('患者视图', { exact: true }).click();
  await expect.poll(() => api.mock.calls.at(-1)?.[1].params.patient).toBe('');
});
