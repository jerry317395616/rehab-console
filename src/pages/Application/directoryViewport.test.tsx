import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import styles from './ApplicationNavigation.module.css';
import useDirectoryViewport from './useDirectoryViewport';

function Directory({ size = 35 }: { size?: number }) {
  const ref = useDirectoryViewport(true, 'test');
  return (
    <div ref={ref} className={styles.content}>
      <div role="dialog" aria-label="查看档案" className="ant-table-wrapper">
        <div className="ant-table-content" data-testid="dialog">
          明细
        </div>
      </div>
      <div className="ant-table-wrapper">
        <div className="ant-table-content" data-testid="list">
          <table>
            <thead className="ant-table-thead">
              <tr>
                <th>名称</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: size }, (_, i) => i + 1).map((n) => (
                <tr key={n}>
                  <td style={{ height: 48 }}>项目 {n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ant-table-pagination">分页</div>
      </div>
    </div>
  );
}
it('长目录独立滚动并保留列头和分页，短表、弹窗和窄屏不增加滚动焦点', async () => {
  const { innerWidth: width, innerHeight: height } = window;
  try {
    await page.viewport(1280, 760);
    const view = await render(<Directory />);
    const list = page.getByTestId('list');
    await expect.element(list).toHaveAttribute('tabindex', '0');
    const el = list.element();
    expect(el.scrollHeight).toBeGreaterThan(el.clientHeight);
    const head = el.querySelector('thead');
    if (!head) throw new Error('缺少表格列头');
    expect(getComputedStyle(head).position).toBe('sticky');
    expect(
      page.getByText('分页').element().getBoundingClientRect().bottom,
    ).toBeLessThan(innerHeight);
    await expect
      .element(page.getByTestId('dialog'))
      .not.toHaveAttribute('data-directory-scroll');
    await view.rerender(<Directory size={1} />);
    await expect.element(list).not.toHaveAttribute('tabindex');
    await page.viewport(390, 844);
    await expect.element(list).not.toHaveAttribute('data-directory-scroll');
  } finally {
    await page.viewport(width, height);
  }
});
