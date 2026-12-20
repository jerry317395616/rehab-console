import {
  ArrowRightOutlined,
  AuditOutlined,
  FileTextOutlined,
  FundOutlined,
  PrinterOutlined,
  RadarChartOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Empty,
  Input,
  Select,
  Space,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import { useState } from 'react';
import {
  type Dataset,
  date,
  decisions,
  diff,
  directions,
  type Point,
  type Series,
  signed,
  stages,
} from './model';
import { Radar, TrendPlot } from './Plots';
import ui from './progress.module.css';

function value(p: Point, i: number) {
  const r = p.items[i];
  if (!r || r.value == null)
    return r?.state === 'Skipped' ? '已跳过' : '未作答';
  return (
    <>
      {r.value}
      {r.label && <small> · {r.label}</small>}
    </>
  );
}
export function Goals({ group: g }: { group: Series }) {
  const n = g.goals.filter((r) => r.outcome === 'Achieved').length,
    reviewed = g.goals.filter((r) => r.outcome).length;
  return g.goals.length ? (
    <>
      <p>
        已评价 {reviewed} 项，已达成 {n}{' '}
        项。仅显示以本组量表为基线的可见目标，达成情况由医师评价。
      </p>
      <table>
        <thead>
          <tr>
            <th>康复目标</th>
            <th>基线表现</th>
            <th>预期目标</th>
            <th>实际表现</th>
            <th>达成情况</th>
          </tr>
        </thead>
        <tbody>
          {g.goals.map((r) => (
            <tr key={r.name}>
              <td>
                {r.title}
                <small>　{r.due}</small>
              </td>
              <td>{r.observation}</td>
              <td>{r.target}</td>
              <td>{r.observed || '—'}</td>
              <td>{decisions[r.outcome || ''] || '待评价'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  ) : (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description="暂无以这组评估为基线的可见目标"
    />
  );
}
function Details({
  group: g,
  index,
  mode,
}: {
  group: Series;
  index: number;
  mode: string;
}) {
  const p = g.points[index],
    b = g.points[g.baseline];
  const [search, find] = useState('');
  if (mode === 'goals') return <Goals group={g} />;
  if (mode === 'source')
    return (
      <div className={ui.note}>
        <b>
          {p.name}　{stages[p.stage]}　{p.at || '时间未核实'}　{p.worker}
        </b>
        <p>评估结论　{p.conclusion || '—'}</p>
        <p>康复建议　{p.advice || '—'}</p>
      </div>
    );
  const item = mode === 'items';
  const labels = item ? g.items : g.axes.map((d) => d.label);
  const rows = labels
    .map((label, i) => ({ label, i }))
    .filter(
      (r) =>
        !item || r.label.toLowerCase().includes(search.trim().toLowerCase()),
    );
  return (
    <>
      {item && (
        <div className={ui.filter}>
          <Input.Search
            allowClear
            placeholder="筛选评估题目"
            aria-label="筛选评估题目"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <small>对比原始作答分，不按总分方向解释单题。</small>
        </div>
      )}
      {rows.length ? (
        <table>
          <thead>
            <tr>
              <th>{item ? '题目' : '评估维度'}</th>
              <th>基线 · {date(b)}</th>
              <th>所选 · {date(p)}</th>
              <th>分差</th>
              {!item && <th>理论范围</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, i }) => {
              const a = item ? b.items[i]?.value : b.dimensions[i],
                z = item ? p.items[i]?.value : p.dimensions[i];
              return (
                <tr key={label + String(i)}>
                  <td>
                    {item && i + 1 + '. '}
                    {label}
                  </td>
                  <td>{item ? value(b, i) : (a ?? '—')}</td>
                  <td>{item ? value(p, i) : (z ?? '—')}</td>
                  <td>
                    {p === b || index < g.baseline
                      ? '—'
                      : diff(a ?? null, z ?? null)}
                  </td>
                  {!item && (
                    <td>
                      {g.axes[i].low} 至 {g.axes[i].high}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={item ? '没有符合条件的题目' : '这个版本没有可展示的维度'}
        />
      )}
    </>
  );
}
export function Analysis({
  data: d,
  select,
  choice,
  preview,
  tab = 'dimensions',
  summary,
  busy = false,
}: {
  data: Dataset;
  select: (v: string) => void;
  choice: string;
  preview: (g: Series) => void;
  tab?: string;
  summary?: (g: Series) => void;
  busy?: boolean;
}) {
  const g = d.groups.find((r) => r.id === choice) || d.groups[0];
  return (
    <section className={ui.root}>
      <div className={ui.bar}>
        <div>
          <strong>{d.patient_name || d.patient}</strong>
          <span>患者编号 {d.patient}</span>
          <span>{d.company}</span>
          {d.episode && <span>疗程 {d.episode}</span>}
        </div>
        {g && (
          <Space wrap>
            {summary && (
              <Button
                disabled={busy}
                onClick={() => summary(g)}
                icon={<FileTextOutlined aria-hidden />}
              >
                引用至小结
              </Button>
            )}
            <Tooltip
              title={!g.printable ? '仅供查看，打印权限不足' : undefined}
            >
              <Button
                type="primary"
                loading={busy}
                onClick={() => preview(g)}
                icon={<PrinterOutlined aria-hidden />}
              >
                预览报告
              </Button>
            </Tooltip>
          </Space>
        )}
      </div>
      {d.notice && <Alert type="info" showIcon title={d.notice} />}
      {g ? (
        <div className={ui.layout}>
          <aside className={ui.side}>
            <div className={ui.picker}>
              <b>评估记录</b> <small>按就诊与可比范围分组</small>
            </div>
            <div className={ui.groups}>
              {d.groups.map((s, i) => (
                <button
                  type="button"
                  key={s.id}
                  aria-pressed={s === g}
                  disabled={busy}
                  onClick={() => select(s.id)}
                >
                  <strong>{s.title}</strong>
                  <span>{s.points.length} 次</span>
                  <small>
                    {s.visit.slice(3)} ·{' '}
                    {s.version ? 'V' + s.version : s.fingerprint.slice(0, 8)} ·
                    第 {i + 1} 组
                  </small>
                  <small>
                    {s.points.at(-1)?.at.slice(0, 10) || '时间未核实'}{' '}
                    {s.warning && ' · 单独展示'}
                  </small>
                </button>
              ))}
            </div>
          </aside>
          <AnalysisBody key={g.id} g={g} tab={tab} />
        </div>
      ) : (
        <div className={ui.blank}>
          <Empty
            description={
              d.episode
                ? '本疗程暂无可分析的已关联评估，请在「评估对照」核对。'
                : '暂无可分析的已归档评估。'
            }
          />
        </div>
      )}
    </section>
  );
}
function AnalysisBody({ g, tab }: { g: Series; tab: string }) {
  const [index, pick] = useState(g.points.length - 1);
  const [mode, show] = useState(
    tab === 'dimensions' && !g.axes.length ? 'items' : tab,
  );
  const first = g.points[g.baseline],
    last = g.points.at(-1) as Point;
  const goalCount = g.goals.filter((r) => r.outcome === 'Achieved').length;
  const latest = g.points.length > 1;
  return (
    <main className={ui.main}>
      <div className={ui.heading}>
        <div>
          <h2>{g.title}</h2>
          <Tag color="cyan">{directions[g.direction]}</Tag>
          <small>
            量表指纹 {g.fingerprint.slice(0, 10)} ·{' '}
            {g.episode || g.visit.slice(3)}
          </small>
        </div>
        <small>按评估次序排列 · 医院时间</small>
      </div>
      {g.warning && <Alert showIcon type="warning" title={g.warning} />}
      <div className={ui.metrics}>
        <div>
          <span>{first.stage === 'Initial' ? '初评基线' : '首次可见评分'}</span>
          <strong>{first.score}</strong> 分{' '}
          <small>{first.at?.slice(0, 10) || '时间未核实'}</small>
        </div>
        <div>
          <span>最近评估 · {stages[last.stage]}</span>
          <strong>{last.score}</strong> 分{' '}
          <small>{last.grade || last.at?.slice(0, 10)}</small>
        </div>
        <div>
          <span>最近评分较基线</span>
          <strong
            className={
              g.change === '下降'
                ? ui.down
                : g.change === '改善'
                  ? ui.up
                  : undefined
            }
          >
            {g.delta == null ? '—' : signed(g.delta)}
          </strong>{' '}
          {g.delta != null && '分'}{' '}
          <small>{g.change === '下降' ? '下降，请复核' : g.change}</small>
        </div>
        <button type="button" onClick={() => show('goals')}>
          <span>
            目标达成 <ArrowRightOutlined />
          </span>
          <strong>{g.goals.length ? goalCount : '—'}</strong> / {g.goals.length}{' '}
          项{' '}
          <small>
            {g.goals.length
              ? g.goals.filter((r) => !r.outcome).length + ' 项待评价'
              : '暂无关联目标'}
          </small>
        </button>
      </div>
      <div className={ui.charts}>
        <ProCard
          title={
            <>
              <FundOutlined /> 评分趋势
            </>
          }
          extra={<small>{g.points.length} 次评估</small>}
        >
          <TrendPlot series={g} index={index} select={pick} />
        </ProCard>
        <ProCard
          title={
            <>
              <RadarChartOutlined /> 维度对比
            </>
          }
          extra={
            <small>
              <i className={ui.blue} />
              基线　
              <i className={ui.green} />
              所选
            </small>
          }
        >
          <Radar series={g} index={index} />
          <small className={ui.caption}>
            外圈表示分值较高，具体含义请核对量表规则
          </small>
        </ProCard>
      </div>
      <div className={ui.details}>
        <div className={ui.selector}>
          <b>
            <AuditOutlined /> 评估明细
          </b>
          <Select
            aria-label="查看评估时间点"
            style={{ minWidth: 240 }}
            value={index}
            onChange={pick}
            options={g.points.map((p, i) => ({
              value: i,
              label:
                stages[p.stage] +
                ' · ' +
                (p.at?.slice(0, 16) || '时间未核实') +
                ' · ' +
                p.score +
                ' 分',
            }))}
          />
        </div>
        <div className={ui.line}>
          {g.points.map((p, i) => (
            <button
              key={p.name}
              type="button"
              aria-pressed={index === i}
              onClick={() => pick(i)}
            >
              <b>
                {stages[p.stage]} · {p.score} 分
              </b>
              <small>
                {date(p)}{' '}
                {i === g.baseline
                  ? '基线'
                  : i === g.points.length - 1 && latest
                    ? '最近'
                    : ''}
              </small>
            </button>
          ))}
        </div>
        <Tabs
          size="small"
          activeKey={mode}
          onChange={show}
          items={[
            { key: 'dimensions', label: '维度明细' },
            { key: 'items', label: '逐题对比' },
            { key: 'goals', label: '目标达成' },
            { key: 'source', label: '评估结论' },
          ]}
        />
        <div className={ui.table}>
          <Details group={g} index={index} mode={mode} />
        </div>
      </div>
    </main>
  );
}
