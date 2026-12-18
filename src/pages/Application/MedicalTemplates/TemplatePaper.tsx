import { PrinterOutlined } from '@ant-design/icons';
import { Button, Space, Typography } from 'antd';
import { useRef } from 'react';
import css from './hub.module.less';
import type { Detail, Preview } from './service';

export function Paper({ sample }: { sample: Preview }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const content =
    sample.html ||
    '<div style="white-space:pre-wrap">' +
      sample.body
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;') +
      '</div>';
  return (
    <div className={css.paper}>
      <Space className={css.line}>
        <Typography.Text type="secondary">A4 · 示例数据</Typography.Text>
        <Button
          icon={<PrinterOutlined />}
          size="small"
          onClick={() => frame.current?.contentWindow?.print()}
        >
          打印预览
        </Button>
      </Space>
      <iframe
        ref={frame}
        title="模板示例正文"
        sandbox="allow-same-origin allow-modals"
        srcDoc={`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'"><style>
 *{box-sizing:border-box}html{background:#eef3f6}body{margin:12px auto;width:94%;background:white;color:#172e42;box-shadow:0 1px 6px #24445516;min-height:133vw;padding:8%;font:14px/1.7 system-ui;overflow-wrap:anywhere}
 h1,h2,h3,p{margin:.4em 0}td,th{border:1px solid #bac8d3;padding:5px;vertical-align:top}table{border-collapse:collapse;width:100%;table-layout:fixed}tr{break-inside:avoid}
 @page{size:A4;margin:18mm} @media print{html,body{background:white;min-height:0;margin:0;padding:0;width:auto;box-shadow:none;font-size:11pt}}
 </style><body>${content}</body></html>`}
      />
    </div>
  );
}

export function VersionDiff({
  previous,
  current,
}: {
  previous: Detail;
  current: Detail;
}) {
  const lines = (text = '') =>
    text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  const left = lines(previous.body),
    right = lines(current.body);
  const same = previous.body === current.body;
  function panel(doc: Detail, source: string[], other: string[], add: boolean) {
    const counts = new Map<string, number>();
    for (const line of other) counts.set(line, (counts.get(line) ?? 0) + 1);
    const seen = new Map<string, number>();
    return (
      <section>
        <strong>
          {add ? '当前' : '上一版'} V{doc.revision} · {doc.template_title}
        </strong>
        {source.map((line) => {
          const n = (seen.get(line) ?? 0) + 1;
          seen.set(line, n);
          return (
            <div
              key={line + n}
              className={
                n > (counts.get(line) ?? 0)
                  ? add
                    ? css.insert
                    : css.remove
                  : undefined
              }
            >
              {line}
            </div>
          );
        })}
      </section>
    );
  }
  return (
    <div>
      <Typography.Title level={5}>版本对比</Typography.Title>
      <Typography.Paragraph type="secondary">
        {same
          ? previous.rich_body !== current.rich_body
            ? '正文文字相同，排版已变更'
            : '正文一致'
          : '红色标记移除行，绿色标记新增行。请同时核对段落顺序与排版。'}
      </Typography.Paragraph>
      <div className={css.diff}>
        {panel(previous, left, right, false)}
        {panel(current, right, left, true)}
      </div>
    </div>
  );
}
