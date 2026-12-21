import {
  ArrowRightOutlined,
  CalendarOutlined,
  FilterOutlined,
  InfoCircleOutlined,
  MoreOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  DrawerForm,
  ProCard,
  type ProColumns,
  ProForm,
  ProFormSelect,
  ProFormText,
  ProTable,
} from '@ant-design/pro-components';
import { history } from '@umijs/max';
import {
  Alert,
  Button,
  Drawer,
  Dropdown,
  Empty,
  Form,
  type FormInstance,
  Grid,
  Popover,
  Result,
  Spin,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { AssessmentRouting } from '../AssessmentWorkstation/Assignments';
import { DepartmentQuality } from '../AssessmentWorkstation/Coordination';
import { OpsIdentity } from '../OpsWorkspace';
import Consultations from '../PatientIntake/Consultations';
import panel from '../QueueWorkspace.module.css';
import { AssignmentReceipt } from './AssignmentReceipt';
import { bookingPath } from './bookingRoute';
import ChangeModal from './ChangeModal';
import DetailDrawer from './DetailDrawer';
import styles from './dispatch.module.css';
import {
  type Action,
  actions,
  api,
  bookingStages,
  type Choice,
  errorMessage,
  type Options,
  orderStates,
  type Row,
  settings,
  states,
} from './service';

const views = {
  pending: '待分派',
  assigned: '已分派',
  returned: '退回待处理',
  all: '全部',
};
type View = keyof typeof views;
type Filters = Partial<
  Record<
    | 'keyword'
    | 'company'
    | 'department'
    | 'care_setting'
    | 'therapy_type'
    | 'team'
    | 'therapist',
    string
  >
>;
type Query = {
  view: View;
  filters: Filters;
  current: number;
  pageSize: number;
};
type Orders = { data: Row[]; total: number };
const stateColors: Record<string, string> = {
  Unassigned: 'blue',
  Pending: 'gold',
  Assigned: 'green',
  Returned: 'volcano',
};

function filterLookup(kind: string, label?: string) {
  return {
    request: ({ keyWords }: { keyWords?: string }) =>
      api<Choice[]>('references', { kind, keyword: keyWords || '' }),
    fieldProps: {
      showSearch: true,
      filterOption: false,
      'aria-label': label,
      variant: 'outlined' as const,
    },
  };
}

function DispatchFilters({
  options,
  filters,
  form,
  onReset,
  onSearch,
}: {
  options: Options;
  filters: Filters;
  form: FormInstance<Filters>;
  onReset: () => void;
  onSearch: (filters: Filters) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { keyword: _keyword, therapy_type: _therapy, ...advanced } = filters;
  const moreCount = Object.values(advanced).filter(Boolean).length;
  const search = (values: Filters, extra: Filters) => {
    onSearch({
      ...extra,
      keyword: values.keyword?.trim(),
      therapy_type: values.therapy_type,
    });
  };
  return (
    <>
      <ProForm<Filters>
        form={form}
        className={styles.filters}
        submitter={false}
        onFinish={async (values) => {
          search(values, advanced);
          return true;
        }}
      >
        <div className={styles.formRow}>
          <ProFormText
            name="keyword"
            placeholder="患者姓名、患者号或医嘱号"
            fieldProps={{
              'aria-label': '患者或医嘱',
              maxLength: 120,
              prefix: <SearchOutlined />,
              variant: 'outlined',
              onClear: () => {
                if (filters.keyword)
                  search({ ...form.getFieldsValue(), keyword: '' }, advanced);
              },
            }}
          />
          <ProFormSelect
            name="therapy_type"
            placeholder="全部治疗项目"
            {...filterLookup('therapy', '治疗项目')}
          />
          <div className={styles.filterActions}>
            <Button type="primary" htmlType="submit">
              查询
            </Button>
            <Button type="text" onClick={onReset}>
              重置
            </Button>
            <Button
              icon={<FilterOutlined />}
              aria-label="更多筛选"
              aria-expanded={expanded}
              type={moreCount ? 'primary' : 'default'}
              ghost={!!moreCount}
              onClick={() => setExpanded(true)}
            >
              更多筛选{moreCount ? `（${moreCount}）` : ''}
            </Button>
          </div>
        </div>
      </ProForm>
      {expanded && (
        <DrawerForm<Filters>
          title="筛选分派医嘱"
          open
          width="min(380px, 100vw)"
          initialValues={advanced}
          drawerProps={{ destroyOnHidden: true }}
          onOpenChange={setExpanded}
          submitter={{ searchConfig: { submitText: '应用筛选' } }}
          onFinish={async (values) => {
            search(form.getFieldsValue(), values);
            return true;
          }}
        >
          <ProFormSelect
            name="company"
            label="机构"
            placeholder="全部机构"
            options={options.companies}
            fieldProps={{ showSearch: true, optionFilterProp: 'label' }}
          />
          <ProFormSelect
            name="department"
            label="科室"
            placeholder="全部科室"
            options={options.departments}
            fieldProps={{ showSearch: true, optionFilterProp: 'label' }}
          />
          <ProFormSelect
            name="care_setting"
            label="就诊场景"
            placeholder="全部场景"
            valueEnum={settings}
          />
          <ProFormSelect
            name="team"
            label="治疗组"
            placeholder="全部治疗组"
            {...filterLookup('team')}
          />
          {options.can_filter_therapist && (
            <ProFormSelect
              name="therapist"
              label="责任治疗师"
              placeholder="全部治疗师"
              {...filterLookup('person')}
            />
          )}
        </DrawerForm>
      )}
    </>
  );
}

function rowActions(row: Row): Action[] {
  const permitted: Action[] = [];
  if (row.can_assign) {
    const hasAssignment =
      row.dispatch_status === 'Assigned' ||
      (row.dispatch_status === 'Returned' && row.effective_from);
    permitted.push(hasAssignment ? 'adjust' : 'assign');
  }
  if (row.can_enqueue) permitted.push('enqueue');
  if (row.can_withdraw) permitted.push('withdraw');
  if (row.can_clear) permitted.push('clear');
  return permitted;
}

export default function TreatmentDispatch({
  bookingRoute,
  initialTeam,
  initialView,
}: {
  bookingRoute?: string;
  initialView?: string;
  initialTeam?: string;
}) {
  const [form] = Form.useForm<Filters>();
  const mobile = !Grid.useBreakpoint().md;
  const [routing, route] = useState(false);
  const [options, setOptions] = useState<Options>();
  const scopeNotice = options?.scope_notice?.trim();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState<Query>({
    view: initialTeam
      ? 'all'
      : initialView === 'returned'
        ? 'returned'
        : 'pending',
    filters: initialTeam ? { team: initialTeam } : {},
    current: 1,
    pageSize: 20,
  });
  const [result, setResult] = useState<Orders>();
  const [queryError, setQueryError] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const [detail, setDetail] = useState<string>();
  const [change, setChange] = useState<{ row: Row; action: Action }>();
  const [lastChange, setLastChange] = useState<{
    name: string;
    action: Action;
  }>();

  useEffect(() => {
    let active = true;
    setError(undefined);
    setOptions(undefined);
    api<Options>('get_options')
      .then((value) => {
        if (active) setOptions(value);
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!options || scopeNotice) return;
    let active = true;
    setResult(undefined);
    setQueryError(undefined);
    api<Orders>('get_orders', {
      ...query.filters,
      view: query.view,
      current: query.current,
      page_size: query.pageSize,
    })
      .then((value) => {
        if (!active) return;
        const lastPage = Math.max(1, Math.ceil(value.total / query.pageSize));
        if (query.current > lastPage) {
          setQuery({ ...query, current: lastPage });
          return;
        }
        setResult(value);
      })
      .catch((reason) => {
        if (active) setQueryError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [options, scopeNotice, query, refresh]);

  const reload = () => setRefresh((value) => value + 1);
  const open = (row: Row) => setDetail(row.name);
  const search = (filters: Filters) => {
    setLastChange(undefined);
    setQuery({ ...query, filters, current: 1 });
  };
  const reset = () => {
    form.resetFields();
    search({});
  };
  const columns: ProColumns<Row>[] = [
    {
      title: '患者与医嘱',
      key: 'patient',
      width: '21%',
      render: (_, row) => (
        <div className={styles.cellStack}>
          <OpsIdentity
            name={row.patient_name || row.patient}
            detail={row.name}
            onOpen={() => open(row)}
          />
          <span className={styles.meta}>
            {[row.company, row.clinical_department].filter(Boolean).join(' · ')}
          </span>
        </div>
      ),
    },
    {
      title: '治疗项目',
      key: 'therapy',
      width: '19%',
      render: (_, row) => (
        <div className={styles.cellStack}>
          <Typography.Text strong>{row.therapy_type}</Typography.Text>
          <span className={styles.meta}>
            {[
              settings[row.care_setting as keyof typeof settings] ||
                row.care_setting,
              orderStates[row.status as keyof typeof orderStates] || row.status,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <span className={styles.meta}>
            {row.starts_on === row.ends_on
              ? row.starts_on
              : `${row.starts_on} 至 ${row.ends_on || '未设结束日'}`}
          </span>
        </div>
      ),
    },
    {
      title: '分派状态',
      key: 'status',
      width: '14%',
      onCell: () => ({ className: styles.statusCell }),
      render: (_, row) => (
        <div className={styles.cellStack}>
          <Tag
            color={stateColors[row.dispatch_status] || 'default'}
            className={styles.statusTag}
          >
            {states[row.dispatch_status as keyof typeof states] ||
              row.dispatch_status}
          </Tag>
          {(row.notice || row.status !== 'Authorized') && (
            <Typography.Paragraph
              type="warning"
              ellipsis={{
                rows: 2,
                tooltip: row.notice || '可先分派，待医嘱授权后预约',
              }}
              className={styles.notice}
            >
              {row.notice || '可先分派，待医嘱授权后预约'}
            </Typography.Paragraph>
          )}
        </div>
      ),
    },
    {
      title: '责任治疗师 / 治疗组',
      key: 'responsibility',
      width: '16%',
      onCell: () => ({ className: styles.responsibilityCell }),
      render: (_, row) => (
        <div className={styles.cellStack}>
          <Typography.Text strong>{row.responsibility}</Typography.Text>
          <span className={styles.meta}>{row.team_label}</span>
          {row.pending_effect && (
            <Tag color="processing" className={styles.statusTag}>
              {row.effective_from
                ? `${row.effective_from.slice(5, 16)} 生效`
                : '待生效'}
            </Tag>
          )}
        </div>
      ),
    },
    {
      title: '预约进度',
      key: 'remaining',
      width: '12%',
      onCell: () => ({ className: styles.remainingCell }),
      render: (_, row) => (
        <div className={styles.cellStack}>
          {row.booking_stage && (
            <span className={styles.bookingStage} title={row.booking_notice}>
              {bookingStages[row.booking_stage]}
            </span>
          )}
          <Typography.Text strong>
            {row.counts.remaining == null
              ? '余量待核对'
              : `剩余 ${row.counts.remaining} 次`}
          </Typography.Text>
          <span className={styles.meta}>
            计划 {row.counts.planned} 次
            {row.counts.reserved != null && ` · 已约 ${row.counts.reserved}`}
          </span>
          {row.counts.completed != null && (
            <span className={styles.meta}>
              已完成 {row.counts.completed} 次
            </span>
          )}
        </div>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: '18%',
      align: 'right',
      onCell: () => ({ className: styles.actionCell }),
      render: (_, row) => {
        const [primary, ...secondary] = rowActions(row);
        const path = bookingPath(bookingRoute, row);
        return (
          <div className={styles.rowActions}>
            <Button type="text" size="small" onClick={() => open(row)}>
              详情
            </Button>
            {path && (
              <Button
                type="primary"
                size="small"
                aria-label="去预约"
                icon={<CalendarOutlined />}
                onClick={() => history.push(path)}
              >
                去预约
              </Button>
            )}
            {primary && (
              <Button
                size="small"
                type={primary === 'assign' ? 'primary' : 'default'}
                onClick={() => setChange({ row, action: primary })}
              >
                {actions[primary]}
              </Button>
            )}
            {secondary.length > 0 && (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: secondary.map((key) => ({
                    key,
                    label: actions[key],
                    danger: key === 'clear' || key === 'withdraw',
                  })),
                  onClick: ({ key }) =>
                    setChange({ row, action: key as Action }),
                }}
              >
                <Button
                  type="text"
                  size="small"
                  icon={<MoreOutlined />}
                  aria-label="更多分派操作"
                />
              </Dropdown>
            )}
          </div>
        );
      },
    },
  ];

  if (error || scopeNotice)
    return (
      <Result
        status="warning"
        title={scopeNotice ? '请核对治疗分派的机构与科室' : '无法读取治疗分派'}
        subTitle={scopeNotice || error}
        extra={
          <Button onClick={() => setAttempt((value) => value + 1)}>重试</Button>
        }
      />
    );
  if (!options) return <Spin aria-label="正在打开治疗分派" />;

  const loading = !result && !queryError;
  const filtered = Object.values(query.filters).some(Boolean);
  return (
    <>
      {routing && (
        <Drawer
          open
          size="min(1080px,100%)"
          title="康复会诊"
          onClose={() => route(false)}
          destroyOnHidden
        >
          <Consultations routing />
        </Drawer>
      )}
      <section className={styles.workspace} aria-label="治疗分派">
        <header className={styles.header}>
          <h1>分派队列</h1>
          <Tabs
            className={styles.tabs}
            activeKey={query.view}
            items={Object.entries(views).map(([key, label]) => ({
              key,
              label,
            }))}
            onChange={(view) => {
              setLastChange(undefined);
              setQuery({ ...query, view: view as View, current: 1 });
            }}
          />
          <div className={styles.headerActions}>
            {options.can_route_consults && (
              <>
                <AssessmentRouting />
                <DepartmentQuality />
                <Button onClick={() => route(true)}>会诊分派</Button>
              </>
            )}
            <Typography.Text type="secondary" role="status">
              {result
                ? `共 ${result.total} 条医嘱`
                : queryError
                  ? '查询未完成'
                  : '正在查询医嘱'}
            </Typography.Text>
            <Popover
              trigger="click"
              title="分派与预约"
              content={
                <div className={styles.help}>
                  选择医嘱，核对治疗组、责任治疗师与生效时间后预览并确认。分派只更新责任归属，已有预约继续按原安排执行。要更换已预约任务的责任人，请在治疗预约中单独办理改派。
                </div>
              }
            >
              <Button
                type="text"
                aria-label="查看分派说明"
                icon={<InfoCircleOutlined />}
              >
                {!mobile && '办理说明'}
              </Button>
            </Popover>
            <Button
              aria-label="刷新分派队列"
              title="刷新分派队列"
              icon={<ReloadOutlined />}
              onClick={reload}
              disabled={loading}
            />
          </div>
        </header>
        <ProCard
          variant="outlined"
          className={`${panel.workspacePanel} ${styles.results}`}
          styles={{ body: { padding: 0 } }}
        >
          <DispatchFilters
            options={options}
            filters={query.filters}
            form={form}
            onSearch={search}
            onReset={reset}
          />
          {lastChange && (
            <AssignmentReceipt
              key={`${lastChange.name}:${lastChange.action}:${refresh}`}
              {...lastChange}
              bookingRoute={bookingRoute}
              onDetail={() => setDetail(lastChange.name)}
              onClose={() => setLastChange(undefined)}
            />
          )}
          {queryError ? (
            <Alert
              type="error"
              showIcon
              title="无法查询医嘱"
              description={queryError}
              action={
                <Button size="small" onClick={reload}>
                  重试
                </Button>
              }
            />
          ) : (
            <ProTable<Row>
              rowKey="name"
              columns={columns}
              cardProps={{ styles: { body: { padding: 0 } } }}
              search={false}
              options={false}
              toolBarRender={false}
              loading={loading}
              dataSource={result?.data || []}
              tableLayout="fixed"
              size="small"
              scroll={{ y: '100%' }}
              pagination={{
                current: query.current,
                pageSize: query.pageSize,
                total: result?.total || 0,
                hideOnSinglePage:
                  (result?.total || 0) <= Math.min(query.pageSize, 20),
                showSizeChanger: !mobile,
                simple: mobile,
                size: 'small',
                showLessItems: true,
                pageSizeOptions: [10, 20, 50, 100],
                responsive: true,
                onChange: (current, pageSize) =>
                  setQuery({
                    ...query,
                    current: pageSize === query.pageSize ? current : 1,
                    pageSize,
                  }),
              }}
              locale={{
                emptyText: loading ? (
                  <div className={styles.loadingSpace} />
                ) : (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      filtered
                        ? '没有符合筛选条件的医嘱'
                        : query.view === 'all'
                          ? '暂无可查看的医嘱'
                          : `暂无${views[query.view]}的医嘱`
                    }
                  >
                    {filtered && (
                      <Button type="link" onClick={reset}>
                        清空筛选
                      </Button>
                    )}
                    {!filtered && query.view !== 'all' && (
                      <Button
                        type="link"
                        icon={<ArrowRightOutlined />}
                        aria-label="查看全部医嘱"
                        onClick={() =>
                          setQuery({ ...query, view: 'all', current: 1 })
                        }
                      >
                        查看全部医嘱
                      </Button>
                    )}
                  </Empty>
                ),
              }}
            />
          )}
        </ProCard>
      </section>
      {detail && (
        <DetailDrawer
          key={`${detail}:${refresh}`}
          name={detail}
          bookingRoute={bookingRoute}
          onClose={() => setDetail(undefined)}
        />
      )}
      {change && (
        <ChangeModal
          row={change.row}
          action={change.action}
          options={options}
          onClose={() => setChange(undefined)}
          onSaved={() => {
            setLastChange({ name: change.row.name, action: change.action });
            reload();
          }}
        />
      )}
    </>
  );
}
