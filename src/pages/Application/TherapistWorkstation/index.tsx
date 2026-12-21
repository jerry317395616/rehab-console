import {
  ClockCircleOutlined,
  LeftOutlined,
  ReloadOutlined,
  RightOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { ProCard, type ProColumns, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Badge,
  Button,
  DatePicker,
  Empty,
  Grid,
  Input,
  Select,
  Space,
  Spin,
  Tabs,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import PlanConsult from '../DoctorWorkstation/PlanConsult';
import panel from '../QueueWorkspace.module.css';
import { load, type Options, phases, type TaskRow } from './service';
import TaskDrawer from './TaskDrawer';
import styles from './Workstation.module.css';

type Query = {
  date: string;
  scope: Options['scope'];
  tab: string;
  keyword: string;
  current: number;
  page_size: number;
};
type Page = {
  data: TaskRow[];
  total: number;
  success: boolean;
  counts?: Record<string, number>;
  now?: string;
};
const tabs = [
  { key: '', label: '全部' },
  { key: 'Attention', label: '待关注' },
  ...Object.entries(phases).map(([key, value]) => ({ key, label: value.text })),
];
const statuses = {
  Default: 'default',
  Success: 'success',
  Processing: 'processing',
  Warning: 'warning',
  Error: 'error',
} as const;

function time(row: TaskRow) {
  return `${row.starts_at.slice(11, 16)}–${row.ends_at.slice(11, 16)}`;
}

function phase(row: TaskRow) {
  const value = phases[row.phase];
  return (
    <Badge
      status={value ? statuses[value.status] : 'default'}
      text={value?.text || row.phase}
    />
  );
}

function attention(row: TaskRow) {
  const notes = [
    ...new Set(
      [
        row.flag,
        row.arrival?.reason,
        row.execution?.order_ready === false && row.execution.reason,
        row.phase === 'Claim' && row.claim_notice,
      ].filter(Boolean),
    ),
  ];
  if (!notes.length) return null;
  if (row.attention === false && notes.length === 1 && row.flag)
    return <small>{row.flag}</small>;
  return (
    <div className={styles.cell}>
      {notes.map(
        (note) =>
          note && (
            <span key={note} className={styles.reason}>
              {note}
            </span>
          ),
      )}
    </div>
  );
}

function Timing({ row }: { row: TaskRow }) {
  if (row.actual_start)
    return (
      <small>
        实际 {row.actual_start.slice(11, 16)}–
        {row.actual_end?.slice(11, 16) || '进行中'}
      </small>
    );
  if (!row.arrival?.queue_number) return null;
  return (
    <small>
      {row.arrival.label} · {row.arrival.queue_number}
    </small>
  );
}

export default function TherapistWorkstation({
  initialTask,
  initialDate,
  initialTab,
}: {
  initialTask?: string;
  initialDate?: string;
  initialTab?: string;
}) {
  const screens = Grid.useBreakpoint();
  const mobile = !screens.md;
  const compact = !screens.lg;
  const [options, setOptions] = useState<Options>();
  const [query, setQuery] = useState<Query>();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(initialTask);
  const [setupError, setSetupError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    query: Query;
    page?: Page;
    error?: string;
  }>();

  useEffect(() => {
    let active = true;
    setSetupError(undefined);
    setQuery(undefined);
    setOptions(undefined);
    load<Options>('options')
      .then((value) => {
        if (!active) return;
        setOptions(value);
        setSearch('');
        setQuery({
          scope: value.scope,
          date:
            initialDate &&
            dayjs(initialDate).format('YYYY-MM-DD') === initialDate
              ? initialDate
              : value.date,
          tab:
            initialTab && tabs.some((t) => t.key === initialTab)
              ? initialTab
              : '',
          keyword: '',
          current: 1,
          page_size: 20,
        });
      })
      .catch((reason) => {
        if (active) setSetupError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [attempt, initialDate, initialTab]);

  useEffect(() => {
    if (!query) return;
    let active = true;
    load<Page>('queue', query)
      .then((page) => {
        if (!active) return;
        if (!page.success) throw new Error('Queue unavailable');
        if (!page.data.length && query.current > 1) {
          const last = Math.max(1, Math.ceil(page.total / query.page_size));
          if (last < query.current) {
            setQuery({ ...query, current: last });
            return;
          }
        }
        setResult({ query, page });
      })
      .catch((reason) => {
        if (active) setResult({ query, error: errorMessage(reason) });
      });
    return () => {
      active = false;
    };
  }, [query]);

  if (!options || !query) {
    return setupError ? (
      <Alert
        type="error"
        showIcon
        title={setupError}
        action={
          <Button
            size="small"
            onClick={() => setAttempt((previous) => previous + 1)}
          >
            重试
          </Button>
        }
      />
    ) : (
      <Spin />
    );
  }

  const current = result?.query === query ? result : undefined;
  const refresh = () => setQuery((previous) => previous && { ...previous });
  const filter = (next: Partial<Query>) => {
    const keyword = next.keyword ?? search.trim();
    setSearch(keyword);
    setQuery({ ...query, ...next, keyword, current: 1 });
  };
  const jumpDay = (offset: number) =>
    filter({ date: dayjs(query.date).add(offset, 'day').format('YYYY-MM-DD') });
  const action = (row: TaskRow) => (
    <Button type="link" size="small" onClick={() => setSelected(row.name)}>
      {row.phase === 'Completed'
        ? '查看回执'
        : row.phase === 'Exception'
          ? '查看情况'
          : row.phase === 'Running'
            ? '执行记录'
            : row.phase === 'Review'
              ? '核对记录'
              : '打开任务'}
    </Button>
  );
  const columns: ProColumns<TaskRow>[] = mobile
    ? [
        {
          title: '治疗任务',
          key: 'task',
          render: (_, row) => (
            <div className={styles.cell}>
              <div className={styles.line}>
                <strong>{row.patient_name}</strong>
                {phase(row)}
              </div>
              <span>{row.therapy_type}</span>
              <span>
                {time(row)} · {row.assigned_to_name}
              </span>
              <Timing row={row} />
              {attention(row)}
              <div className={styles.line}>
                <small>{row.rehab_order}</small>
                {action(row)}
              </div>
            </div>
          ),
        },
      ]
    : [
        {
          title: '患者 / 医嘱',
          dataIndex: 'patient_name',
          render: (_, row) => (
            <div className={styles.cell}>
              <strong>{row.patient_name}</strong>
              <small>{row.rehab_order}</small>
            </div>
          ),
        },
        {
          title: '治疗项目 / 责任治疗师',
          dataIndex: 'therapy_type',
          render: (_, row) => (
            <div className={styles.cell}>
              <span>{row.therapy_type}</span>
              <small>{row.assigned_to_name}</small>
              {compact && <small>{time(row)}</small>}
              {compact && <Timing row={row} />}
            </div>
          ),
        },
        {
          title: '预约时段',
          width: 174,
          hideInTable: compact,
          render: (_, row) => (
            <div className={styles.cell}>
              <span className={styles.time}>{time(row)}</span>
              <Timing row={row} />
            </div>
          ),
        },
        {
          title: compact ? '进度 / 待核对' : '任务进度',
          width: compact ? '30%' : 134,
          dataIndex: 'phase',
          render: (_, row) => (
            <div className={styles.cell}>
              {phase(row)}
              {compact && attention(row)}
            </div>
          ),
        },
        {
          title: '待核对事项',
          hideInTable: compact,
          render: (_, row) =>
            attention(row) || <span className={styles.muted}>—</span>,
        },
        {
          title: '操作',
          width: 94,
          valueType: 'option',
          render: (_, row) => action(row),
        },
      ];

  return (
    <section className={styles.workspace} aria-label="治疗师工作站">
      <Tabs
        className={styles.tabs}
        tabBarExtraContent={{
          left: (
            <div className={styles.heading}>
              <Space size={4}>
                <h1>治疗师工作站</h1>
                <PlanConsult compact={compact} />
              </Space>
              {compact && (
                <span className={styles.zone}>{options.timezone}</span>
              )}
            </div>
          ),
          right: !compact && (
            <span className={styles.zone}>
              <ClockCircleOutlined /> {current?.page?.now?.slice(11, 16)}{' '}
              {options.timezone}
            </span>
          ),
        }}
        activeKey={query.tab}
        onChange={(tab) => filter({ tab })}
        items={tabs.map(({ key, label }) => {
          const count = current?.page?.counts?.[key || 'all'];
          return {
            key,
            label: (
              <span className={styles.label}>
                {label}
                {count != null && (
                  <span
                    aria-hidden="true"
                    className={
                      key === 'Attention' && count
                        ? styles.alertCount
                        : styles.count
                    }
                  >
                    {count}
                  </span>
                )}
              </span>
            ),
          };
        })}
        tabBarGutter={compact ? 14 : 18}
      />
      <ProCard
        className={panel.workspacePanel}
        variant="outlined"
        styles={{ body: { padding: 0 } }}
      >
        <div className={styles.toolbar}>
          <div className={styles.dates}>
            <Space.Compact>
              <Button
                aria-label="前一天"
                title="前一天"
                icon={<LeftOutlined />}
                onClick={() => jumpDay(-1)}
              />
              <DatePicker
                aria-label="任务日期"
                variant="outlined"
                allowClear={false}
                value={dayjs(query.date)}
                onChange={(value) => {
                  if (value) filter({ date: value.format('YYYY-MM-DD') });
                }}
              />
              <Button
                aria-label="后一天"
                title="后一天"
                icon={<RightOutlined />}
                onClick={() => jumpDay(1)}
              />
            </Space.Compact>
            <Button
              aria-label="今天"
              onClick={() => filter({ date: options.date })}
            >
              今天
            </Button>
          </div>
          <Select
            className={styles.scope}
            variant="outlined"
            aria-label="责任范围"
            value={query.scope}
            onChange={(scope) => filter({ scope })}
            options={[
              { value: 'mine', label: '本人任务' },
              { value: 'visible', label: '权限内任务' },
            ]}
          />
          <form
            className={styles.search}
            onSubmit={(event) => {
              event.preventDefault();
              filter({ keyword: search.trim() });
            }}
          >
            <Input
              variant="outlined"
              type="search"
              aria-label="搜索治疗任务"
              placeholder="患者、项目或医嘱"
              maxLength={100}
              allowClear
              value={search}
              prefix={
                <Button
                  type="text"
                  size="small"
                  htmlType="submit"
                  aria-label="查询治疗任务"
                  icon={<SearchOutlined />}
                />
              }
              onChange={(event) => {
                setSearch(event.target.value);
                if (!event.target.value && query.keyword)
                  filter({ keyword: '' });
              }}
            />
          </form>
          <Button
            icon={<ReloadOutlined />}
            title="刷新任务队列"
            aria-label="刷新任务队列"
            onClick={refresh}
          />
        </div>
        {current?.error ? (
          <Alert
            type="error"
            showIcon
            title={current.error}
            action={
              <Button size="small" onClick={refresh}>
                重新查询
              </Button>
            }
          />
        ) : (
          <ProTable<TaskRow>
            rowClassName={(row) => (row.attention ? styles.needsCheck : '')}
            columns={columns}
            rowKey="name"
            loading={!current}
            dataSource={current?.page?.data ?? []}
            size="small"
            cardProps={{ styles: { body: { padding: 0 } } }}
            search={false}
            toolBarRender={false}
            scroll={{ y: '100%' }}
            tableLayout="fixed"
            showHeader={!mobile}
            pagination={{
              current: query.current,
              pageSize: query.page_size,
              total: current?.page?.total ?? 0,
              pageSizeOptions: [10, 20, 50],
              showLessItems: true,
              showSizeChanger: !mobile,
              simple: mobile,
              size: 'small',
              showTotal: (total) => `共 ${total} 条`,
              onChange: (page, size) =>
                setQuery({
                  ...query,
                  current: size === query.page_size ? page : 1,
                  page_size: size,
                }),
            }}
            locale={{
              emptyText: current ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="当前日期和筛选范围内暂无治疗任务"
                >
                  {(query.keyword || query.tab) && (
                    <Button onClick={() => filter({ keyword: '', tab: '' })}>
                      清除状态和关键词
                    </Button>
                  )}
                </Empty>
              ) : null,
            }}
          />
        )}
      </ProCard>
      {selected && (
        <TaskDrawer
          key={selected}
          name={selected}
          onClose={() => setSelected(undefined)}
          onChanged={refresh}
        />
      )}
    </section>
  );
}
