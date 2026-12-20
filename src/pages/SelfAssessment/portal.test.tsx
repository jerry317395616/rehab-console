import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import SelfAssessment from './index';

const button = (name: string) =>
  page.getByRole('button', { name, exact: true });
const row = {
  patient_name: '合成人员',
  company: '隔离机构',
  due: '2026-12-20',
  title: '隔离量表',
  status: 'return',
  invitation: 'invite',
};
const form = {
  ...row,
  reason: '请核对选项',
  saved: '2026-12-20 09:00',
  version: 'v1',
  notice: '仅供隔离测试',
  choices: [null, null],
  items: [
    { index: 0, title: '第一题', labels: ['甲', '乙'], required: true },
    { index: 1, title: '第二题', labels: ['丙', '丁'], required: true },
  ],
};
const ok = (message: unknown) => Response.json({ message });
afterEach(() => vi.unstubAllGlobals());
it('keeps answers in the portal, retries an uncertain write with the same id and confirms once', async () => {
  await page.viewport(390, 844);
  const writes: Record<string, unknown>[] = [];
  const api = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('patient_home'))
      return ok({ csrf_token: 'csrf', rows: [row] });
    if (url.endsWith('patient_form?invitation=invite')) return ok(form);
    if (
      !url.endsWith('patient_save') ||
      new Headers(init.headers).get('X-Frappe-CSRF-Token') !== 'csrf'
    )
      return new Response(null, { status: 403 });
    const { data } = JSON.parse(String(init.body));
    writes.push(data);
    if (writes.length === 1) throw new Error('connection dropped');
    if (data.submit)
      return ok({ ...row, status: 'submitted', saved: form.saved });
    return ok({
      ...form,
      version: 'v' + writes.length,
      choices: data.choices,
      status: 'draft',
      ready: data.choices.every((x: unknown) => x !== null),
    });
  });
  vi.stubGlobal('fetch', api);
  await render(<SelfAssessment />);
  await button('查看并填写').click();
  await expect.element(page.getByText('请核对选项')).toBeVisible();
  await expect.element(button('进入填写')).toBeDisabled();
  await page.getByRole('checkbox').click();
  await button('进入填写').click();
  await expect.element(button('下一题')).toBeDisabled();
  await button('甲').click();
  await expect.element(button('甲')).toHaveAttribute('aria-pressed', 'true');
  await button('重试保存').click();
  await button('下一题').click();
  expect(writes[0]).toEqual(writes[1]);
  await button('丁').click();
  await button('核对答案').click();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  await button('提交自评').click();
  await button('确认提交').click();
  await expect
    .element(page.getByText('已提交，等待医护人员核对'))
    .toBeVisible();
  expect(writes).toHaveLength(4);
  expect(writes[3]).toMatchObject({
    version: 'v3',
    confirmed: true,
    submit: true,
    choices: [0, 1],
    notice: form.notice,
  });
  expect(writes[3]).not.toHaveProperty('score');
});
it('removes personal data when a previously visible invitation is revoked', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(ok({ csrf_token: 'csrf', rows: [row] }))
      .mockResolvedValueOnce(new Response('private', { status: 403 })),
  );
  await render(<SelfAssessment />);
  await button('查看并填写').click();
  await expect.element(page.getByText(/登录或本人授权已失效/)).toBeVisible();
  expect(document.body.textContent).not.toContain(row.patient_name);
  expect(document.body.textContent).not.toContain('private');
});
