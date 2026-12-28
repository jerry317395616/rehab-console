// All measurement is done at the same physical A4 width. Scale only the finished
// page stack, so resizing a drawer cannot move content between pages.
export type PageContext = {
  title: string;
  patient?: string;
  visit?: string;
  name?: string;
  watermark?: string;
  plainRecord?: {
    company: string;
    visitDetails: string;
    citations: { label: string; body?: string }[];
  };
};
const allowed = new Set(
  'P BR H1 H2 H3 H4 H5 H6 STRONG B EM I U S SUB SUP UL OL LI TABLE TBODY THEAD TFOOT TR TD TH BLOCKQUOTE SPAN DIV HR'.split(
    ' ',
  ),
);
function blocks(doc: Document, html: string) {
  const inert = doc.createElement('template');
  inert.innerHTML = html;
  for (const node of inert.content.querySelectorAll('*')) {
    if (!allowed.has(node.tagName)) {
      node.remove();
      continue;
    }
    for (const attr of node.getAttributeNames()) {
      if (
        attr === 'data-page-break' &&
        node.tagName === 'DIV' &&
        !node.hasChildNodes() &&
        node.getAttribute(attr) === 'true'
      )
        continue;
      if (!['colspan', 'rowspan', 'style', 'start'].includes(attr))
        node.removeAttribute(attr);
    }
    const style = (node as HTMLElement).style;
    for (const prop of Array.from(style)) {
      if (
        ![
          'text-align',
          'font-size',
          'color',
          'background-color',
          'text-decoration',
        ].includes(prop)
      )
        style.removeProperty(prop);
    }
  }
  // Writer sometimes wraps the entire document or an individual table in a div.
  for (const wrapper of inert.content.querySelectorAll('div')) {
    if (wrapper.querySelector(':scope > table,:scope > p,:scope > div'))
      wrapper.replaceWith(...wrapper.childNodes);
  }
  const result: HTMLElement[] = [];
  let inline: HTMLElement | undefined;
  for (const node of Array.from(inert.content.childNodes)) {
    if (
      node.nodeType === 8 ||
      (node.nodeType === 3 && !node.textContent?.trim() && !inline)
    )
      continue;
    if (/^(P|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|DIV|HR)$/.test(node.nodeName)) {
      result.push(node as HTMLElement);
      inline = undefined;
    } else {
      if (!inline) {
        inline = doc.createElement('p');
        result.push(inline);
      }
      inline.append(node);
    }
  }
  // Writer can append an empty editing paragraph after a trailing break.
  const output: HTMLElement[] = [];
  let pending: HTMLElement | undefined;
  let hasContent = false;
  for (const block of result) {
    if (block.matches('div[data-page-break="true"]')) {
      if (hasContent) pending = block;
      continue;
    }
    const visible = !!block.textContent?.trim() || block.matches('table,hr');
    if (pending) {
      if (!visible) continue;
      output.push(pending);
      pending = undefined;
    }
    hasContent ||= visible;
    output.push(block);
  }
  return output;
}

function identity(ctx: PageContext) {
  return [
    ctx.name,
    ctx.patient && '患者编号 ' + ctx.patient,
    ctx.visit && '就诊编号 ' + ctx.visit,
  ].filter(Boolean);
}

function continuation(doc: Document, ctx: PageContext) {
  const header = doc.createElement('header');
  const parts = ctx.patient || ctx.visit ? identity(ctx) : [ctx.title, '续页'];
  for (const part of parts)
    if (part) {
      const item = doc.createElement('span');
      item.textContent = part;
      header.append(item);
    }
  return header;
}

function paperBlocks(doc: Document, html: string, ctx: PageContext) {
  const body = blocks(doc, html);
  const record = ctx.plainRecord;
  if (!record) return body;
  // Identity, title and citation values are plain text, never Writer HTML.
  const heading = doc.createElement('div');
  heading.className = 'record-heading';
  const company = doc.createElement('h3');
  company.textContent = record.company;
  const title = doc.createElement('h1');
  title.textContent = ctx.title.trim() || '康复病历';
  const patient = doc.createElement('p');
  patient.textContent = identity(ctx).join('　');
  heading.append(company, title, patient);
  if (record.visitDetails) {
    const details = doc.createElement('p');
    details.textContent = record.visitDetails;
    heading.append(details);
  }
  body.unshift(heading);
  if (record.citations.length) {
    const section = doc.createElement('h3');
    section.textContent = '引用资料';
    body.push(section);
    record.citations.forEach(({ label, body: content }, index) => {
      const item = doc.createElement('p');
      const caption = doc.createElement('strong');
      caption.textContent = `${index + 1}. ${label}`;
      item.append(caption);
      if (content) item.append(doc.createElement('br'), content);
      body.push(item);
    });
  }
  return body;
}

