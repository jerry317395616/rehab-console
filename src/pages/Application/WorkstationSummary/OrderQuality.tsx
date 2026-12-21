import {
  DownOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Empty,
  Input,
  Pagination,
  Segmented,
  Select,
  Skeleton,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useState } from 'react';
import styles from './quality.module.css';
import {
  type Analysis,
  type Board,
  dispatchStatus,
  type Filter,
  type Order,
  orderStatus,
  rules,
  type Scope,
  type Signal,
  validBoard,
  validScope,
} from './qualityModel';
import { useRead } from './useRead';

type Navigate = { onDispatch: (key: 'dispatch' | 'returned') => void };
type Selection = 'all' | 'flagged' | Signal;
const optionsFor = (values: string[]) =>
  values.map((value) => ({ label: value, value }));

function Feedback({ state, retry }: { state: unknown; retry: () => void }) {
  if (state === 'expired') return null;
  if (state === 'loading')
    return <Skeleton active title={false} paragraph={{ rows: 5 }} />;
  const denied = state === 'denied';
  return (
    <Alert
      type="warning"
      showIcon
      title={denied ? '当前账号无法查看此范围的医嘱' : '暂时无法加载医嘱质控'}
      description={
        denied
          ? '请核对所属科室、分派权限和医嘅读取范围。'
          : '请检查网络或稍后重试。'
      }
      action={
        <Button onClick={retry} aria-label="重试医嘱质控">
          重试
        </Button>
      }
    />
  );
}

function Trends({
  analysis,
  select,
}: {
  analysis: Analysis;
  select: (field: 'start' | 'project', value: string) => void;
}) {
  const peak = Math.max(1, ...analysis.trend.map((t) => t.total));
  return (
    <details className={styles.trends}>
      <summary>
        开始日期分布与项目统计 <span>期前开始 {analysis.carry} 条</span>
        <DownOutlined />
      </summary>
      <div className={styles.figure}>
        <div className={styles.note}>
          按医嘱开始日分组，深色为当前待核对。选择日期或项目查看对应医嘱。
        </div>
        <div className={styles.bars}>
          {analysis.trend.map((t) => {
            const title =
              t.date + ' · ' + t.total + ' 条，其中 ' + t.flagged + ' 条待核对';
            return (
              <Tooltip key={t.date} title={title}>
                <button
                  type="button"
                  disabled={!t.total}
                  aria-label={title}
                  onClick={() => select('start', t.date)}
                >
                  <span style={{ height: Math.max(2, (t.total / peak) * 76) }}>
                    <i
                      style={{
                        height: t.total
                          ? (t.flagged / t.total) * 100 + '%'
                          : '0%',
                      }}
                    />
                  </span>
                </button>
              </Tooltip>
            );
          })}
        </div>
        <div className={styles.axis}>
          <span>{analysis.trend[0].date}</span>
          {analysis.trend.length > 1 && (
            <span>{analysis.trend.at(-1)?.date}</span>
          )}
        </div>
        <div className={styles.axis}>
          <strong>治疗项目</strong>
          <span>待核对 / 总数</span>
        </div>
        <div className={styles.projects}>
          {analysis.projects.map((p) => (
            <button
              type="button"
              key={p.project}
              onClick={() => select('project', p.project)}
            >
              <span>{p.project}</span>
              <b>
                {p.flagged} / {p.total}
              </b>
            </button>
          ))}
        </div>
      </div>
    </details>
  );
}

