// One typesetting contract for the two Writer surfaces and the paginated document.
// Scope rules to the document, never to the surrounding Suite application.
function typeset(root: string) {
  return `
${root}, ${root} * {box-sizing:border-box}
${root} {display:flow-root; font:12pt/1.55 SimSun,"Songti SC","Noto Serif CJK SC",serif!important;color:#161f27!important;letter-spacing:normal;white-space:normal;overflow-wrap:anywhere;word-break:normal}
${root} p,${root} li {font:inherit;letter-spacing:normal;white-space:pre-wrap;min-height:1.55em;line-height:1.55;margin:0 0 2mm;padding:0}
${root} h1,${root} h2,${root} h3,${root} h4,${root} h5,${root} h6 {font:600 12pt/1.4 SimHei,"Microsoft YaHei",sans-serif;color:#101d24;margin:0 0 2mm;letter-spacing:normal;break-after:avoid}
${root} h1 {font-size:19pt}
${root} h2 {font-size:17pt}
${root} h3 {font-size:13pt;margin-bottom:1mm}
${root} ul,${root} ol {margin:1mm 0 2mm;padding-inline-start:2em}
${root} ol {list-style:decimal}
${root} ul {list-style:disc}
${root} blockquote {margin:1.5mm 0;padding-left:3mm;border-left:2px solid #9babaf}
${root} .tableWrapper {margin:0!important;padding:0!important;overflow:visible!important}
${root} table {width:100%!important;min-width:0!important;table-layout:fixed!important;border:0;border-collapse:collapse!important;border-spacing:0;margin:0 0 2.2mm!important;font:inherit}
${root} colgroup {display:none}
${root} td,${root} th {border:0.6pt solid #91a3ac!important;min-width:0!important;padding:1.1mm 1.7mm!important;height:8.4mm;vertical-align:middle!important;overflow-wrap:anywhere;font:11pt/1.35 SimSun,"Songti SC",serif;text-align:left;color:#111f28;background:#fff}
${root} th {text-align:center;background:#edf3f4!important;font:600 10.5pt/1.4 SimHei,"Microsoft YaHei",sans-serif}
${root} :is(td,th) p {margin:0;min-height:1.35em;line-height:1.35}
${root} th em {font:normal 9pt/1.3 SimSun,"Songti SC",serif;color:#394d56}
${root} tr:has(>th:first-child+td[colspan="4"]:last-child) td {height:13.5mm;vertical-align:top!important;padding:2mm 2.5mm!important;line-height:1.55;font-size:12pt}
${root} tr:has(>th:first-child+td[colspan="4"]:last-child) td p {line-height:1.55}
${root} tr:has(>th:first-child+td[colspan="4"]:last-child) th {padding:1mm!important}
${root} tr:has(>th:first-child+td[colspan="4"]:last-child):is(:nth-child(2),:nth-child(4),:nth-child(8)) td {height:19mm}
${root} >p:is([style*="right"],[align=right]):has(strong):last-child {margin:0;padding-top:13.5mm;break-inside:avoid;font-size:11pt}
${root} >hr {border:none;border-top:1px solid #8c9aa0;margin:2mm 0}
`;
}

export const paperStyle = `
@page{size:A4 portrait;margin:0}
*{box-sizing:border-box}
html, body{margin:0;padding:0;background:#edf2f5;font-family:system-ui,sans-serif}
html{scrollbar-gutter:stable}
#pages{width:max-content;margin:auto;padding:10px 0}
.sheet{width:210mm;height:296.8mm;background:white;margin:0 auto 12px;position:relative;box-shadow:0 1px 7px #24445520;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.record{position:absolute;inset:12mm 16mm 16mm}
header,footer {position:absolute;left:16mm;right:16mm;font:9pt/1.4 SimSun,serif;color:#4d626d}
header{top:8mm;display:flex;gap:4mm;justify-content:space-between;border-bottom:.2mm solid #a4b4bc;padding-bottom:1.5mm}
header span{min-width:0;overflow-wrap:anywhere}
footer{bottom:7mm;text-align:center}
.sheet:first-child:only-child footer:empty{display:none}
${typeset('body .record')}
.record-heading{text-align:center;border-bottom:.3mm solid #91a3ac;padding-bottom:2mm;margin-bottom:4mm}
body .record .record-heading p{margin:0;font-size:10.5pt;line-height:1.65}
@media print{
 html,body{background:white;overflow:visible;scrollbar-gutter:auto}
 #pages{zoom:1!important;padding:0;margin:0}
 .sheet{box-shadow:none;break-after:page;margin:0}
 .sheet:last-child{break-after:auto}
}
`;

// Do not write layout markup, pagination or patient headers into editable content.
export const editorStyle = `
${typeset('html body .ProseMirror[contenteditable]')}
html body .ProseMirror[contenteditable] {
 width:210mm!important;max-width:none!important;min-height:296.8mm!important;
 margin:0 auto!important;padding:12mm 16mm 16mm!important;background:white!important;
 outline:none;box-shadow:0 1px 7px #24445520;white-space:pre-wrap;
 zoom:var(--clinical-scale,1);
}
html body .ProseMirror[contenteditable] .selectedCell{background:#e0f2ef!important}
`;
export function styleTemplateEditor(doc: Document) {
  const editor = doc.querySelector<HTMLElement>(
    '.tiptap.ProseMirror[contenteditable]',
  );
  if (!editor?.parentElement || !doc.defaultView) return;
  const host = editor.parentElement;
  const style = doc.createElement('style');
  // Suite's embedded header derives relative time from the browser clock.
  // Hide only its "Edited …" label. The outer toolbar displays the server receipt.
  const relative = doc.querySelector<HTMLElement>(
    '.border-b.justify-between > .font-semibold + .text-ink-gray-5.text-xs',
  );
  if (relative?.textContent?.trim().startsWith('Edited '))
    relative.dataset.rehabRelative = 'true';
  style.textContent =
    editorStyle + '\n[data-rehab-relative="true"]{display:none!important}';
  doc.head.appendChild(style);
  const size = () =>
    host.style.setProperty(
      '--clinical-scale',
      String(
        Math.min(
          1,
          Math.max(0.32, (host.clientWidth - 4) / ((210 * 96) / 25.4)),
        ),
      ),
    );
  const observer = new doc.defaultView.ResizeObserver(size);
  observer.observe(host);
  size();
  return () => {
    if (relative) delete relative.dataset.rehabRelative;
    observer.disconnect();
    style.remove();
    host.style.removeProperty('--clinical-scale');
  };
}
