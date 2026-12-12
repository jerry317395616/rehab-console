import { beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import WorkstationSummary from './index';

const read = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: read }));

function card(key: string, count: number | null, state = 'ok') {
  return { key, item_id: `menu-${key}`, count, state };
}
function response(...cards: ReturnType<typeof card>[]) {
  return {
    message: {
      jobs: ['开单医师', '康复治疗师'],
      as_of: '2026-12-11 17:55',
      timezone: 'Asia/Shanghai',
      cards,
      checks: [
        { name: '提交门诊接诊', ready: true, action: '不显示此提醒' },
        {
          name: '生成治疗计划',
          ready: false,
          action: '请核对治疗计划读取权限。',
        },
      ],
    },
  };
}

beforeEach(() => {
  read.mockReset();
});

it('routes permitted queues by both menu item and card key and shows only required setup actions', async () => {
  const onOpen = vi.fn();
  read.mockResolvedValue(
    response(
      card('myVisits', 4),
      card('Review', 2),
      card('assess', 0),
      card('unknown', 22),
      card('constructor', 15),
    ),
  );
  await render(<WorkstationSummary onOpen={onOpen} variant="home" />);
  await expect.element(page.getByText('开单医师')).toBeVisible();
  expect(read).toHaveBeenCalledWith(
    '/api/method/rehab.workstation_summary.get_summary',
    expect.objectContaining({ method: 'GET', skipErrorHandler: true }),
  );
  await expect.element(page.getByText('康复治疗师')).toBeVisible();
  await expect.element(page.getByText('2026-12-11 17:55')).toBeVisible();
  await expect.element(page.getByText('Asia/Shanghai')).toBeVisible();
  const visits = page.getByRole('button', { name: /今日本人门诊患者/ });
  expect(visits.element().textContent).toContain('4人');
  await expect.element(page.getByText('同一患者只计一次')).toBeVisible();
  await expect.element(page.getByText(/已就绪 · 提交门诊接诊/)).toBeVisible();
  await expect
    .element(page.getByText('请核对治疗计划读取权限。'))
    .toBeVisible();
  await expect.element(page.getByText('不显示此提醒')).not.toBeInTheDocument();
  expect(page.getByRole('button').all()).toHaveLength(4);
  await page.getByRole('button', { name: /待提交记录/ }).click();
  expect(onOpen).toHaveBeenCalledWith('menu-Review', 'Review');
  expect(
    page.getByRole('button', { name: /待评估/ }).element().textContent,
  ).toContain('0项');
});

it('does not interpret a malformed response as zero work', async () => {
  read.mockResolvedValue({ message: { ...response().message, cards: [null] } });
  await render(<WorkstationSummary onOpen={vi.fn()} variant="home" />);
  await expect.element(page.getByText('暂时无法获取岗位概览')).toBeVisible();
  await expect
    .element(page.getByRole('button', { name: '重试岗位概览' }))
    .toBeVisible();
});

it('preserves unavailable states, rejects invalid counts, and never exposes a restricted count', async () => {
  read.mockResolvedValue(
    response(
      card('Draft', 27, 'restricted'),
      card('PartlyPaid', null, 'unavailable'),
      card('pending', null),
      card('Unpaid', -1),
    ),
  );
  await render(<WorkstationSummary onOpen={vi.fn()} variant="drawer" />);
  const draft = page.getByRole('button', { name: /待审核/ });
  await expect.element(draft).toBeDisabled();
  expect(draft.element().textContent).toContain('无查看权限');
  expect(draft.element().textContent).not.toContain('27');
  for (const name of [/部分收款/, /待收费/, /待收款/]) {
    const entry = page.getByRole('button', { name });
    await expect.element(entry).toBeDisabled();
    expect(entry.element().textContent).toContain('暂时无法统计');
    expect(entry.element().textContent).not.toContain('0条');
  }
});

it('clears old data immediately on refresh and recovers from failed reads', async () => {
  read
    .mockResolvedValueOnce(response(card('booking', 52)))
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce(response(card('returned', 9)));
  await render(<WorkstationSummary onOpen={vi.fn()} variant="drawer" />);
  await expect.element(page.getByText(/不限日期/)).toBeVisible();
  await page.getByRole('button', { name: '刷新岗位概览' }).click();
  await expect.element(page.getByText('暂时无法获取岗位概览')).toBeVisible();
  await expect.element(page.getByText(/不限日期/)).not.toBeInTheDocument();
  await page.getByRole('button', { name: '重试岗位概览' }).click();
  const returned = page.getByRole('button', { name: /退回待处理/ });
  await expect.element(returned).toBeVisible();
  expect(returned.element().textContent).toContain('9条');
});

it('hides a forbidden summary on the desktop but explains the denial in the drawer', async () => {
  read.mockRejectedValue({ response: { status: 403 } });
  const view = await render(
    <WorkstationSummary onOpen={vi.fn()} variant="home" />,
  );
  await expect
    .element(page.getByRole('region', { name: '岗位概览' }))
    .not.toBeInTheDocument();
  await view.unmount();
  await render(<WorkstationSummary onOpen={vi.fn()} variant="drawer" />);
  await expect
    .element(page.getByText('当前账号无法查看岗位概览'))
    .toBeVisible();
});

it('aborts abandoned reads without applying a late 401 to a different session', async () => {
  const expired = vi.fn();
  let reject: (reason: unknown) => void = () => {};
  read
    .mockReturnValueOnce(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    )
    .mockResolvedValueOnce(response(card('visits', 3)));
  window.addEventListener('rehab:session-expired', expired);
  try {
    const old = await render(
      <WorkstationSummary onOpen={vi.fn()} variant="drawer" />,
    );
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    await old.unmount();
    expect(read.mock.calls[0][1].signal.aborted).toBe(true);
    await render(<WorkstationSummary onOpen={vi.fn()} variant="home" />);
    reject({ response: { status: 401 } });
    await expect
      .element(page.getByRole('button', { name: /今日门诊/ }))
      .toBeVisible();
    expect(expired).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener('rehab:session-expired', expired);
  }
});

it.each([320, 390, 650, 1180])(
  'fits its container at %i px even with large counts',
  async (width) => {
    await page.viewport(width, 760);
    read.mockResolvedValue(
      response(
        card('tasks', 123456),
        card('booking', 86),
        card('plans', 12),
        card('pending', 2),
      ),
    );
    await render(
      <div style={{ padding: 20 }}>
        <WorkstationSummary
          onOpen={vi.fn()}
          variant={width === 1180 ? 'home' : 'drawer'}
        />
      </div>,
    );
    const entry = page.getByRole('button', { name: /我的治疗任务/ });
    await expect.element(entry).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
    for (const button of page.getByRole('button').elements()) {
      expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(width);
    }
  },
);