function Entry({ row, onDispatch }: { row: Order } & Navigate) {
  const stopped = row.stop === 'Stopped';
  const route = row.flags.includes('returned')
    ? 'returned'
    : row.flags.includes('unassigned')
      ? 'dispatch'
      : null;
  return (
    <details className={styles.row}>
      <summary>
        <div className={styles.identifier}>
          <strong>{row.project}</strong>
          <span>
            {row.name} · {row.department}
          </span>
        </div>
        <div className={styles.status}>
          {row.flags.length ? (
            <Tag color="orange">
              {rules[row.flags[0]][0]}
              {row.flags.length > 1 ? ' +' + (row.flags.length - 1) : ''}
            </Tag>
          ) : (
            <Tag>
              {stopped
                ? '已停止'
                : row.completed === row.planned
                  ? '已完成'
                  : '暂无提示'}
            </Tag>
          )}
          <span>
            完成 {row.completed ?? '—'} / {row.planned} 次
          </span>
        </div>
        <DownOutlined />
      </summary>
      <div className={styles.body}>
        <div className={styles.line}>
          <Typography.Text copyable>{row.name}</Typography.Text>
          <span>
            {stopped ? '已停止' : orderStatus[row.status]} ·{' '}
            {row.dispatch ? dispatchStatus[row.dispatch] : '无分派记录'}
          </span>
        </div>
        <div>
          有效期　{row.start} 至 {row.end ?? '待核对'}
        </div>
        <div>
          计划 {row.planned} 次　完成 {row.completed ?? '—'} 次　占用中{' '}
          {row.reserved ?? '—'} 次　剩余 {row.remaining ?? '—'} 次
        </div>
        {row.flags.map((code) => (
          <div key={code} className={styles.action}>
            <b>{rules[code][0]}</b>
            <span>{rules[code][1]}</span>
          </div>
        ))}
        {route && (
          <div className={styles.line}>
            <span>可复制医嘱号到分派队列查找</span>
            <Button
              size="small"
              type="primary"
              onClick={() => onDispatch(route)}
            >
              {route === 'returned' ? '前往退回待处理' : '前往治疗分派'}
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}

function Queue({
  data,
  onDispatch,
  initialSignal,
}: { data: Board; initialSignal?: Signal } & Navigate) {
  const flagged = data.rows.filter((r) => r.flags.length).length;
  const [selection, setSelection] = useState<Selection>(
    initialSignal ?? (flagged ? 'flagged' : 'all'),
  );
  const [term, setTerm] = useState('');
  const [drill, setDrill] = useState<{
    field: 'start' | 'project';
    value: string;
  }>();
  const [current, setCurrent] = useState(1);
  const match = term.trim().toLowerCase();
  const source = data.rows.filter(
    (r) =>
      (!drill || r[drill.field] === drill.value) &&
      [r.name, r.project].some((s) => s.toLowerCase().includes(match)),
  );
  const rows = source.filter(
    (r) =>
      selection === 'all' ||
      (selection === 'flagged' ? r.flags.length : r.flags.includes(selection)),
  );
  const choices = (Object.keys(rules) as Signal[])
    .map((code) => ({
      code,
      total: source.filter((r) => r.flags.includes(code)).length,
    }))
    .filter((s) => s.total || selection === s.code);
  const size = 8;
  function change(value: Selection) {
    setSelection(value);
    setCurrent(1);
  }
  return (
    <div className={styles.queue}>
      <div className={styles.note}>
        {data.start} 至 {data.end} ·
        与有效期有交集的已提交医嘱，含跨期医嘱。按当前状态核对，不含草稿和已取消医嘱。
      </div>
      <div className={styles.metrics}>
        <button
          type="button"
          aria-pressed={selection === 'flagged'}
          onClick={() => change('flagged')}
        >
          待核对<strong>{source.filter((r) => r.flags.length).length}</strong>
        </button>
        <button
          type="button"
          aria-pressed={selection === 'all'}
          onClick={() => change('all')}
        >
          全部医嘱<strong>{source.length}</strong>
        </button>
      </div>
      {data.analysis && data.rows.length > 0 && (
        <Trends
          analysis={data.analysis}
          select={(field, value) => {
            setDrill({ field, value });
            setTerm('');
            change('all');
          }}
        />
      )}
      {drill && (
        <div>
          <Tag
            color="cyan"
            closable
            onClose={() => {
              setDrill(undefined);
              change('all');
            }}
          >
            {drill.field === 'start' ? '开始日' : '治疗项目'} · {drill.value}
          </Tag>
        </div>
      )}
      <div className={styles.filters}>
        <Input
          prefix={<SearchOutlined />}
          aria-label="查找医嘱"
          allowClear
          placeholder="医嘱号或治疗项目"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setCurrent(1);
          }}
        />
        <Select
          aria-label="核对事项"
          value={selection}
          onChange={change}
          options={[
            { label: '全部医嘱', value: 'all' },
            { label: '全部待核对', value: 'flagged' },
            ...choices.map((s) => ({
              label: rules[s.code][0] + ' · ' + s.total,
              value: s.code,
            })),
          ]}
        />
      </div>
      {rows.length ? (
        <ProCard
          variant="outlined"
          styles={{ body: { padding: 0 } }}
          className={styles.rows}
        >
          {rows.slice((current - 1) * size, current * size).map((row) => (
            <Entry key={row.name} row={row} onDispatch={onDispatch} />
          ))}
        </ProCard>
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            data.rows.length ? '没有符合筛选条件的医嘱' : '当前范围暂无医嘱'
          }
        >
          {!!data.rows.length && (
            <Button
              onClick={() => {
                setTerm('');
                setDrill(undefined);
                change('all');
              }}
            >
              查看全部医嘱
            </Button>
          )}
        </Empty>
      )}
      <div className={styles.line}>
        <span>共 {rows.length} 条 · 同一医嘱只计一次</span>
        <Pagination
          size="small"
          current={current}
          total={rows.length}
          pageSize={size}
          hideOnSinglePage
          showSizeChanger={false}
          onChange={setCurrent}
        />
      </div>
      <div className={styles.note}>
        更新于 {data.as_of} · {data.timezone}
        。仅供核对，办理变更请进入对应工作台。
      </div>
    </div>
  );
}

