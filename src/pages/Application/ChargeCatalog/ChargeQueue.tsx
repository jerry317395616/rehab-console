import {
  AccountBookOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  ProCard,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  Badge,
  Button,
  DatePicker,
  Empty,
  Grid,
  Input,
  Select,
  Tabs,
} from 'antd';
import type { Dayjs } from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import calendar from '../DateRange.module.css';
import panel from '../QueueWorkspace.module.css';
import styles from './ChargeQueue.module.css';
import { chargeReadError } from './chargeRetry';
import {
  chargeProgressText,
  chargeStates,
  type ExecutionChargeRow as Row,
  settlementStates,
} from './executionChargeService';
import { get } from './service';

export type Receipt = {
  message: string;
  draft?: string;
  withdrawn?: boolean;
  reviewSession?: string;
};
type Filters = {
  view: 'Pending' | 'Billed';
  keyword: string;
  dates?: [Dayjs, Dayjs];
  settlement?: Row['settlement'];
};

const queueKey = (filters: Filters) =>
  JSON.stringify([
    filters.view,
    filters.keyword,
    filters.dates?.map((date) => date.format('YYYY-MM-DD')),
    filters.settlement,
  ]);

const badgeStatus = {
  Default: 'default',
  Success: 'success',
  Processing: 'processing',
  Warning: 'warning',
  Error: 'error',
} as const;

function status(row: Row) {
  const settlement = row.settlement && settlementStates[row.settlement];
  return (
    <div className={styles.cell}>
      <Badge
        status={
          badgeStatus[settlement?.status ?? chargeStates[row.state].status]
        }
        text={settlement?.text ?? chargeProgressText(row)}
      />
      {settlement && <small>{chargeProgressText(row)}</small>}
    </div>
  );
}

function time(row: Row) {
  return [row.start_date, row.start_time?.split('.')[0]]
    .filter(Boolean)
    .join(' ');
}

