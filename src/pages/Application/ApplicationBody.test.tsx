import { createRef } from 'react';
import { createPortal } from 'react-dom';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ApplicationBody from './ApplicationBody';

it('keeps time confirmation local in a portal while preserving search and save shortcuts', async () => {
  const save = vi.fn();
  const search = vi.fn();
  const container = createRef<HTMLDivElement>();
  await render(
    <ApplicationBody appName="rehab" ref={container}>
      <search>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            search();
          }}
        >
          <input aria-label="查询日期" type="date" />
          <button type="submit">查询</button>
        </form>
      </search>
      {createPortal(
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <input aria-label="到诊时间" type="time" />
          <button type="submit">确认保存</button>
        </form>,
        document.body,
      )}
    </ApplicationBody>,
  );
  const time = page.getByLabelText('到诊时间');
  expect(container.current).not.toBeNull();
  expect(container.current?.contains(time.element())).toBe(false);
  await time.fill('10:20');
  await userEvent.keyboard('{Enter}');
  expect(save).not.toHaveBeenCalled();
  const button = page.getByRole('button', { name: '确认保存' });
  (button.element() as HTMLButtonElement).focus();
  await userEvent.keyboard('{Enter}');
  expect(save).toHaveBeenCalledOnce();
  await page.getByLabelText('查询日期').fill('2026-12-29');
  await userEvent.keyboard('{Enter}');
  expect(search).toHaveBeenCalledOnce();
});