export function Results({
  filter,
  onDispatch,
  initialSignal,
}: { filter: Filter; initialSignal?: Signal } & Navigate) {
  const { state, retry } = useRead<Board | { limit_exceeded: true }>(
    'order_quality.get_board',
    filter,
  );
  if (typeof state === 'object' && 'limit_exceeded' in state)
    return (
      <Alert
        type="info"
        showIcon
        title="查询范围超过 200 条"
        description="请缩短日期范围或选择具体科室、治疗项目后再查。"
      />
    );
  return typeof state === 'object' && validBoard(state, filter) ? (
    <Queue data={state} onDispatch={onDispatch} initialSignal={initialSignal} />
  ) : (
    <Feedback state={state} retry={retry} />
  );
}

function Filters({ scope, onDispatch }: { scope: Scope } & Navigate) {
  const [filter, update] = useState<Filter>({
    company: scope.companies[0],
    department: scope.pinned ? scope.departments[0] : '',
    project: '',
    days: 7,
  });
  const [version, refresh] = useState(0);
  const { company, department, project, days } = filter;
  return (
    <>
      <div className={styles.filters}>
        {scope.pinned ? (
          <strong>
            {company} · {department}
          </strong>
        ) : (
          <>
            <Select
              aria-label="选择机构"
              showSearch
              value={company}
              options={optionsFor(scope.companies)}
              onChange={(company) =>
                update({ ...filter, company, department: '', project: '' })
              }
            />
            <Select
              aria-label="选择科室"
              showSearch
              allowClear
              placeholder="全部授权科室"
              value={department || undefined}
              options={optionsFor(scope.departments)}
              onChange={(value) =>
                update({ ...filter, department: value || '' })
              }
            />
          </>
        )}
        <Select
          aria-label="选择治疗项目"
          showSearch
          allowClear
          placeholder="全部治疗项目"
          value={project || undefined}
          options={optionsFor(scope.projects)}
          onChange={(value) => update({ ...filter, project: value || '' })}
        />
      </div>
      <div className={styles.line}>
        <Segmented
          value={days}
          options={[1, 7, 14, 30].map((value) => ({
            value,
            label: value === 1 ? '今天' : '近' + value + '天',
          }))}
          onChange={(days) => update({ ...filter, days })}
        />
        <Button
          aria-label="刷新医嘱质控"
          icon={<ReloadOutlined />}
          onClick={() => refresh((v) => v + 1)}
        />
      </div>
      <Results
        key={JSON.stringify([filter, version])}
        filter={filter}
        onDispatch={onDispatch}
      />
    </>
  );
}

export default function OrderQuality({ onDispatch }: Navigate) {
  const { state, retry } = useRead<Scope>('order_quality.options');
  return (
    <section aria-label="医嘱质控" className={styles.quality}>
      {typeof state !== 'object' || !validScope(state) ? (
        <Feedback state={state} retry={retry} />
      ) : state.companies.length ? (
        <Filters scope={state} onDispatch={onDispatch} />
      ) : (
        <Empty description="当前账号没有可查看的机构" />
      )}
    </section>
  );
}
