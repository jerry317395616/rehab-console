import {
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
  Empty,
  Grid,
  Input,
  Progress,
  Segmented,
  Select,
  Tabs,
  Tag,
} from 'antd';
import { useEffect, useState } from 'react';
import { ProgressButton } from '../AssessmentProgress';
import { TeamInbox } from '../AssessmentWorkstation/Coordination';
import { errorMessage } from '../ChargeCatalog/feedback';
import panel from '../QueueWorkspace.module.css';
import styles from './queue.module.css';
import { selfLabels } from './SelfReview';
import * as S from './service';
import TaskDrawer from './TaskDrawer';

const views = [
  { key: 'pending', label: '待处理' },
  { key: 'today', label: '今日到期' },
  { key: 'overdue', label: '已逾期' },
  { key: 'progress', label: '填写中' },
  { key: 'completed', label: '今日完成' },
  { key: 'results', label: '已完成' },
  { key: 'all', label: '全部状态' },
];
const stages = [
  { value: '', label: '全部阶段' },
  ...Object.entries(S.stages).map(([value, label]) => ({ value, label })),
];
const initial: S.QueueFilters = {
  search: '',
  layout: 'patient',
  scope: 'mine',
  view: 'pending',
  page: 1,
};

function selfIndicator(row: S.Task) {
  if (!row.self_status || !Object.hasOwn(selfLabels, row.self_status))
    return null;
  return (
    <Tag color={row.self_status === 'submitted' ? 'orange' : 'cyan'}>
      {selfLabels[row.self_status]}
    </Tag>
  );
}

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
    filters.patient ||
      filters.search ||
      filters.stage ||
      filters.view !== 'pending',
  );
  const clear = () =>
    filter({ patient: '', search: '', stage: '', view: 'pending' });
  const grouped = filters.layout === 'patient';
  const group = (row: S.Task) => grouped && row.group_size != null;
  const action = (row: S.Task) => (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 4,
      }}
    >
      {group(row) && (row.group_size || 0) > 1 ? (
        <Button
          size="small"
          type="link"
          onClick={() => filter({ layout: 'task', patient: row.patient })}
        >
          查看 {row.group_size} 项
        </Button>
      ) : (
        <Button type="link" size="small" onClick={() => open(row)}>
          {row.self_status === 'submitted'
            ? '核对自评'
            : row.self_status
              ? '查看自评'
              : !row.group_size
                ? '打开评估'
                : row.status === 'In Progress'
                  ? '继续评估'
                  : row.status === 'Assigned'
                    ? '开始评估'
                    : '查看结果'}
        </Button>
      )}
      {row.status !== 'Cancelled' && (
        <ProgressButton
          bound={{ patient: row.patient, anchor: row.name }}
          tab="items"
          label="历次评估"
        />
      )}
    </div>
  );
  const progress = (r: S.Task) =>
    group(r) &&
    !!r.group_total && (
      <span className={styles.completion}>
        <Progress
          size="small"
          showInfo={false}
          strokeColor="#107c72"
          percent={Math.round((100 * (r.group_completed || 0)) / r.group_total)}
        />
        <small>
          {r.group_completed} / {r.group_total}
        </small>
      </span>
    );
  const title = (r: S.Task) =>
    group(r)
      ? r.titles?.join('、') + (Number(r.group_size) > 3 ? ' 等' : '')
      : r.assessment_template;
  const due = (row: S.Task) => (
    <span
      className={
        filters.view === 'overdue' ||
        (page?.date &&
          row.due_date &&
          row.due_date < page.date &&
          ['Assigned', 'In Progress'].includes(row.status))
          ? styles.overdue
          : undefined
      }
    >
      {row.due_date || '未指定'}
    </span>
  );
  const stage = (row: S.Task) => (
    <Tag
      variant="filled"
      color={
        row.stage === 'Initial'
          ? 'cyan'
          : row.stage === 'Interim'
            ? 'blue'
            : row.stage === 'Final'
              ? 'purple'
              : undefined
      }
      className={styles.stage}
    >
      {Object.hasOwn(S.stages, row.stage) ? S.stages[row.stage] : row.stage}
    </Tag>
  );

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
                {selfIndicator(row)}
                {title(row)} ·{' '}
                {group(row) ? row.group_size + ' 项' : stage(row)}
              </span>
              <span>
                {group(row) ? '最早截止' : '截止'} {due(row)}{' '}
                {(!group(row) || row.group_size === 1) &&
                  ' · ' + (row.assigned_to || '未分配')}
              </span>
              {progress(row)}
              <div className={styles.line}>
                <small>{group(row) ? '当前筛选结果' : row.name}</small>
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
                onClick={() =>
                  group(row) && Number(row.group_size) > 1
                    ? filter({ layout: 'task', patient: row.patient })
                    : open(row)
                }
              >
                {row.patient_name || row.patient}
              </Button>
              {row.patient_name && <small>{row.patient}</small>}
            </div>
          ),
        },
        {
          title: grouped ? '匹配的量表' : '评估量表 / 任务编号',
          dataIndex: 'assessment_template',
          width: '28%',
          render: (_, row) => (
            <div className={styles.stack}>
              <span>
                {selfIndicator(row)}
                {title(row)}
              </span>
              {group(row) ? (
                <small>{row.group_size} 项匹配</small>
              ) : (
                <small>
                  {compact && <>{stage(row)} · </>}
                  {row.name}
                </small>
              )}
            </div>
          ),
        },
        {
          title: '阶段',
          hideInTable: compact || grouped,
          width: 100,
          render: (_, row) => stage(row),
        },
        {
          title: grouped ? '最早截止' : '截止日期',
          width: 114,
          hideInTable: compact,
          render: (_, row) => due(row),
        },
        {
          title: compact ? '执行人 / 截止日期' : '执行人 / 科室',
          dataIndex: 'assigned_to',
          render: (_, row) => (
            <div className={styles.stack}>
              <span>
                {group(row) && Number(row.group_size) > 1
                  ? '共 ' + row.group_size + ' 项'
                  : row.assigned_to || '未分配'}
              </span>
              {row.department && <small>{row.department}</small>}
              {compact && <small>{due(row)}</small>}
            </div>
          ),
        },
        {
          title: grouped ? '范围内已完成 / 总数' : '状态',
          dataIndex: 'status',
          width: grouped ? 154 : 92,
          render: (_, row) =>
            group(row) && row.group_total ? progress(row) : status(row),
        },
        {
          title: '操作',
          valueType: 'option',
          width: 166,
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
        items={views.map((v) => ({
          ...v,
          label:
            page?.counts?.[v.key] != null ? (
              <span>
                {v.label} <b className={styles.count}>{page.counts[v.key]}</b>
              </span>
            ) : (
              v.label
            ),
        }))}
      />
      <ProCard
        className={panel.workspacePanel}
        variant="outlined"
        styles={{ body: { padding: 0 } }}
      >
        <div className={styles.controls}>
          <div className={styles.switch}>
            <TeamInbox refresh={refresh} />
            <Segmented
              options={[
                { label: '患者视图', value: 'patient' },
                { label: '任务视图', value: 'task' },
              ]}
              value={filters.layout}
              onChange={(v) =>
                filter({ layout: v as S.QueueFilters['layout'], patient: '' })
              }
            />
            {filters.patient ? (
              <Tag closable onClose={() => filter({ patient: '' })}>
                患者编号 {filters.patient}
              </Tag>
            ) : (
              <small>
                {grouped
                  ? '同一患者合并展示，任务按就诊分别办理'
                  : '每张量表显示一条任务'}
              </small>
            )}
          </div>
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
                if (!event.target.value && filters.search)
                  filter({ search: '' });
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
        </div>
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
