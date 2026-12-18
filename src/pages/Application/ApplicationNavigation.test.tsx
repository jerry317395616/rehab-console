import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import ApplicationNavigation from './ApplicationNavigation';

vi.mock('@umijs/max', () => ({
  Link: ({
    to,
    children,
    onClick,
  }: {
    to: string;
    children: ReactNode;
    onClick?: () => void;
  }) => (
    <a
      href={to}
      onClick={(event) => {
        event.preventDefault();
        onClick?.();
      }}
    >
      {children}
    </a>
  ),
}));
it('搜索保留原菜单位置并只显示已提供的授权入口', async () => {
  const navigate = vi.fn();
  await render(
    <ApplicationNavigation
      appName="rehab"
      userId="user"
      modules={[
        {
          name: 'Rehab',
          title: '康复管理',
          items: [],
          navigation: [
            {
              type: 'section',
              key: 'section',
              title: '排班与分派',
              icon: null,
              indent: true,
              collapsible: true,
              show_arrow: true,
              keep_closed: true,
              children: [
                {
                  key: 'slot-visit',
                  id: 'slots',
                  type: 'item',
                  title: '排班明细',
                  icon: null,
                },
              ],
            },
          ],
        },
      ]}
      collapsed={false}
      onNavigate={navigate}
    />,
  );
  const field = page.getByRole('textbox', { name: '搜索菜单' });
  await field.fill('收费');
  await expect.element(page.getByText('没有匹配的菜单')).toBeVisible();
  await field.fill('排班');
  const link = page.getByRole('list', { name: '匹配的菜单' }).getByRole('link');
  await expect
    .element(link)
    .toHaveAttribute('href', '/apps/rehab/Rehab/slots?node=slot-visit');
  await userEvent.keyboard('{ArrowDown}');
  await expect.element(link).toHaveFocus();
  await field.click();
  await userEvent.keyboard('{Enter}');
  expect(navigate).toHaveBeenCalledTimes(1);
  await expect.element(field).toHaveValue('');
});

it('旧明细链接进入后，侧栏及旧名称搜索只展示一个排班管理入口', async () => {
  await render(
    <ApplicationNavigation
      appName="rehab"
      userId="roster-user"
      itemId="s"
      moduleName="Rehab"
      nodeKey="sk"
      modules={[
        {
          name: 'Rehab',
          title: '康复管理',
          items: [
            {
              id: 'p',
              title: '排班计划管理',
              target: { type: 'DocType', name: 'Rehab Staff Roster Plan' },
            },
            {
              id: 's',
              title: '排班明细管理',
              target: { type: 'DocType', name: 'Rehab Staff Roster Slot' },
            },
          ],
          navigation: [
            {
              type: 'section',
              key: 'group',
              title: '排班与分派',
              icon: null,
              indent: true,
              collapsible: true,
              show_arrow: true,
              keep_closed: true,
              children: [
                {
                  type: 'item',
                  id: 'p',
                  title: '排班计划管理',
                  key: 'pk',
                  icon: null,
                },
                {
                  type: 'item',
                  id: 's',
                  title: '排班明细管理',
                  key: 'sk',
                  icon: null,
                },
              ],
            },
          ],
        },
      ]}
      collapsed={false}
      onNavigate={vi.fn()}
    />,
  );
  const link = page.getByRole('link', { name: '排班管理', exact: true });
  await expect.element(link).toBeVisible();
  expect(page.getByRole('link').elements()).toHaveLength(1);
  await expect
    .element(link)
    .toHaveAttribute('href', '/apps/rehab/Rehab/p?node=pk');
  for (const text of ['排班明细', '排班计划', '排班管理']) {
    await page.getByRole('textbox', { name: '搜索菜单' }).fill(text);
    const hit = page
      .getByRole('list', { name: '匹配的菜单' })
      .getByRole('link');
    await expect
      .element(hit)
      .toHaveAttribute('href', '/apps/rehab/Rehab/p?node=pk');
    await expect
      .element(hit.getByText('排班管理', { exact: true }))
      .toBeVisible();
  }
});
