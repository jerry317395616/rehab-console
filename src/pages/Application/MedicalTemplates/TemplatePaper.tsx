import { Typography } from 'antd';
import { MedicalPaper } from '../MedicalPaper';
import css from './hub.module.less';
import type { Detail, Preview } from './service';

export function Paper({
  sample,
  embedded,
}: {
  sample: Preview;
  embedded?: boolean;
}) {
  const content =
    sample.html ||
    sample.body
      .split('\n')
      .map(
        (line) =>
          '<p>' +
          line
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;') +
          '</p>',
      )
      .join('');
  return (
    <MedicalPaper
      html={content}
      context={{ title: '病历模板 V' + sample.revision, watermark: '示例数据' }}
      label="模板示例正文"
      embedded={embedded}
    />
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
