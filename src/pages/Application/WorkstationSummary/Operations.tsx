import {
  CalendarOutlined,
  LeftOutlined,
  ReloadOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { ProCard, StatisticCard } from '@ant-design/pro-components';
import { Alert, Button, Empty, Segmented, Select, Skeleton } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import DepartmentBoard from './DepartmentBoard';
import type { OnDispatch } from './departmentModel';
import FlowBoard from './FlowBoard';
import styles from './operations.module.css';
import { type State, useRead } from './useRead';

type Options = {
  can_review_department?: boolean;
  companies: string[];
  departments: string[];
  today: string;
  timezone: string;
};
type Filter = { company: string; department: string; days: 7 | 14 | 30 };
type Report = {
  company: string;
  department: string;
  start: string;
  end: string;
  as_of: string;
  timezone: string;
  patients: number;
  encounters: number;
  executions: number;
  outpatient: number;
  inpatient: number;
  trend: { date: string; count: number }[];
};

const text = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0;
const date = (value: string) =>
  text(value) && dayjs(value).format('YYYY-MM-DD') === value;
const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
function validOptions(data: Options) {
  return (
    Array.isArray(data?.companies) &&
    data.companies.every(text) &&
    Array.isArray(data.departments) &&
    data.departments.every(text) &&
    text(data.timezone) &&
    date(data.today)
  );
}

function validReport(data: Report, filter: Filter, options: Options) {
  // A department lead can request the authorized scope and get their own department back.
  return (
    data?.company === filter.company &&
    (data.department === filter.department ||
      (!filter.department && options.departments.includes(data.department))) &&
    text(data.timezone) &&
    text(data.as_of) &&
    date(data.start) &&
    date(data.end) &&
    [
      data.patients,
      data.encounters,
      data.executions,
      data.outpatient,
      data.inpatient,
    ].every(count) &&
    data.patients <= data.encounters &&
    data.encounters <= data.executions &&
    data.outpatient + data.inpatient === data.executions &&
    Array.isArray(data.trend) &&
    data.trend.length === filter.days &&
    data.trend.every(
      (point, i) =>
        count(point?.count) &&
        dayjs(data.start).add(i, 'day').format('YYYY-MM-DD') === point.date,
    ) &&
    data.trend.at(-1)?.date === data.end &&
    data.trend.reduce((total, point) => total + point.count, 0) ===
      data.executions
  );
}

function Feedback({
  state,
  retry,
}: {
  state: State<Report | Options>;
  retry: () => void;
}) {
  if (state === 'expired') return null;
  if (state === 'loading')
    return <Skeleton active title={false} paragraph={{ rows: 4 }} />;
  const denied = state === 'denied';
  return (
    <Alert
      type="warning"
      showIcon
      title={
        denied ? '当前账号无法查看此范围的运营统计' : '暂时无法加载运营统计'
      }
      description={
        denied
          ? '请核对当前岗位的机构、科室及运营统计授权。'
          : '请检查网络或稍后重试。'
      }
      action={
        <Button onClick={retry} aria-label="重试运营统计">
          重试
        </Button>
      }
    />
  );
}

function DailyTrend({ trend }: { trend: Report['trend'] }) {
  const last = trend.length - 1;
  const [day, setDay] = useState(last);
  const peak = Math.max(...trend.map((row) => row.count));
  const current = trend[day];
  const label = `${current.date} · ${current.count.toLocaleString('zh-CN')} 次`;
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.caption}>
        <strong>每日治疗次数</strong>
        <div className={styles.step}>
          <Button
            type="text"
            size="small"
            aria-label="前一天"
            icon={<LeftOutlined />}
            onClick={() => setDay(day - 1)}
            disabled={day === 0}
          />
          <span aria-live="polite">{label}</span>
          <Button
            type="text"
            size="small"
            aria-label="后一天"
            icon={<RightOutlined />}
            onClick={() => setDay(day + 1)}
            disabled={day === last}
          />
        </div>
      </figcaption>
      <div className={styles.bars}>
        {trend.map(({ date, count }, i) => (
          <span
            key={date}
            aria-hidden="true"
            className={i === day ? styles.current : undefined}
          >
            <i style={{ height: `${(count / peak) * 100}%` }} />
          </span>
        ))}
        <input
          type="range"
          aria-label="查看每日治疗次数"
          aria-valuetext={label}
          min={0}
          max={last}
          value={day}
          onChange={(event) => setDay(event.currentTarget.valueAsNumber)}
        />
      </div>
      <div aria-hidden="true" className={styles.axis}>
        <span>{trend[0].date.slice(5)}</span>
        <span>单日最高 {peak.toLocaleString('zh-CN')} 次</span>
        <span>{trend[last].date.slice(5)}</span>
      </div>
    </figure>
  );
}

