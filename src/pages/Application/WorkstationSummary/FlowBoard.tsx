import {
  ArrowRightOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Empty,
  Select,
  Skeleton,
  Switch,
  Tag,
  Tooltip,
} from 'antd';
import { useState } from 'react';
import type { WindowFilter } from './departmentModel';
import css from './flow.module.css';
import {
  type Block,
  type Daily,
  type FlowReport,
  keys,
  metric,
  type Stage,
  summarize,
  validFlow,
} from './flowModel';
import { useRead } from './useRead';

type Routes = Record<string, () => void>;
const unavailable = {
  restricted: ['权限受限', '请核对该环节的来源单据、字段与岗位权限。'],
  limit: ['超出范围', '记录较多，请缩短统计周期后重新查询。'],
  unverified: [
    '待核实',
    '关联资料或状态无法核实，请在原业务工作站核对后刷新。',
  ],
};
function status(k: Stage, part: Block) {
  if (part.state !== 'ok')
    return { label: unavailable[part.state][0], tone: 'quiet' };
  const figures = summarize(k, part.data);
  return figures.check
    ? { label: figures.check + ' 待核对', tone: 'check' }
    : figures.total
      ? { label: figures.total + ' ' + metric(k).unit, tone: 'done' }
      : { label: '无记录', tone: 'quiet' };
}

function Breakdown({
  stage,
  rows,
  routes,
}: {
  stage: Stage;
  rows: Daily[];
  routes?: Routes;
}) {
  const [active, choose] = useState<number>();
  const spec = metric(stage);
  const total = summarize(stage, rows);
  const daily = rows.map((r) => summarize(stage, [r]));
  const peak = Math.max(1, ...daily.map((p) => p.total));
  if (!total.total)
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="所选期间暂无可见记录"
      />
    );
  const display = active === undefined ? total : daily[active];
  const actions = spec.buckets.some(
    ([code, , , key]) => key && display.counts[code] && routes?.[key],
  );
  return (
    <>
      <div className={css.totals}>
        <div>
          <small>期间合计</small>
          <strong>
            {total.total} <small>{spec.unit}</small>
          </strong>
        </div>
        <div>
          <small>
            <CheckCircleOutlined /> 已核实
          </small>
          <strong>{total.done}</strong>
        </div>
        <div data-hot={total.check > 0}>
          <small>
            <ExclamationCircleOutlined /> 待核对
          </small>
          <strong>{total.check}</strong>
        </div>
        {spec.buckets.some((b) => b[2] === 'other') && (
          <div>
            <small>其他</small>
            <strong>{total.other}</strong>
          </div>
        )}
      </div>
      <fieldset className={css.trend} aria-label="每日分布">
        {rows.map((row, i) => {
          const d = daily[i];
          const label =
            row.date +
            '，共 ' +
            d.total +
            '，已核实 ' +
            d.done +
            '，待核对 ' +
            d.check +
            '，其他 ' +
            d.other;
          return (
            <Tooltip key={row.date} title={label}>
              <button
                type="button"
                aria-label={label}
                aria-pressed={active === i}
                onClick={() => choose(i === active ? undefined : i)}
              >
                {(['check', 'other', 'done'] as const).map((state) => (
                  <span
                    key={state}
                    data-tone={state}
                    style={{ height: (100 * d[state]) / peak + '%' }}
                  />
                ))}
              </button>
            </Tooltip>
          );
        })}
      </fieldset>
      <div className={css.axis}>
        <span>{rows[0].date.slice(5)}</span>
        <span>选择日期查看明细</span>
        <span>{rows.at(-1)?.date.slice(5)}</span>
      </div>
      <div className={css.subhead}>
        <strong>
          {active === undefined ? '期间分布' : rows[active].date + ' 分布'}
        </strong>
        {active !== undefined && (
          <Button type="link" size="small" onClick={() => choose(undefined)}>
            查看全期
          </Button>
        )}
      </div>
      {spec.buckets.map(([code, label, state, route]) => {
        const n = display.counts[code];
        return (
          <div key={code} className={css.row}>
            <span data-tone={state}>{label}</span>
            <b>{n}</b>
            {route && routes?.[route] && n > 0 && (
              <Button
                type="link"
                size="small"
                onClick={routes[route]}
                aria-label={'打开' + label + '工作入口'}
              >
                前往 <ArrowRightOutlined aria-hidden />
              </Button>
            )}
          </div>
        );
      })}
      {actions && (
        <p>前往当前岗位的工作列表，日期和范围按目标页面的默认条件显示。</p>
      )}
      <div className={css.guide}>
        <strong>核对建议</strong>
        <div>{spec.action}</div>
      </div>
    </>
  );
}

