import { expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { MedicalPaper } from './index';
import { paginate } from './paginate';
import { paperStyle } from './style';

function workspace() {
  const frame = document.createElement('iframe');
  frame.style.width = '850px';
  frame.style.height = '600px';
  document.body.append(frame);
  const doc = frame.contentDocument;
  if (!doc) throw Error();
  const style = doc.createElement('style');
  style.textContent = paperStyle;
  doc.head.append(style);
  const root = doc.createElement('div');
  doc.body.append(root);
  return { frame, root };
}
const ctx = {
  title: '康复病历',
  patient: 'P-001',
  visit: 'V-012',
  name: '<示例>',
  watermark: '草稿',
};

it('paginates explicit Writer breaks once without extra blank or missing sheets', () => {
  const { root, frame } = workspace();
  const marker = '<div data-page-break="true"></div>';
  try {
    const html =
      marker +
      '<p>A</p><div></div>' +
      marker +
      '<p></p>' +
      marker +
      '<table><tr><td>B</td></tr></table>' +
      marker +
      '<p>C</p>' +
      marker +
      '<p></p>';
    expect(paginate(root, html, ctx)).toBe(3);
    expect(
      Array.from(root.querySelectorAll('main'), (el) => el.textContent),
    ).toEqual(['A', 'B', 'C']);
    expect(root.querySelectorAll('header')).toHaveLength(2);
    expect(
      paginate(
        root,
        '<p>A</p><div data-page-break="true">保留</div><div data-page-break="false"></div><div></div><p>B</p>',
        ctx,
      ),
    ).toBe(1);
    expect(root.textContent).toContain('保留');
  } finally {
    frame.remove();
  }
});

it('preserves long rich paragraphs and table cell content across numbered sheets', () => {
  const { root, frame } = workspace();
  try {
    const part = '核对治疗记录，第二段文字。'.repeat(270);
    const notes = '一二三四五六七八九十'.repeat(370);
    const html =
      '<h2>初诊病历</h2><p><b>' +
      part +
      '</b></p><table><tr><th><p>主诉</p></th><td colspan="4"><p>' +
      notes +
      '</p></td></tr></table>';
    const pages = paginate(root, html, ctx);
    expect(pages).toBeGreaterThan(3);
    expect(
      [...root.querySelectorAll('td')].map((n) => n.textContent).join(''),
    ).toBe(notes);
    expect(
      [...root.querySelectorAll('b')].map((n) => n.textContent).join(''),
    ).toBe(part);
    const headers = root.querySelectorAll('header');
    expect(headers.length).toBe(pages - 1);
    for (const header of headers) {
      expect(header.textContent).toContain('V-012');
      expect(header.textContent).toContain('P-001');
      expect(header.textContent).toContain('<示例>');
    }
    for (const el of root.querySelectorAll('main'))
      expect(el.scrollHeight).toBeLessThanOrEqual(el.clientHeight + 1);
    expect(root.querySelectorAll('footer')[pages - 1].textContent).toContain(
      '第 ' + pages + ' / ' + pages + ' 页',
    );
  } finally {
    frame.remove();
  }
});
it('measures the generated first page and paginates long plain-text citations without interpreting their markup', () => {
  const { root, frame } = workspace();
  try {
    const body = '正文段落。'.repeat(450);
    const reference = '<img src=x>' + '引用资料核对。'.repeat(580);
    const pages = paginate(root, '<p>' + body + '</p>', {
      ...ctx,
      title: '<b>标题</b>',
      plainRecord: {
        company: '测试机构',
        visitDetails: '康复科　08:16',
        citations: [{ label: '<script>标题</script>', body: reference }],
      },
    });
    expect(pages).toBeGreaterThan(3);
    expect(root.querySelectorAll('.record-heading')).toHaveLength(1);
    expect(root.querySelector('.record-heading')?.textContent).toContain(
      'P-001',
    );
    expect(root.querySelector('h1')?.textContent).toBe('<b>标题</b>');
    expect(root.querySelector('img,b,script')).toBeNull();
    const main = [...root.querySelectorAll('main')];
    const content = main.map((node) => node.textContent).join('');
    expect(content).toContain(body);
    expect(content).toContain(reference);
    expect(root.querySelectorAll('header')).toHaveLength(pages - 1);
    for (const el of main)
      expect(el.scrollHeight).toBeLessThanOrEqual(el.clientHeight + 1);
  } finally {
    frame.remove();
  }
});
it('repeats column headings, keeps row order and clears the preceding visit on replacement', () => {
  const { root, frame } = workspace();
  try {
    const entries = Array.from({ length: 116 }, (_, i) => '治疗记录' + i);
    paginate(
      root,
      '<table><tr><th>项目</th></tr>' +
        entries.map((e) => '<tr><td>' + e + '</td></tr>').join('') +
        '</table>',
      ctx,
    );
    expect(root.querySelectorAll('th').length).toBeGreaterThan(2);
    expect([...root.querySelectorAll('td')].map((n) => n.textContent)).toEqual(
      entries,
    );
    paginate(root, '<p>复诊</p><img src=x><script>alert(1)</script>', {
      title: '复诊病历',
    });
    expect(root.textContent).not.toContain('P-001');
    expect(root.querySelector('script,img')).toBeNull();
    expect(root.querySelectorAll('.sheet')).toHaveLength(1);
  } finally {
    frame.remove();
  }
});
it('uses physical page width for the same layout on phones and desktops', async () => {
  await page.viewport(390, 840);
  await render(
    <MedicalPaper
      context={ctx}
      html={'<h2>门诊病历</h2><p>正文</p>'.repeat(20)}
      label="版面测试"
    />,
  );
  const iframe = document.querySelector<HTMLIFrameElement>(
    'iframe[title="版面测试"]',
  );
  const sheets = () =>
    iframe?.contentDocument?.querySelectorAll<HTMLElement>('.sheet');
  await expect.poll(() => sheets()?.length).toBeGreaterThan(1);
  const n = sheets()?.length;
  expect(sheets()?.[0].offsetWidth).toBe(794);
  expect(
    iframe?.contentDocument?.documentElement.scrollWidth,
  ).toBeLessThanOrEqual(390);
  await page.viewport(1440, 900);
  await expect
    .poll(() => sheets()?.[0].getBoundingClientRect().width)
    .toBeGreaterThan(650);
  expect(sheets()?.length).toBe(n);
  expect(sheets()?.[0].offsetWidth).toBe(794);
});