function Figures({ data }: { data: Report }) {
  return (
    <>
      <div className={styles.scope}>
        <span>
          <CalendarOutlined aria-hidden="true" /> {data.start} 至 {data.end}
        </span>
        <span>
          {data.company} · {data.department || '授权科室'}
        </span>
      </div>
      <div className={styles.metrics}>
        {(
          [
            ['治疗人数', data.patients, '人'],
            ['就诊次数', data.encounters, '次'],
            ['治疗次数', data.executions, '次'],
          ] as const
        ).map(([title, value, suffix]) => (
          <StatisticCard
            key={title}
            size="small"
            statistic={{ title, value, suffix }}
          />
        ))}
      </div>
      {data.executions > 0 ? (
        <ProCard
          variant="borderless"
          className={styles.breakdown}
          styles={{ body: { padding: 0 } }}
        >
          <DailyTrend trend={data.trend} />
          <section className={styles.settings} aria-label="治疗场景分布">
            <strong>治疗场景分布</strong>
            <div className={styles.composition} aria-hidden="true">
              <div
                style={{
                  width: `${(data.outpatient / data.executions) * 100}%`,
                }}
              />
            </div>
            <div className={styles.legend}>
              <span>
                门诊 <b>{data.outpatient.toLocaleString('zh-CN')}</b> 次
              </span>
              <span>
                住院 <b>{data.inpatient.toLocaleString('zh-CN')}</b> 次
              </span>
            </div>
          </section>
        </ProCard>
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="所选范围内暂无已完成的治疗"
        />
      )}
      <div className={styles.notes}>
        <span>
          按实际治疗结束日统计。患者和就诊分别去重，门诊与住院按治疗次数统计。
        </span>
        <span>
          更新于 {data.as_of} · {data.timezone}
        </span>
      </div>
    </>
  );
}

function Results({ filter, options }: { filter: Filter; options: Options }) {
  const { state, retry } = useRead<Report>(
    'workstation_summary.get_operations',
    filter,
  );
  if (typeof state !== 'object' || !validReport(state, filter, options))
    return <Feedback state={state} retry={retry} />;
  return <Figures data={state} />;
}

const choices = (names: string[]) =>
  names.map((name) => ({ label: name, value: name }));
type Props = { onDispatch?: OnDispatch; routes?: Record<string, () => void> };
function Dashboard({
  options,
  onDispatch,
  routes,
}: { options: Options } & Props) {
  const [view, setView] = useState<'overview' | 'quality' | 'flow'>('overview');
  const review = view !== 'overview';
  const single = options.departments.length === 1 ? options.departments[0] : '';
  const [filter, setFilter] = useState<Filter>({
    company: options.companies.length === 1 ? options.companies[0] : '',
    department: '',
    days: 7,
  });
  const [revision, setRevision] = useState(0);
  const { company, department, days } = filter;
  return (
    <>
      {options.can_review_department === true && (
        <Segmented<typeof view>
          className={styles.sections}
          value={view}
          options={[
            { label: '治疗概览', value: 'overview' },
            { label: '科室质控', value: 'quality' },
            { label: '全流程质控', value: 'flow' },
          ]}
          onChange={(v) => {
            setView(v);
            if (v !== 'overview' && !department && single)
              setFilter({ ...filter, department: single });
          }}
        />
      )}
      <div className={styles.filters}>
        <Select
          aria-label="统计机构"
          showSearch
          placeholder="请选择机构"
          options={choices(options.companies)}
          value={company || undefined}
          onChange={(value) =>
            setFilter({
              ...filter,
              company: value,
              department: review ? single : '',
            })
          }
        />
        <Select
          aria-label="统计科室"
          showSearch
          allowClear={!review}
          placeholder={review ? '请选择科室' : '全部授权科室'}
          disabled={!company || !options.departments.length}
          options={choices(options.departments)}
          value={department || undefined}
          onChange={(value) =>
            setFilter({ ...filter, department: value || '' })
          }
        />
        <Segmented<Filter['days']>
          block
          options={([7, 14, 30] as const).map((value) => ({
            label: `近${value}天`,
            value,
          }))}
          value={days}
          onChange={(value) => setFilter({ ...filter, days: value })}
        />
        <Button
          icon={<ReloadOutlined />}
          aria-label="刷新运营看板"
          disabled={!company}
          onClick={() => setRevision((v) => v + 1)}
        />
      </div>
      {company && review ? (
        department ? (
          view === 'flow' ? (
            <FlowBoard
              key={JSON.stringify([company, department, days, revision])}
              filter={filter}
              zone={options.timezone}
              routes={routes}
            />
          ) : (
            <DepartmentBoard
              key={JSON.stringify([company, department, days, revision])}
              filter={filter}
              zone={options.timezone}
              onDispatch={onDispatch}
            />
          )
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="请选择一个授权科室查看质控指标"
          />
        )
      ) : company ? (
        <Results
          key={JSON.stringify([company, department, days, revision])}
          filter={filter}
          options={options}
        />
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={`请选择统计机构 · ${options.today} · ${options.timezone}`}
        />
      )}
    </>
  );
}

export default function Operations({ onDispatch, routes }: Props) {
  const { state, retry } = useRead<Options>(
    'workstation_summary.operations_options',
  );
  return (
    <section aria-label="运营看板" className={styles.operations}>
      {typeof state !== 'object' || !validOptions(state) ? (
        <Feedback state={state} retry={retry} />
      ) : state.companies.length ? (
        <Dashboard options={state} onDispatch={onDispatch} routes={routes} />
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="暂无可查看的机构，请联系管理员核对机构授权。"
        >
          <Button onClick={retry}>重新加载机构</Button>
        </Empty>
      )}
    </section>
  );
}
