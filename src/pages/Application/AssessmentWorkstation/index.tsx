import {
  LeftOutlined,
  ReloadOutlined,
  RightOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { ProCard, type ProColumns, ProTable } from '@ant-design/pro-components';
import { Alert, Badge, Button, Empty, Grid, Input, Select, Tabs } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import panel from '../QueueWorkspace.module.css';
import styles from './queue.module.css';
import * as S from './service';
import TaskDrawer from './TaskDrawer';

const views = [
  { key: 'pending', label: '待处理' },
  { key: 'today', label: '今日到期' },
  { key: 'overdue', label: '已逾期' },
  { key: 'progress', label: '填写中' },
  { key: 'results', label: '已完成' },
  { key: 'all', label: '全部状态' },
];
const stages = [
  { value: '', label: '全部阶段' },
  ...Object.entries(S.stages).map(([value, label]) => ({ value, label })),
];
const initial: S.QueueFilters = {
  search: '',
  scope: 'mine',
  view: 'pending',
  page: 1,
};

function status(row: S.Task) {
  return (
    <Badge
      status={
        row.status === 'Completed'
          ? 'success'
          : row.status === 'In Progress'
            ? 'processing'
            : row.status === 'Assigned'
              ? 'warning'
              : 'default'
      }
      text={
        Object.hasOwn(S.statuses, row.status)
          ? S.statuses[row.status]
          : row.status
      }
    />
  );
}

export default function AssessmentWorkstation() {
  const screens = Grid.useBreakpoint();
  const mobile = !screens.md;
  const compact = !screens.lg;
  const [filters, setFilters] = useState(initial);
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{
    query: S.QueueFilters;
    page?: S.QueuePage;
    error?: string;
  }>();
  const [selected, open] = useState<S.Task>();

  useEffect(() => {
    let active = true;
    S.listTasks(filters)
      .then((page) => {
        if (!active) return;
        if (!S.validPage(page, filters.page)) {
          setResult({
            query: filters,
            error: '评估任务数据不完整，请重新查询。',
          });
          return;
        }
        if (!page.tasks.length && filters.page > 1) {
          setFilters({ ...filters, page: filters.page - 1 });
          return;
        }
        setResult({ query: filters, page });
      })
      .catch((reason) => {
        if (active) setResult({ query: filters, error: errorMessage(reason) });
      });
    return () => {
      active = false;
    };
  }, [filters]);

  const current = result?.query === filters ? result : undefined;
  const page = current?.page;
  const refresh = () => setFilters((previous) => ({ ...previous }));
  const filter = (change: Partial<S.QueueFilters>) => {
    const keyword = change.search ?? search.trim();
    setSearch(keyword);
    setFilters({ ...filters, ...change, search: keyword, page: 1 });
  };
  const filtered = Boolean(
    filters.search || filters.stage || filters.view !== 'pending',
  );
  const clear = () => filter({ search: '', stage: '', view: 'pending' });
  const action = (row: S.Task) => (
    <Button type="link" size="small" onClick={() => open(row)}>
      打开评估
    </Button>
  );
  const due = (row: S.Task) => (
    <span className={filters.view === 'overdue' ? styles.overdue : undefined}>
      {row.due_date || '未指定'}
    </span>
  );
  const stage = (row: S.Task) =>
    Object.hasOwn(S.stages, row.stage) ? S.stages[row.stage] : row.stage;

  const columns: ProColumns<S.Task>[] = mobile
    ? [
        {
          title: '评估任务',
          key: 'mobile-assessment',
          render: (_, row) => (
            <div className={styles.stack}>
              <div className={styles.line}>
                <strong>{row.patient_name || row.patient}</strong>
                {status(row)}
              </div>
              <small>
                {[row.patient_name && row.patient, row.department]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              <span>
                {row.assessment_template} · {stage(row)}
              </span>
              <span>
                截止 {due(row)} · {row.assigned_to || '未分配'}
              </span>
              <div className={styles.line}>
                <small>{row.name}</small>
                {action(row)}
              </div>
            </div>
          ),
        },
      ]
    : [
        {
          title: '患者 / 编号',
          dataIndex: 'patient_name',
          render: (_, row) => (
            <div className={styles.stack}>
              <Button
                className={styles.patient}
                type="link"
                size="small"
                onClick={() => open(row)}
              >
                {row.patient_name || row.patient}
              </Button>
              {row.patient_name && <small>{row.patient}</small>}
            </div>
          ),
        },
        {
          title: '评估量表 / 任务编号',
          dataIndex: 'assessment_template',
          width: '28%',
          render: (_, row) => (
            <div className={styles.stack}>
              <span>{row.assessment_template}</span>
              <small>
                {compact && <>{stage(row)} · </>}
                {row.name}
              </small>
            </div>
          ),
        },
        {
          title: '阶段',
          hideInTable: compact,
          width: 84,
          render: (_, row) => stage(row),
        },
        {
          title: '截止日期',
          width: 114,
          hideInTable: compact,
          render: (_, row) => due(row),
        },
        {
          title: compact ? '执行人 / 截止日期' : '执行人 / 科室',
          dataIndex: 'assigned_to',
          render: (_, row) => (
            <div className={styles.stack}>
              <span>{row.assigned_to || '未分配'}</span>
              {row.department && <small>{row.department}</small>}
              {compact && <small>{due(row)}</small>}
            </div>
          ),
        },
        {
          title: '状态',
          dataIndex: 'status',
          width: 92,
          render: (_, row) => status(row),
        },
        {
          title: '操作',
          valueType: 'option',
          width: 96,
          render: (_, row) => action(row),
        },
      ];
  return (
    <section className={styles.workspace} aria-label="评估工作站">
      <Tabs
        className={styles.tabs}
        aria-label="任务状态"
        tabBarExtraContent={{ left: <h1>评估工作站</h1> }}
        tabBarGutter={mobile ? 16 : 24}
        activeKey={filters.view}
        onChange={(view) => filter({ view })}
        items={views}
      />
      <ProCard
        className={panel.workspacePanel}
        variant="outlined"
        styles={{ body: { padding: 0 } }}
      >
        <form
          className={styles.toolbar}
          onSubmit={(event) => {
            event.preventDefault();
            filter({});
          }}
        >
          <Select
            variant="outlined"
            aria-label="任务范围"
            value={filters.scope}
            options={[
              { value: 'mine', label: '分配给我' },
              { value: 'visible', label: '授权范围' },
            ]}
            onChange={(scope) => filter({ scope })}
          />
          <Select
            variant="outlined"
            aria-label="评估阶段"
            value={filters.stage || ''}
            options={stages}
            onChange={(stage) => filter({ stage })}
          />
          <Input
            className={styles.search}
            variant="outlined"
            type="search"
            aria-label="搜索评估任务"
            placeholder="患者、量表或任务编号"
            allowClear
            maxLength={100}
            value={search}
            prefix={
              <Button
                type="text"
                size="small"
                htmlType="submit"
                aria-label="查询评估任务"
                icon={<SearchOutlined />}
              />
            }
            onChange={(event) => {
              setSearch(event.target.value);
              if (!event.target.value && filters.search) filter({ search: '' });
            }}
          />
          <Button disabled={!filtered && !search} onClick={clear}>
            重置
          </Button>
          <Button
            className={styles.refresh}
            aria-label="刷新评估任务"
            title="刷新评估任务"
            icon={<ReloadOutlined />}
            onClick={refresh}
          />
        </form>
        {current?.error ? (
          <Alert
            className={styles.error}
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
          <>
            <ProTable<S.Task>
              columns={columns}
              rowKey="name"
              loading={!current}
              dataSource={page?.tasks ?? []}
              size="small"
              cardProps={{ styles: { body: { padding: 0 } } }}
              search={false}
              toolBarRender={false}
              scroll={{ y: '100%' }}
              tableLayout="fixed"
              showHeader={!mobile}
              pagination={false}
              locale={{
                emptyText: current ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="当前范围和状态下暂无评估任务"
                  >
                    {filtered && <Button onClick={clear}>清除筛选</Button>}
                  </Empty>
                ) : null,
              }}
            />
            <nav className={styles.pager} aria-label="评估任务分页">
              <span role="status">
                {page ? `本页 ${page.tasks.length} 条` : '加载中…'}
              </span>
              <Button
                size="small"
                type="text"
                aria-label="上一页"
                icon={<LeftOutlined />}
                disabled={!page || filters.page === 1}
                onClick={() =>
                  setFilters({ ...filters, page: filters.page - 1 })
                }
              />
              <span>第 {filters.page} 页</span>
              <Button
                size="small"
                type="text"
                aria-label="下一页"
                icon={<RightOutlined />}
                disabled={!page?.has_more}
                onClick={() =>
                  setFilters({ ...filters, page: filters.page + 1 })
                }
              />
            </nav>
          </>
        )}
      </ProCard>
      {selected && (
        <TaskDrawer
          key={selected.name}
          name={selected.name}
          patient={selected.patient}
          close={() => open(undefined)}
          saved={refresh}
        />
      )}
    </section>
  );
}
