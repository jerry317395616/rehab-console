import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { SpecialSummary } from './SpecialNotice';

const grant = {
  key: 'review',
  label: '复核',
  can_edit: false,
  active: true,
  enabled: true,
  until: '2026-12-31',
  expires_soon: true,
};
it('never equates restricted or partial visibility with absence of grants', async () => {
  const view = await render(
    <SpecialSummary
      value={{ special: [], special_visibility: 'unavailable' }}
    />,
  );
  expect(document.body.textContent).toContain('当前账号无权查看专项授权');
  expect(document.body.textContent).not.toContain('暂无有效');
  await view.rerender(
    <SpecialSummary value={{ special: [], special_visibility: 'partial' }} />,
  );
  expect(document.body.textContent).toContain('仅显示当前账号');
  expect(document.body.textContent).not.toContain('暂无有效');
  await view.rerender(
    <SpecialSummary value={{ special: [], special_visibility: 'full' }} />,
  );
  expect(document.body.textContent).toContain('暂无有效');
  await view.rerender(
    <SpecialSummary value={{ special: [grant], special_visibility: 'full' }} />,
  );
  expect(document.body.textContent).toContain(
    '复核 · 14 天内到期 · 2026-12-31',
  );
  await view.rerender(
    <SpecialSummary
      value={{
        special: [{ ...grant, active: false, expired: true }],
        special_visibility: 'full',
      }}
    />,
  );
  expect(document.body.textContent).toContain('复核 · 已过期');
});
