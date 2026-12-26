import { PrinterOutlined } from '@ant-design/icons';
import { Alert, Button, Select } from 'antd';
import { useLayoutEffect, useRef, useState } from 'react';
import { type PageContext, paginate } from './paginate';
import css from './paper.module.css';
import { paperStyle } from './style';

const frameSource = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'">
<title>医疗文书</title><style>${paperStyle}
#stage{position:relative;overflow:clip;margin:auto}
#pages{position:absolute;top:0;left:0;transform-origin:top left}
@media print{#stage,#pages{position:static;overflow:visible;transform:none!important;height:auto!important;width:auto!important}}
</style></head><body><div id="stage"><div id="pages"></div></div></body></html>`;

const scales = [
  { value: 0, label: '适应宽度' },
  ...[50, 75, 100, 125, 150].map((v) => ({ value: v, label: v + '%' })),
];
export function MedicalPaper({
  html,
  context,
  label,
  embedded = false,
}: {
  html: string;
  context: PageContext;
  label: string;
  embedded?: boolean;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [doc, attach] = useState<Document>();
  const [count, update] = useState(0);
  const [failure, warn] = useState('');
  const [zoom, change] = useState(0);
  const { title, name, patient, visit, watermark, plainRecord } = context;
  useLayoutEffect(() => {
    update(0);
    warn('');
    const root = doc?.getElementById('pages');
    const stage = doc?.getElementById('stage');
    const frame = ref.current;
    if (!frame || !doc || !root || !stage) return;
    let rendered = false;
    function layout() {
      if (!frame?.clientWidth || !root || !stage || !doc) return;
      root.style.transform = 'none';
      if (!rendered) {
        try {
          const n = paginate(root, html, {
            title,
            name,
            patient,
            visit,
            watermark,
            plainRecord,
          });
          rendered = true;
          update(n);
        } catch (e) {
          root.replaceChildren();
          update(0);
          warn(e instanceof Error ? e.message : '文书排版异常，请刷新后重试。');
          return;
        }
      }
      const scale = zoom
        ? zoom / 100
        : Math.min(
            1.25,
            (doc.documentElement.clientWidth - 16) / root.offsetWidth,
          );
      root.style.transform = 'scale(' + scale + ')';
      stage.style.width = Math.ceil(root.offsetWidth * scale) + 'px';
      stage.style.height = Math.ceil(root.offsetHeight * scale) + 'px';
    }
    const observer = new ResizeObserver(layout);
    observer.observe(frame);
    layout();
    return () => {
      observer.disconnect();
      root.replaceChildren();
    };
  }, [doc, html, title, name, patient, visit, watermark, plainRecord, zoom]);
  return (
    <div className={css.paper} data-embedded={embedded}>
      <div className={css.bar}>
        <span>
          A4{count ? ' · ' + count + ' 页' : ''}
          {watermark ? ' · ' + watermark : ''}
        </span>
        <Select
          size="small"
          aria-label="页面缩放"
          value={zoom}
          onChange={change}
          options={scales}
          popupMatchSelectWidth={false}
        />
        <Button
          aria-label="打印预览或另存 PDF"
          title="在打印窗口中选择打印机或另存为 PDF"
          size="small"
          icon={<PrinterOutlined />}
          disabled={!count || !!failure}
          onClick={() => ref.current?.contentWindow?.print()}
        >
          打印 / PDF
        </Button>
      </div>
      {failure && <Alert showIcon type="error" title={failure} />}
      <iframe
        title={label}
        ref={ref}
        onLoad={(e) => attach(e.currentTarget.contentDocument ?? undefined)}
        sandbox="allow-same-origin allow-modals"
        referrerPolicy="no-referrer"
        srcDoc={frameSource}
      />
    </div>
  );
}
