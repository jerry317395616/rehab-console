import { CalendarOutlined, ScheduleOutlined } from '@ant-design/icons';
import { ProCard, ProList } from '@ant-design/pro-components';
import { Alert, Button, Empty, Grid, Pagination, Result, Skeleton } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import PlanEditor from '../RosterPlans/PlanEditor';
import AgendaFilters, { type AgendaQuery } from './AgendaFilters';
import styles from './agenda.module.css';
import ChangeModal from './ChangeModal';
import DetailDrawer from './DetailDrawer';
import ShiftEntry from './ShiftEntry';
import SlotCalendar, { iso } from './SlotCalendar';
import {
  type Action,
  api,
  errorMessage,
  type Options,
  type Row,
} from './service';

type ShiftPage = { data: Row[]; total: number };

function SlotAgenda({
  options,
  initialDay,
  initialKeyword,
}: {
  options: Options;
  initialDay?: string;
  initialKeyword?: string;
}) {
  const today = options.site_today || options.starts_on;
  const compact = !Grid.useBreakpoint().md;
  const validDay =
    initialDay &&
    dayjs(initialDay).isValid() &&
    dayjs(initialDay).format(iso) === initialDay
      ? initialDay
      : undefined;
  const [query, setQuery] = useState<AgendaQuery>(() => ({
    starts_on: validDay || options.starts_on,
    ends_on: validDay || options.ends_on,
    keyword: initialKeyword?.trim() || undefined,
  }));
  const [page, setPage] = useState(1),
    [pageSize, setPageSize] = useState(20),
    [version, setVersion] = useState(0);
  const [result, setResult] = useState<ShiftPage>({ data: [], total: 0 });
  const [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [detail, setDetail] = useState<string>(),
    [plan, setPlan] = useState<string>(),
    [change, setChange] = useState<{ row: Row; action: Action }>();
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    api<ShiftPage>('get_slots', {
      ...query,
      current: page,
      page_size: pageSize,
    })
      .then((value) => {
        if (!current) return;
        const last = Math.max(1, Math.ceil(value.total / pageSize));
        if (page > last) {
          setPage(last);
          return;
        }
        setResult(value);
      })
      .catch((reason) => {
        if (current) {
          setError(errorMessage(reason));
          setResult({ data: [], total: 0 });
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [query, page, pageSize, version]);
  function filter(v: AgendaQuery) {
    setPage(1);
    setQuery(v);
  }
  function refresh() {
    setVersion((n) => n + 1);
  }
  const { starts_on, ends_on, ...filters } = query;
  const canReset =
    starts_on !== options.starts_on ||
    ends_on !== options.ends_on ||
    Object.values(filters).some(Boolean);
  return (
    <div className={styles.workspace}>
      <SlotCalendar
        period={query}
        today={today}
        timezone={options.site_timezone}
        onChange={(p) => filter({ ...query, ...p })}
      />
      <ProCard className={styles.board} styles={{ body: { padding: 0 } }}>
        <header className={styles.boardHead}>
          <div className={styles.boardTitle}>
            <ScheduleOutlined />
            <h2>人员班次</h2>
            {!loading && !error && <span>{result.total} 条</span>}
          </div>
          <AgendaFilters
            query={query}
            options={options}
            onChange={filter}
            onReload={refresh}
          />
        </header>
        {error ? (
          <Alert
            type="error"
            showIcon
            title="班次查询失败"
            description={error}
            action={<Button onClick={refresh}>重试</Button>}
          />
        ) : loading ? (
          <div className={styles.loading}>
            <Skeleton active paragraph={{ rows: 4 }} />
          </div>
        ) : result.data.length ? (
          <>
            <div aria-hidden="true" className={styles.columns}>
              <span>日期</span>
              <span>时段 / 类型</span>
              <span>人员 / 科室</span>
              <span>可安排项目 / 来源计划</span>
              <span>班次状态</span>
              <span>操作</span>
            </div>
            <section aria-label="人员班次列表" className={styles.list}>
              <ProList<Row>
                rowKey="name"
                search={false}
                options={false}
                toolBarRender={false}
                cardProps={false}
                pagination={false}
                dataSource={result.data}
                itemRender={(row, i) => (
                  <ShiftEntry
                    row={row}
                    today={today}
                    firstForDate={
                      result.data[i - 1]?.work_date !== row.work_date
                    }
                    onOpen={() => setDetail(row.name)}
                    onChange={(action) => setChange({ row, action })}
                  />
                )}
              />
            </section>
            <footer className={styles.pagination}>
              <Pagination
                current={page}
                pageSize={pageSize}
                total={result.total}
                size="small"
                simple={compact}
                showSizeChanger={!compact}
                showLessItems
                pageSizeOptions={[10, 20, 50, 100]}
                showTotal={(total) => `共 ${total} 条`}
                onChange={(next, size) => {
                  setPage(size === pageSize ? next : 1);
                  setPageSize(size);
                }}
              />
            </footer>
          </>
        ) : (
          <div className={styles.empty}>
            <CalendarOutlined />
            <Empty image={null} description="所选日期与条件下暂无班次" />
            {canReset && (
              <Button
                onClick={() =>
                  filter({
                    starts_on: options.starts_on,
                    ends_on: options.ends_on,
                  })
                }
              >
                查看本周全部班次
              </Button>
            )}
          </div>
        )}
      </ProCard>
      {detail && (
        <DetailDrawer
          name={detail}
          onClose={() => setDetail(undefined)}
          onOpenPlan={setPlan}
        />
      )}
      {plan && (
        <PlanEditor
          name={plan}
          readOnly
          options={options}
          onClose={() => setPlan(undefined)}
          onSaved={() => {}}
        />
      )}
      {change && (
        <ChangeModal
          {...change}
          timezone={options.site_timezone}
          onClose={() => setChange(undefined)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}

export default function RosterSlots({
  initialDay,
  initialKeyword,
}: {
  initialDay?: string;
  initialKeyword?: string;
}) {
  const [options, setOptions] = useState<Options>(),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setError('');
    api<Options>('get_options')
      .then((value) => {
        if (current) setOptions(value);
      })
      .catch((reason) => {
        if (current) setError(errorMessage(reason));
      });
    return () => {
      current = false;
    };
  }, [attempt]);
  if (!options)
    return error ? (
      <Result
        status="warning"
        title="无法加载排班明细管理"
        subTitle={error}
        extra={<Button onClick={() => setAttempt((n) => n + 1)}>重试</Button>}
      />
    ) : (
      <Skeleton active />
    );
  return (
    <SlotAgenda
      options={options}
      initialDay={initialDay}
      initialKeyword={initialKeyword}
    />
  );
}
