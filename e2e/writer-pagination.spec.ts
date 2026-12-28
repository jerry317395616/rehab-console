import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

test('医生站 Writer 载入模板后在文末继续分页，输入和保存均保留原分页符', async ({
  page,
}) => {
  const marker = '<div data-page-break="true"></div>';
  await page.route('https://writer.invalid/editor.js', (route) =>
    route.fulfill({
      path: resolve('public/physician-writer.js'),
      contentType: 'application/javascript',
    }),
  );
  await page.setContent(
    '<iframe sandbox="allow-scripts allow-downloads"></iframe><output></output>',
  );
  await page.evaluate((html) => {
    const frame = document.querySelector('iframe');
    const output = document.querySelector('output');
    if (!frame || !output) throw Error('无法创建病历编辑器');
    frame.onload = () => {
      const channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => {
        if (data.type === 'mounted')
          channel.port1.postMessage({ type: 'open', html });
        if (data.type === 'save') output.value = data.html;
      };
      frame.contentWindow?.postMessage('rehab-writer-start', '*', [
        channel.port2,
      ]);
    };
    frame.srcdoc =
      '<div id="writer"></div><script src="https://writer.invalid/editor.js"></script>';
  }, `<p>甲</p>${marker}<p>乙</p>${marker}<p>丙</p>`);
  const writer = page.frameLocator('iframe');
  await expect(
    writer.locator('.ProseMirror div[data-page-break=true]'),
  ).toHaveCount(2);
  await writer.locator('.ProseMirror p').last().click();
  await page.keyboard.press('End');
  await writer.getByRole('button', { name: '插入分页符' }).click();
  await page.keyboard.type('D');
  await page.keyboard.press('Control+s');
  await expect(page.locator('output')).toContainText(`${marker}<p>D</p>`);
  expect(
    ((await page.locator('output').textContent()) ?? '').split(marker),
  ).toHaveLength(4);
});
