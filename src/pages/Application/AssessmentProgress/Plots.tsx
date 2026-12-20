import { useId } from 'react';
import type { Series } from './model';
import { stages } from './model';
import ui from './progress.module.css';

export function TrendPlot({
  series: g,
  index,
  select,
}: {
  series: Series;
  index: number;
  select?: (i: number) => void;
}) {
  const id = useId().replace(/:/g, '');
  const rows = g.points;
  if (rows.length < 2)
    return <div className={ui.hint}>仅有一次可用评分，暂不连线。</div>;
  const lo = Math.min(...rows.map((r) => r.score)),
    hi = Math.max(...rows.map((r) => r.score));
  const step = Math.max(1, Math.ceil((hi - lo) / 4));
  const base =
    lo >= 0
      ? Math.max(0, Math.floor((lo + hi) / 2) - step * 2)
      : Math.floor((lo + hi) / 2) - step * 2;
  const x = (i: number) => 50 + (560 * i) / (rows.length - 1);
  const y = (n: number) => 173 - ((n - base) / (step * 4)) * 144;
  const line = rows.map((p, i) => x(i) + ',' + y(p.score)).join(' ');
  const interval = Math.max(1, Math.ceil((rows.length - 1) / 6));
  return (
    <svg
      className={ui.trend}
      viewBox="0 0 662 222"
      aria-label="按实际评估先后排列的量表总分趋势"
      role={select ? 'group' : 'img'}
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#2db49c" stopOpacity=".22" />
          <stop offset="100%" stopColor="#2db49c" stopOpacity=".01" />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <line
            x1="41"
            x2="628"
            y1={173 - i * 36}
            y2={173 - i * 36}
            stroke="#dae5eb"
            strokeDasharray="4 4"
          />
          <text
            x="31"
            y={177 - i * 36}
            textAnchor="end"
            fill="#708194"
            fontSize="12"
          >
            {base + i * step}
          </text>
        </g>
      ))}
      <polygon
        points={'50,173 ' + line + ' 610,173'}
        fill={'url(#' + id + ')'}
      />
      <polyline
        fill="none"
        stroke="#107e72"
        strokeWidth="2.5"
        strokeLinejoin="round"
        points={line}
      />
      {rows.map((r, i) => {
        const flag = i === index;
        const label =
          i === rows.length - 1 ||
          (i % interval === 0 && rows.length - 1 - i >= interval);
        return (
          <g
            key={r.name}
            style={{ cursor: select ? 'pointer' : undefined }}
            onClick={select ? () => select(i) : undefined}
            onKeyDown={
              select
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      select(i);
                    }
                  }
                : undefined
            }
            tabIndex={select ? 0 : undefined}
            role={select ? 'button' : undefined}
            aria-label={stages[r.stage] + ' ' + r.at + ' ' + r.score + '分'}
          >
            <title>
              {r.at} · {r.score} 分
            </title>
            {select && (
              <rect
                x={x(i) - Math.min(36, 280 / (rows.length - 1))}
                y="0"
                width={Math.min(72, 560 / (rows.length - 1))}
                height="220"
                fill="transparent"
              />
            )}
            {flag && <circle cx={x(i)} cy={y(r.score)} r="10" fill="#cbede6" />}
            <circle
              cx={x(i)}
              cy={y(r.score)}
              r={flag ? 5.5 : rows.length > 36 ? 2 : 4.5}
              fill={flag ? '#08766b' : 'white'}
              stroke="#08766b"
              strokeWidth="2.4"
            />
            {label && (
              <>
                <text
                  x={x(i)}
                  y={y(r.score) - 14}
                  fontWeight="600"
                  fontSize="14"
                  textAnchor="middle"
                  fill="#134740"
                >
                  {r.score}
                </text>
                <text
                  x={x(i)}
                  y="196"
                  fontSize="12"
                  textAnchor="middle"
                  fill="#52687d"
                >
                  {r.at.slice(5, 10)}
                </text>
                <text
                  x={x(i)}
                  y="214"
                  fontSize="12"
                  textAnchor="middle"
                  fill={flag ? '#08766b' : '#647e8c'}
                >
                  {stages[r.stage]}
                </text>
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function Radar({ series: g, index }: { series: Series; index: number }) {
  const a = g.axes,
    before = g.points[g.baseline],
    after = g.points[index];
  if (!a.length)
    return (
      <div className={ui.hint}>此版本没有发布维度规则，可查看逐题对比。</div>
    );
  if (
    a.length < 3 ||
    a.length > 10 ||
    a.some(
      (d, i) =>
        d.high <= d.low ||
        before.dimensions[i] == null ||
        after.dimensions[i] == null,
    )
  )
    return (
      <div className={ui.hint}>
        绘图需要 3 至 10 个具有完整得分和有效范围的维度。请查看维度明细。
      </div>
    );
  const pos = (i: number, k: number) => [
    219 + Math.sin((i * 2 * Math.PI) / a.length) * 82 * k,
    115 - Math.cos((i * 2 * Math.PI) / a.length) * 82 * k,
  ];
  const ring = (k: number) => a.map((_, i) => pos(i, k).join(',')).join(' ');
  const shape = (values: (number | null)[]) =>
    a
      .map((d, i) =>
        pos(
          i,
          Math.min(
            1,
            Math.max(0, (Number(values[i]) - d.low) / (d.high - d.low)),
          ),
        ).join(','),
      )
      .join(' ');
  return (
    <svg
      viewBox="0 0 438 227"
      className={ui.radar}
      role="img"
      aria-label="各维度分值在理论范围内的位置，外圈表示高分"
    >
      {[1, 0.75, 0.5, 0.25].map((k) => (
        <polygon
          key={k}
          points={ring(k)}
          fill={k === 1 ? '#f6f9fb' : 'none'}
          stroke="#d4e1e8"
        />
      ))}
      {a.map((d, i) => {
        const [x, y] = pos(i, 1),
          [u, v] = pos(i, 1.19);
        return (
          <g key={d.label + String(i)}>
            <line x1={219} y1={115} x2={x} y2={y} stroke="#d4e1e8" />
            <text
              x={u}
              y={v + 4}
              textAnchor={
                Math.abs(u - 219) < 2 ? 'middle' : u > 219 ? 'start' : 'end'
              }
              fontSize="12"
              fill="#435970"
            >
              <title>{d.label}</title>
              {d.label.length > 8 ? d.label.slice(0, 7) + '…' : d.label}
            </text>
          </g>
        );
      })}
      <polygon
        points={shape(before.dimensions)}
        fill="#477ed023"
        stroke="#527fcc"
        strokeWidth="2"
        strokeDasharray="4 3"
      />
      <polygon
        points={shape(after.dimensions)}
        fill="#10977d38"
        stroke="#087f72"
        strokeWidth="2.3"
      />
    </svg>
  );
}
