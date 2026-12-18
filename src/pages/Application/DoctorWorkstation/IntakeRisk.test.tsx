import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import IntakeRisk from './IntakeRisk';
import type { Context } from './service';

vi.mock('@umijs/max', () => ({ request: vi.fn() }));

it('distinguishes an unrecorded allergy from clearance and opens the exact risk source', async () => {
  const open = vi.fn();
  const context = {
    allergy: { state: 'unknown' },
    records: [
      {
        name: 'O-17',
        doctype: 'Rehab Order',
        status: 'Authorized',
        order_items: [{ risk_notice: 'Precautions' }],
      },
      {
        name: 'O-18',
        doctype: 'Rehab Order',
        status: 'Cancelled',
        order_items: [{ risk_notice: 'Precautions' }],
      },
    ],
  } as Context;
  await render(<IntakeRisk context={context} onOpen={open} />);
  await page.getByRole('button', { name: /过敏史待核实.*医嘱风险 1/ }).click();
  await expect.element(page.getByText(/未见过敏史记录/)).toBeVisible();
  await page.getByRole('button', { name: '查看医嘱 O-17' }).click();
  expect(open).toHaveBeenCalledWith({ name: 'O-17', doctype: 'Rehab Order' });
});