export default function ChargeQueue({
  onOpen,
  receipt,
  initialSettlement,
}: {
  initialSettlement?: Row['settlement'];
  onOpen: (value: Row | 'manual') => void;
  receipt?: Receipt;
}) {
  const table = useRef<ActionType>(undefined);
  const latest = useRef(0);
  const [filters, setFilters] = useState<Filters>({
    view: initialSettlement ? 'Billed' : 'Pending',
    settlement: initialSettlement,
    keyword: '',
  });
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [reviewRevision, setReviewRevision] = useState(0);
  const [emptyKey, setEmptyKey] = useState<string>();
  const tableKey = `${queueKey(filters)}:${reviewRevision}`;
  const screens = Grid.useBreakpoint();
  const compact = !screens.lg;
  const mobile = !screens.md;
  const billed = filters.view === 'Billed';
  const refresh = () => {
    setEmptyKey(undefined);
    if (error) setError(undefined);
    else table.current?.reload();
  };
  const update = (next: Filters) => {
    if (queueKey(next) !== queueKey(filters)) {
      latest.current++;
      setEmptyKey(undefined);
    }
    setNotice(undefined);
    setError(undefined);
    setFilters(next);
    setText(next.keyword);
  };

  useEffect(() => {
    if (!receipt) return;
    setEmptyKey(undefined);
    setNotice(receipt.message);
    if (receipt.draft || receipt.withdrawn || receipt.reviewSession) {
      latest.current++;
      if (receipt.reviewSession) setReviewRevision((value) => value + 1);
      const keyword = receipt.draft || receipt.reviewSession || '';
      setText(keyword);
      setFilters({ view: receipt.withdrawn ? 'Pending' : 'Billed', keyword });
      setError(undefined);
    } else {
      table.current?.reload();
    }
  }, [receipt]);

  const action = (row: Row) => (
    <Button
      type={row.can_review ? 'primary' : 'link'}
      size={mobile ? 'small' : 'middle'}
      onClick={() => onOpen(row)}
    >
      {row.can_review ? '核对收费' : '查看详情'}
    </Button>
  );
  const columns: ProColumns<Row>[] = mobile
    ? [
        {
          key: 'record',
          title: '患者与治疗',
          render: (_, row) => (
            <div className={styles.cell}>
              <div className={styles.line}>
                <strong>{row.patient_name}</strong>
                {status(row)}
              </div>
              <span>{row.therapy_type}</span>
              <small>
                {time(row)}
                {row.duration ? ` · ${row.duration} 分钟` : ''}
                {row.practitioner_name && ` · ${row.practitioner_name}`}
              </small>
              {row.reason && (
                <span className={styles.reason}>{row.reason}</span>
              )}
              <div className={styles.line}>
                <div className={styles.cell}>
                  <small>治疗记录 {row.name}</small>
                  {billed && row.invoice && <small>收费单 {row.invoice}</small>}
                </div>
                {action(row)}
              </div>
            </div>
          ),
        },
      ]
    : [
        {
          title: '患者 / 治疗记录',
          dataIndex: 'patient_name',
          render: (_, row) => (
            <div className={styles.cell}>
              <strong>{row.patient_name}</strong>
              <small>{row.name}</small>
            </div>
          ),
        },
        {
          title: '治疗项目 / 执行人',
          render: (_, row) => (
            <div className={styles.cell}>
              <span>{row.therapy_type}</span>
              <small>
                {row.practitioner_name || '执行人未显示'}
                {row.duration ? ` · ${row.duration} 分钟` : ''}
              </small>
              {compact && <small>{time(row)}</small>}
            </div>
          ),
        },
        {
          title: '实际治疗时间',
          hideInTable: compact,
          width: 152,
          render: (_, row) => (
            <div className={styles.cell}>
              <span>{row.start_date}</span>
              <small>{row.start_time?.split('.')[0] || '—'}</small>
            </div>
          ),
        },
        {
          title: billed ? '结算进度' : '收费状态',
          width: 156,
          render: (_, row) => status(row),
        },
        {
          title: billed ? '费用单据' : '待核对事项',
          render: (_, row) =>
            billed ? (
              <span className={styles.identifier}>{row.invoice || '—'}</span>
            ) : (
              <span className={row.reason ? styles.reason : styles.muted}>
                {row.reason || '—'}
              </span>
            ),
        },
        {
          title: '操作',
          width: 108,
          valueType: 'option',
          render: (_, row) => action(row),
        },
      ];

  return (
    <section className={styles.workspace} aria-label="治疗收费">
      <Tabs
        className={styles.tabs}
        activeKey={filters.view}
        tabBarExtraContent={{
          left: <h1>治疗收费</h1>,
          right: (
            <Button
              aria-label="按治疗记录收费"
              title="按治疗记录收费"
              icon={<AccountBookOutlined />}
              onClick={() => onOpen('manual')}
            >
              {!mobile && '按治疗记录收费'}
            </Button>
          ),
        }}
        items={[
          { key: 'Pending', label: '待收费' },
          { key: 'Billed', label: '收费记录' },
        ]}
        onChange={(key) =>
          update({
            ...filters,
            keyword: filters.keyword === receipt?.draft ? '' : text.trim(),
            view: key === 'Billed' ? 'Billed' : 'Pending',
            settlement: undefined,
          })
        }
      />
      <ProCard
        variant="outlined"
        className={panel.workspacePanel}
        styles={{ body: { padding: 0 } }}
      >
        <div className={styles.toolbar}>
          <form
            className={styles.search}
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim() === filters.keyword) refresh();
              else update({ ...filters, keyword: text.trim() });
            }}
          >
            <Input
              variant="outlined"
              type="search"
              aria-label="查询收费"
              placeholder="患者、项目、治疗记录或收费单号"
              allowClear
              maxLength={100}
              value={text}
              prefix={
                <Button
                  type="text"
                  size="small"
                  htmlType="submit"
                  aria-label="查询收费清单"
                  icon={<SearchOutlined />}
                />
              }
              onChange={(event) => {
                setText(event.target.value);
                if (!event.target.value && filters.keyword)
                  update({ ...filters, keyword: '' });
              }}
            />
          </form>
          <DatePicker.RangePicker
            classNames={{ popup: { root: calendar.datePopup } }}
            variant="outlined"
            className={styles.dates}
            placeholder={['治疗开始日期', '治疗结束日期']}
            value={filters.dates ?? null}
            onChange={(dates) =>
              update({
                ...filters,
                keyword: text.trim(),
                dates:
                  dates?.[0] && dates[1] ? [dates[0], dates[1]] : undefined,
              })
            }
          />
          {billed && (
            <Select
              className={styles.settlement}
              variant="outlined"
              allowClear
              aria-label="结算状态"
              placeholder="全部结算状态"
              value={filters.settlement}
              options={Object.entries(settlementStates).map(
                ([value, option]) => ({ value, label: option.text }),
              )}
              onChange={(settlement) =>
                update({ ...filters, keyword: text.trim(), settlement })
              }
            />
          )}
          <Button
            type="text"
            disabled={
              !filters.dates && !filters.settlement && !filters.keyword && !text
            }
            onClick={() => update({ view: filters.view, keyword: '' })}
          >
            重置
          </Button>
          <Button
            icon={<ReloadOutlined />}
            title="刷新收费清单"
            aria-label="刷新收费清单"
            onClick={refresh}
          />
        </div>
        {notice && (
          <Alert
            type={receipt?.reviewSession ? 'warning' : 'success'}
            showIcon
            title={notice}
            closable
            onClose={() => setNotice(undefined)}
          />
        )}
        {error ? (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button size="small" onClick={refresh}>
                重新查询
              </Button>
            }
          />
        ) : (
          <ProTable<Row>
            key={tableKey}
            actionRef={table}
            rowKey="name"
            columns={columns}
            showHeader={!mobile}
            size="small"
            cardProps={{ styles: { body: { padding: 0 } } }}
            search={false}
            toolBarRender={false}
            scroll={{ y: '100%' }}
            tableLayout="fixed"
            pagination={{
              defaultPageSize: 20,
              pageSizeOptions: [10, 20, 50],
              showLessItems: true,
              showSizeChanger: !mobile,
              simple: mobile,
              size: 'small',
              showTotal: (total) => `共 ${total} 条`,
            }}
            locale={{
              emptyText:
                emptyKey === tableKey ? (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      filters.keyword || filters.settlement || filters.dates
                        ? '当前筛选条件下没有记录'
                        : billed
                          ? '暂无收费记录'
                          : '暂无待收费的治疗记录'
                    }
                  />
                ) : (
                  <span role="status">
                    {billed ? '正在查询收费记录…' : '正在查询待收费记录…'}
                  </span>
                ),
            }}
            params={{
              view: filters.view,
              keyword: filters.keyword,
              settlement: filters.settlement,
              from_date: filters.dates?.[0].format('YYYY-MM-DD'),
              to_date: filters.dates?.[1].format('YYYY-MM-DD'),
            }}
            request={async ({ current, pageSize, ...query }) => {
              const id = ++latest.current;
              setEmptyKey(undefined);
              try {
                const response = await get<{
                  data: Row[];
                  total: number;
                  success: boolean;
                }>('execution_charging', 'get_queue', {
                  ...query,
                  current,
                  page_size: pageSize,
                });
                if (id !== latest.current)
                  return { data: [], total: 0, success: false };
                if (
                  !response?.success ||
                  !Array.isArray(response.data) ||
                  !Number.isInteger(response.total) ||
                  response.total < response.data.length ||
                  (response.total > 0 && !response.data.length)
                )
                  throw new Error('收费清单返回不完整');
                if (response.total === 0) setEmptyKey(tableKey);
                setError(undefined);
                return response;
              } catch (reason) {
                if (id === latest.current) setError(chargeReadError(reason));
                return { data: [], total: 0, success: false };
              }
            }}
          />
        )}
      </ProCard>
    </section>
  );
}