function Content({ data, routes }: { data: FlowReport; routes?: Routes }) {
  const stages = data.stages;
  const flagged = keys.filter(
    (k) => stages[k].state === 'ok' && summarize(k, stages[k].data).check > 0,
  );
  const unavailableCount = keys.filter((k) => stages[k].state !== 'ok').length;
  const [only, filter] = useState(false);
  const [chosen, select] = useState<Stage>(
    flagged[0] ?? keys.find((k) => stages[k].state === 'ok') ?? keys[0],
  );
  const options = only ? flagged : keys;
  const current = options.includes(chosen) ? chosen : options[0];
  const spec = metric(current);
  const part = stages[current];
  return (
    <section className={css.flow} aria-label="全流程质控看板">
      <div className={css.scope}>
        <span>
          {data.company} · {data.department}
        </span>
        <span>
          {data.start} 至 {data.end}
        </span>
      </div>
      <div className={css.top}>
        <div>
          <strong>{flagged.length} 项待核对</strong>
          <span>
            共 {keys.length} 项 · {unavailableCount} 项不可统计
          </span>
        </div>
        <span>
          只看待核对{' '}
          <Switch
            size="small"
            aria-label="只看待核对"
            disabled={!flagged.length}
            checked={only}
            onChange={(v) => {
              if (v && !flagged.includes(chosen)) select(flagged[0]);
              filter(v);
            }}
          />
        </span>
      </div>
      <div className={css.layout}>
        <nav className={css.stages} aria-label="业务环节">
          {options.map((k) => {
            const s = status(k, stages[k]);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={current === k}
                onClick={() => select(k)}
              >
                <span>{metric(k).title}</span>
                <small data-tone={s.tone}>{s.label}</small>
              </button>
            );
          })}
        </nav>
        <Select<Stage>
          className={css.picker}
          aria-label="选择业务环节"
          value={current}
          onChange={select}
          options={options.map((k) => ({
            label: metric(k).title + ' · ' + status(k, stages[k]).label,
            value: k,
          }))}
        />
        <ProCard variant="outlined" className={css.details} key={current}>
          <div className={css.subhead}>
            <h3>{spec.title}</h3>
            <Tag>{spec.period}</Tag>
          </div>
          {part.state === 'ok' ? (
            <Breakdown stage={current} rows={part.data} routes={routes} />
          ) : (
            <Alert
              type="info"
              showIcon
              title={unavailable[part.state][0]}
              description={unavailable[part.state][1]}
            />
          )}
          <p>{spec.hint}</p>
        </ProCard>
      </div>
      <p>
        各环节按各自的业务日期和当前状态统计，仅含有权查看的来源。待核对项供工作提醒，不能直接判定为质量问题。不同环节的数量不可相加。
      </p>
      <small>
        <ClockCircleOutlined /> 更新于 {data.as_of} · {data.timezone}
      </small>
    </section>
  );
}
export default function FlowBoard({
  filter,
  zone,
  routes,
}: {
  filter: WindowFilter;
  zone: string;
  routes?: Routes;
}) {
  const { state, retry } = useRead<FlowReport>(
    'department_quality.get_flow',
    filter,
  );
  if (state === 'loading') return <Skeleton active />;
  if (state === 'expired') return null;
  if (typeof state !== 'object' || !validFlow(state, filter, zone))
    return (
      <Alert
        showIcon
        type="warning"
        title={
          state === 'denied'
            ? '当前账号无权查看全流程质控'
            : '暂时无法核对全流程数据'
        }
        description="请核对机构、科室及运营授权后重试。"
        action={<Button onClick={retry}>重新查询</Button>}
      />
    );
  return <Content data={state} routes={routes} />;
}
