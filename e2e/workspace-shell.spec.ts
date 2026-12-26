import { expect, type Page, test } from '@playwright/test';

const items = [
  { id: 'orders', title: '医嘱项目管理' },
  {
    id: 'resources',
    title: '治疗资源管理',
    target: { type: 'DocType', name: 'Rehab Resource' },
  },
];
const application = {
  app: { name: 'rehab', title: '示例工作区' },
  supported: true,
  modules: [
    {
      name: 'Rehab',
      title: '康复管理',
      items,
      navigation: [
        {
          type: 'section',
          key: 'data',
          title: '基础数据',
          icon: 'database',
          indent: true,
          collapsible: true,
          show_arrow: true,
          keep_closed: false,
          children: items.map(({ id, title }) => ({
            type: 'item',
            key: id,
            id,
            title,
            icon: null,
          })),
        },
      ],
    },
  ],
};

async function mockWorkspace(page: Page, initial = '') {
  const state = { account: initial, submissions: 0, failLookup: false };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const method = new URL(req.url()).pathname.split('/').pop();
    const reply = (message: unknown) => route.fulfill({ json: { message } });
    if (method === 'login' && req.method() === 'POST') {
      state.submissions++;
      state.account = req.postDataJSON().usr;
      return reply('Logged In');
    }
    if (method === 'logout') {
      state.account = '';
      return reply('Logged Out');
    }
    if (!state.account) return route.fulfill({ status: 401, json: {} });
    switch (method) {
      case 'rehab.frontend_auth.get_session':
        if (state.failLookup) return route.fulfill({ status: 503, json: {} });
        return reply({
          userid: state.account,
          name: state.account,
          roles: [],
          site: 'example.invalid',
          capabilities: { can_admin: state.account === '管理员甲' },
          rehab_home: state.account !== '管理员甲',
          csrf_token: 'test-only',
        });
      case 'rehab.frontend_auth.get_apps':
        return reply([application.app]);
      case 'rehab.personnel_directory.get_console_application':
        return reply(application);
      case 'rehab.resource_workspace.board':
        return reply({
          today: '2026-12-26',
          date: '2026-12-26',
          now: '2026-12-26 10:00:00',
          timezone: 'Asia/Shanghai',
          rows: [],
          options: {
            read_fields: [],
            link_fields: [],
            companies: [],
            departments: [],
            areas: [],
            kinds: [],
            choices: {},
            can_read_area: true,
          },
        });
      default:
        return route.fulfill({ status: 403, json: {} });
    }
  });
  return state;
}

test.use({ viewport: { width: 837, height: 815 } });
test.setTimeout(90_000);

async function enter(page: Page, account: string) {
  await page.getByPlaceholder('请输入医院账号').fill(account);
  await page.getByPlaceholder('请输入密码').fill('synthetic-password');
  await page.getByRole('button', { name: /^登\s*录$/ }).click();
}

test('管理员和普通岗位切换后，缓存的应用桌面也等待新身份', async ({ page }) => {
  const state = await mockWorkspace(page);
  await page.goto('/console/user/login');
  for (const account of ['管理员甲', '治疗师乙', '管理员甲']) {
    await enter(page, account);
    const expected = account === '管理员甲' ? '可用应用' : '医嘱项目管理';
    await expect(page.getByText(expected, { exact: true }).first()).toBeVisible(
      { timeout: 30_000 },
    );
    await page.getByText(account, { exact: true }).first().hover();
    await page.getByText('退出登录').click();
    await expect(page.getByPlaceholder('请输入医院账号')).toBeVisible();
  }
  expect(state.submissions).toBe(3);
});

test('登录成功后身份查询失败只重读会话，保留站内跳转', async ({ page }) => {
  const state = await mockWorkspace(page);
  state.failLookup = true;
  await page.goto(
    '/console/user/login?redirect=%2Fconsole%2Fapps%2Frehab%2FRehab%2Forders',
  );
  await enter(page, '管理员甲');
  await expect(page.getByText('登录成功，暂时无法加载账号资料')).toBeVisible();
  await expect(page.getByPlaceholder('请输入密码')).toHaveCount(0);
  state.failLookup = false;
  await page.getByRole('button', { name: '重新加载' }).click();
  await expect(page.getByRole('heading', { name: '医嘱项目管理' })).toBeVisible(
    { timeout: 30_000 },
  );
  expect(state.submissions).toBe(1);
});

for (const mode of ['窄屏点选', '窄屏键盘', '宽屏点选']) {
  test(`${mode}资源菜单后，页签可直接操作`, async ({ page }) => {
    const collapsed = mode !== '宽屏点选';
    if (!collapsed) await page.setViewportSize({ width: 1440, height: 900 });
    await mockWorkspace(page, '管理员甲');
    await page.goto('/console/apps/rehab/Rehab/orders?node=orders');
    const section = page.getByRole('menuitem', { name: '基础数据' });
    const resource = page.getByRole('link', { name: '治疗资源管理' });
    if (collapsed) {
      const menu = page.getByRole('menuitem', { name: '康复管理' });
      if (mode === '窄屏键盘') {
        await menu.press('ArrowRight');
        await section.press('ArrowRight');
        await resource.press('Enter');
      } else {
        await menu.click();
        await section.click();
        await resource.click();
      }
    } else {
      await resource.click();
    }
    const title = page.getByRole('heading', { name: '治疗资源管理' });
    await expect(title).toBeVisible();
    if (collapsed) {
      await expect(title).toBeFocused();
      await expect(section).toBeHidden();
    } else {
      await expect(section).toBeVisible();
    }
    for (const name of ['治疗设备', '治疗区域']) {
      const tab = page.getByRole('tab', { name });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
    }
    await expect(page).toHaveURL(/\/Rehab\/resources\?node=resources$/);
  });
}