// Find an exact DOM boundary in a long paragraph or cell. Range keeps inline
// marks and list structure on both sides and never splits a UTF-16 surrogate.
function cut(doc: Document, source: HTMLElement, at: number) {
  const walk = doc.createTreeWalker(source, 5);
  const left = doc.createRange(),
    right = doc.createRange();
  left.selectNodeContents(source);
  right.selectNodeContents(source);
  let remaining = at;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.nodeType === 3) {
      const raw = n.textContent || '';
      if (remaining <= raw.length) {
        if (remaining && /[\uD800-\uDBFF]/.test(raw[remaining - 1]))
          remaining--;
        left.setEnd(n, remaining);
        right.setStart(n, remaining);
        break;
      }
      remaining -= raw.length;
    } else if (
      n.nodeName === 'BR' ||
      (n.nodeName === 'P' && !n.childNodes.length)
    ) {
      if (!remaining) {
        left.setEndBefore(n);
        right.setStartBefore(n);
        break;
      }
      remaining--;
    }
  }
  const front = source.cloneNode(false) as HTMLElement;
  const rest = source.cloneNode(false) as HTMLElement;
  front.append(left.cloneContents());
  rest.append(right.cloneContents());
  if (source.tagName === 'OL') {
    const base = Number(source.getAttribute('start')) || 1;
    rest.setAttribute(
      'start',
      String(base + source.children.length - rest.children.length),
    );
  }
  return { front, rest };
}
function lengthOf(item: HTMLElement) {
  return (
    (item.textContent?.length ?? 0) + item.querySelectorAll('br,p:empty').length
  );
}
function fitPart(
  doc: Document,
  source: HTMLElement,
  host: HTMLElement,
  over: () => boolean,
) {
  let low = 1,
    high = lengthOf(source) - 1;
  let best: ReturnType<typeof cut> | undefined;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const pair = cut(doc, source, mid);
    host.replaceChildren(...Array.from(pair.front.cloneNode(true).childNodes));
    if (over()) high = mid - 1;
    else {
      best = pair;
      low = mid + 1;
    }
  }
  if (
    !best ||
    !lengthOf(best.front) ||
    lengthOf(best.rest) >= lengthOf(source)
  ) {
    host.replaceChildren();
    return;
  }
  host.replaceChildren(...best.front.childNodes);
  return best.rest;
}
export function paginate(root: HTMLElement, html: string, ctx: PageContext) {
  const doc = root.ownerDocument;
  root.replaceChildren();
  const sheets: HTMLElement[] = [];
  function page() {
    const sheet = doc.createElement('section');
    sheet.className = 'sheet';
    const record = doc.createElement('main');
    record.className = 'record';
    const footer = doc.createElement('footer');
    sheet.append(record, footer);
    root.append(sheet);
    if (sheets.length) {
      const header = continuation(doc, ctx);
      sheet.prepend(header);
      record.style.top =
        Math.max(67, header.offsetTop + header.offsetHeight + 9) + 'px';
    }
    sheets.push(sheet);
    return record;
  }
  let area = page();
  const over = () => area.scrollHeight > area.clientHeight + 1;
  function next() {
    area = page();
  }
  function paragraph(block: HTMLElement) {
    let item = block;
    for (;;) {
      const hasContent = !!area.firstChild;
      area.append(item);
      if (!over()) return;
      const available = area.clientHeight - item.offsetTop;
      const canSplit =
        available > 130 &&
        item.offsetHeight > 360 &&
        (item.tagName === 'P' ||
          item.tagName === 'DIV' ||
          item.tagName === 'BLOCKQUOTE');
      item.remove();
      if (hasContent && !canSplit) {
        next();
        continue;
      }
      const host = item.cloneNode(false) as HTMLElement;
      area.append(host);
      const tail = fitPart(doc, item, host, over);
      if (!tail) {
        if (hasContent) {
          host.remove();
          next();
          continue;
        }
        throw new Error('正文有无法分页的内容，请检查超大字号或嵌套表格。');
      }
      next();
      item = tail;
    }
  }
  function table(original: HTMLTableElement, signature?: HTMLElement) {
    const rows = Array.from(original.rows);
    if (!rows.length) return;
    const heading =
      rows.length > 1 &&
      Array.from(rows[0].cells).every((c) => c.tagName === 'TH')
        ? rows[0]
        : undefined;
    function start() {
      const frame = doc.createElement('table');
      const body = frame.createTBody();
      area.append(frame);
      if (heading) body.append(heading.cloneNode(true));
      return { body, frame };
    }
    let { body, frame } = start();
    function advance() {
      if (body.rows.length <= (heading ? 1 : 0)) frame.remove();
      next();
      ({ body, frame } = start());
    }
    function splitRow(row: HTMLTableRowElement) {
      let remaining = Array.from(row.cells) as (
        | HTMLTableCellElement
        | undefined
      )[];
      let repeatedLabel = false;
      while (remaining.some(Boolean)) {
        const section = row.cloneNode(false) as HTMLTableRowElement;
        const cols = Array.from(
          row.cells,
          (c) => c.cloneNode(false) as HTMLTableCellElement,
        );
        section.append(...cols);
        body.append(section);
        let progress = false;
        remaining = remaining.map(
          (cell, i): HTMLTableCellElement | undefined => {
            if (!cell) return undefined;
            const host = cols[i];
            host.append(...cell.cloneNode(true).childNodes);
            if (!over()) {
              if (i !== 0 || !repeatedLabel) progress = true;
              return undefined;
            }
            const tail = fitPart(doc, cell, host, over);
            if (!tail) return cell;
            progress = true;
            return tail as HTMLTableCellElement;
          },
        );
        if (!progress || over())
          throw new Error('表格内容无法完整分页，请拆分过高的合并单元格。');
        if (remaining.some(Boolean)) {
          // Keep the section label when a single clinical observation spans pages.
          if (
            !remaining[0] &&
            row.cells[0].tagName === 'TH' &&
            lengthOf(row.cells[0]) < 100
          ) {
            remaining[0] = row.cells[0];
            repeatedLabel = true;
          }
          advance();
        }
      }
    }
    for (let i = heading ? 1 : 0; i < rows.length; ) {
      // Do not separate a vertically merged cell from any of its continuation rows.
      const group: HTMLTableRowElement[] = [];
      let end = i + 1;
      while (i < end && i < rows.length) {
        const row = rows[i];
        for (const cell of row.cells)
          end = Math.max(end, i + (cell.rowSpan || rows.length));
        group.push(row);
        i++;
      }
      const other =
        !!frame.previousElementSibling || body.rows.length > (heading ? 1 : 0);
      body.append(...group);
      // Reserve the signature's measured height with the last clinical row.
      let moveTogether = false;
      if (signature && i === rows.length && other && !over()) {
        area.append(signature);
        moveTogether =
          over() &&
          group[0].offsetHeight + signature.offsetHeight <
            area.clientHeight - 80;
        signature.remove();
      }
      if (!over() && !moveTogether) continue;
      if (
        other &&
        group.length === 1 &&
        group[0].offsetHeight > area.clientHeight &&
        area.clientHeight - frame.offsetTop - group[0].offsetTop > 150
      ) {
        group[0].remove();
        splitRow(group[0]);
        continue;
      }
      if (other) {
        for (const row of group) row.remove();
        advance();
        body.append(...group);
      }
      if (over()) {
        if (group.length !== 1)
          throw new Error('跨行合并的表格超过一页，请拆分后再打印。');
        group[0].remove();
        splitRow(group[0]);
      }
    }
  }
  const list = paperBlocks(doc, html, ctx);
  for (const [i, block] of list.entries()) {
    if (block.matches('div[data-page-break="true"]')) {
      if (area.firstChild) next();
      continue;
    }
    if (block.tagName === 'TABLE') {
      const following = list[i + 1];
      const signature =
        following?.tagName === 'P' &&
        following.style.textAlign === 'right' &&
        following.textContent?.includes('签名')
          ? following
          : undefined;
      table(block as HTMLTableElement, signature);
      continue;
    }
    if (area.firstChild && /^H[1-6]$/.test(block.tagName) && list[i + 1]) {
      area.append(block);
      const orphan =
        block.offsetTop + block.offsetHeight + 48 > area.clientHeight;
      block.remove();
      if (orphan) next();
    }
    paragraph(block);
  }
  for (const [index, sheet] of sheets.entries()) {
    const footer = sheet.querySelector('footer');
    if (footer)
      footer.textContent = [
        ctx.watermark,
        '第 ' + (index + 1) + ' / ' + sheets.length + ' 页',
      ]
        .filter(Boolean)
        .join('　');
  }
  return sheets.length;
}
