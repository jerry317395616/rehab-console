import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ReceptionPortal from './index';

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', window.location.pathname);
});
const key = 'y'.repeat(43);
function mock(kind: string) {
  const network = vi.fn(async (_: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)).data;
    const message =
      body.action === 'open'
        ? {
            kind,
            company: '示例医院',
            department: '康复科',
            day: '2026-12-19',
            updated: '2026-12-19 10:10:00',
            tickets: [
              { number: '0008', at: '2026-12-19 10:10:00' },
              { number: '0006', at: '2026-12-19 10:09:30' },
            ],
          }
        : kind === 'arrive'
          ? { ticket: '0008' }
          : { number: 'SABC12345' };
    return Response.json({ message });
  });
  vi.stubGlobal('fetch', network);
  window.history.replaceState(null, '', `#${key}`);
  return network;
}
it.each(['arrive', 'register'])(
  'uses a credential-free, patient-confirmed %s pass on a phone',
  async (kind) => {
    await page.viewport(390, 844);
    const network = mock(kind);
    await render(<ReceptionPortal />);
    await page.getByPlaceholder('请输入患者真实姓名').fill('示例甲');
    expect(window.location.hash).toBe('');
    expect(network.mock.calls[0][1].credentials).toBe('omit');
    if (kind === 'register') {
      await page.getByText('女', { exact: true }).click();
      const date = document.querySelector('input[type="date"]');
      if (!date) throw Error('出生日期未显示');
      await page.elementLocator(date).fill('1980-02-09');
    }
    const submit = page.getByRole('button', {
      name: kind === 'register' ? '提交预登记' : '确认到诊',
    });
    await submit.click();
    await expect
      .element(page.getByText('请先核对并确认', { exact: true }))
      .toBeVisible();
    expect(network).toHaveBeenCalledTimes(1);
    await page.getByRole('checkbox').click();
    await submit.click();
    await expect
      .element(page.getByText(kind === 'register' ? 'SABC12345' : '0008'))
      .toBeVisible();
    expect(JSON.parse(String(network.mock.calls[1][1].body)).data).toEqual({
      action: kind,
      token: key,
      confirm: true,
      ...(kind === 'register'
        ? {
            profile: { first_name: '示例甲', sex: 'Female', dob: '1980-02-09' },
          }
        : { name: '示例甲' }),
    });
    expect(document.body.textContent).not.toContain('示例甲');
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  },
);
it('shows tickets and clears the display after authorization expires', async () => {
  await page.viewport(1366, 768);
  const network = mock('screen');
  await render(<ReceptionPortal />);
  await expect.element(page.getByText('0008')).toBeVisible();
  await expect.element(page.getByText('0006')).toBeVisible();
  network.mockResolvedValue(new Response('', { status: 403 }));
  await expect
    .element(page.getByText(/服务码已失效/), { timeout: 8500 })
    .toBeVisible();
  expect(document.body.textContent).not.toContain('0008');
});
it('requires an opaque pass even on the public entry page', async () => {
  const network = mock('register');
  window.history.replaceState(null, '', '#patient=P123');
  await render(<ReceptionPortal />);
  await expect.element(page.getByText(/服务码已失效/)).toBeVisible();
  expect(network).not.toHaveBeenCalled();
});
