import { App } from 'antd';
import { expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import SchemeEditor from './SchemeEditor';

vi.mock('@umijs/max', () => ({ request: vi.fn() }));
vi.mock('./service', () => ({
  searchSchemeOptions: async () => [],
  getScheme: vi.fn(),
  post: vi.fn(),
}));
it('收费关联方案在手机上可新增明细并核对整行的计价条件', async () => {
  await page.viewport(390, 844);
  await render(
    <App>
      <SchemeEditor
        editor={{ kind: 'create' }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </App>,
  );
  await page.getByRole('button', { name: '添加收费项目' }).click();
  const remove = page.getByRole('button', { name: /移\s*除/ });
  await expect.element(remove).toBeVisible();
  const table = remove.element().closest('.ant-table-content');
  if (!table) throw new Error('缺少关联明细');
  await expect
    .poll(() => table.scrollWidth - table.clientWidth)
    .toBeLessThanOrEqual(2);
  for (const label of [
    '收费项目',
    '计价单位',
    '默认数量',
    '数量依据',
    '计费属性',
    '状态',
  ]) {
    const field = table.querySelector(`td[data-field="${label}"]`);
    if (!field) throw new Error(`缺少字段 ${label}`);
    expect(getComputedStyle(field, '::before').content).toContain(label);
  }
});
