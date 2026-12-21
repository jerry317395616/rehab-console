import { ReloadOutlined } from '@ant-design/icons';
import { ProCard, type ProColumns, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Empty,
  Flex,
  Grid,
  Progress,
  Segmented,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import {
  type DashboardData,
  dashboard,
  type Load,
  type Totals,
} from './advisor';
import CalendarToolbar from './CalendarToolbar';
import styles from './Operations.module.css';
import { errorMessage, type Filters } from './service';

type Metric = keyof Pick<
  Totals,
  'total' | 'pending' | 'completed' | 'cancelled' | 'missed' | 'issues'
>;
const metrics: [Metric, string, string][] = [
  ['total', '预约总数', ''],
  ['pending', '待执行及已接单', 'active'],
  ['completed', '已完成', 'Completed'],
  ['cancelled', '已取消', 'Cancelled'],
  ['missed', '未执行', 'Not Completed'],
  ['issues', '异常待核对', 'exceptions'],
];

function Utilization({ row }: { row: Load }) {
  return (
    <Flex vertical gap={2}>
      {row.load == null ? (
        <Typography.Text type="secondary">
          {row.shift_minutes == null ? '无法核算' : '无可见班次'}
        </Typography.Text>
      ) : (
        <Flex gap={8} align="center">
          <Progress
            size="small"
            style={{ flex: 1, margin: 0 }}
            strokeColor="#08786f"
            showInfo={false}
            percent={row.load}
          />
          <strong>{row.load}%</strong>
        </Flex>
      )}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        主责 {row.busy_minutes} 分钟 · 班次 {row.shift_minutes ?? '—'} 分钟
      </Typography.Text>
      {!!row.outside_minutes && (
        <Typography.Text type="warning">
          班次外 {row.outside_minutes} 分钟
        </Typography.Text>
      )}
    </Flex>
  );
}

export default function Operations({
  initialDate,
  today,
  scope,
  onRecords,
}: {
  initialDate: string;
  today: string;
  scope: Pick<Filters, 'company' | 'department' | 'therapist'>;
  onRecords: (date: string, therapist?: string, status?: string) => void;
}) {
  const [date, setDate] = useState(initialDate);
  const [days, setDays] = useState(1);
  const [attempt, retry] = useState(0);
  const compact = !Grid.useBreakpoint().lg;
  const [response, setResponse] = useState<{
    key: string;
    report?: DashboardData;
    error?: string;
  }>();
  const key = JSON.stringify({ date, days, scope, attempt });
  const current = key === response?.key ? response : undefined;
  const report = current?.report;
  useEffect(() => {
    let active = true;
    dashboard({ ...scope, date, days })
      .then((report) => {
        if (active) setResponse({ key, report });
      })
      .catch((reason) => {
        if (active) setResponse({ key, error: errorMessage(reason) });
      });
    return () => {
      active = false;
    };
  }, [key, scope, date, days]);
  const peak = Math.max(1, ...(report?.trend.map((d) => d.total) || []));
  const columns: ProColumns<Load>[] = [
    {
      title: '责任治疗师',
      render: (_, r) => (
        <Flex vertical gap={4}>
          <Typography.Text strong>{r.label}</Typography.Text>
          {compact && (
            <small>
              共 {r.total} · 完成 {r.completed}
            </small>
          )}
          {compact && <Utilization row={r} />}
        </Flex>
      ),
    },
    ...(!compact
      ? [
          { title: '总数', dataIndex: 'total', width: 76 },
          { title: '待执行及已接单', dataIndex: 'pending', width: 132 },
          { title: '已完成', dataIndex: 'completed', width: 84 },
          { title: '已取消', dataIndex: 'cancelled', width: 84 },
          {
            title: '班内占用率',
            width: '29%',
            render: (_: unknown, r: Load) => <Utilization row={r} />,
          },
        ]
      : []),
    {
      title: '异常',
      width: compact ? 68 : 118,
      render: (_, r) =>
        r.issues ? <Tag color="warning">{r.issues} 条</Tag> : '—',
    },
    {
      title: '操作',
      width: 84,
      render: (_, r) =>
        r.key !== '__unassigned__' && (
          <Button
            type="link"
            size="small"
            onClick={() =>
              onRecords(date, r.key, r.issues ? 'exceptions' : undefined)
            }
          >
            {r.issues ? '核对异常' : '查记录'}
          </Button>
        ),
    },
  ];
  return (
    <section className={styles.board} aria-label="科室预约运营看板">
      <ProCard variant="outlined" size="small">
        <Flex align="center" justify="space-between" wrap gap={12}>
          <Flex align="center" gap={10} wrap>
            <Typography.Text strong>科室预约运营</Typography.Text>
            <Typography.Text type="secondary">
              {scope.company || '授权机构'} · {scope.department || '授权科室'}
              {scope.therapist ? ' · 已筛选治疗师' : ''}
            </Typography.Text>
          </Flex>
          <Flex wrap align="center" gap={10}>
            <CalendarToolbar
              records
              today={today}
              date={date}
              onChange={setDate}
              disabled={false}
            />
            <Segmented<number>
              aria-label="统计范围"
              options={[
                { value: 1, label: '当日' },
                { value: 7, label: '近 7 天' },
              ]}
              value={days}
              onChange={setDays}
            />
            <Button
              icon={<ReloadOutlined />}
              aria-label="刷新看板"
              onClick={() => retry((n) => n + 1)}
            />
          </Flex>
        </Flex>
      </ProCard>
      {!current ? (
        <Flex justify="center" style={{ padding: 48 }}>
          <Spin />
        </Flex>
      ) : current.error ? (
        <Alert
          showIcon
          type="warning"
          title={current.error}
          action={
            <Button size="small" onClick={() => retry((n) => n + 1)}>
              重试
            </Button>
          }
        />
      ) : null}
      {report && (
        <>
          <div className={styles.metrics}>
            {metrics.map(([metric, label, status]) => (
              <button
                type="button"
                key={metric}
                className={styles.metric}
                onClick={() => onRecords(date, scope.therapist, status)}
              >
                <span>{label}</span>
                <strong
                  className={
                    metric === 'issues' && report.totals.issues
                      ? styles.warn
                      : ''
                  }
                >
                  {report.totals[metric]}
                </strong>
                <small>
                  {metric === 'issues'
                    ? `超时 ${report.totals.overdue} · 未执行 ${report.totals.missed}`
                    : '查看当日记录 ›'}
                </small>
              </button>
            ))}
          </div>
          {days === 7 && (
            <ProCard
              variant="outlined"
              title="七日预约趋势"
              size="small"
              extra={
                <Typography.Text type="secondary">
                  按预约日期统计
                </Typography.Text>
              }
            >
              <div className={styles.trend}>
                {report.trend.map((d) => (
                  <button
                    type="button"
                    key={d.date}
                    aria-label={d.date + ' 预约 ' + d.total + ' 条'}
                    onClick={() => onRecords(d.date, scope.therapist)}
                  >
                    <strong>{d.total}</strong>
                    <span
                      className={styles.bar}
                      style={{ height: Math.max(2, (62 * d.total) / peak) }}
                    />
                    <small>{d.date.slice(5)}</small>
                  </button>
                ))}
              </div>
            </ProCard>
          )}
          <ProCard
            size="small"
            variant="outlined"
            title="治疗师负荷"
            extra={<Typography.Text type="secondary">{date}</Typography.Text>}
          >
            <Flex vertical gap={10}>
              <Typography.Text type="secondary">
                按可见主责预约与有效班次重叠的分钟数计算占用率，同一时段仅计一次。异常包含超时未完成及未执行，不能据此判定爽约。
              </Typography.Text>
              {!report.shifts_available && (
                <Alert
                  showIcon
                  type="info"
                  title="当前账号无法读取完整班次，仅显示可见主责任务时长。"
                />
              )}
              <ProTable<Load>
                columns={columns}
                rowKey="key"
                dataSource={report.staff}
                size="small"
                pagination={false}
                search={false}
                toolBarRender={false}
                options={false}
                cardProps={false}
                tableLayout="fixed"
                locale={{
                  emptyText: (
                    <Empty
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      description="当日未查到可见班次或预约"
                    />
                  ),
                }}
              />
              <Typography.Text type="secondary">
                {report.timezone} · 统计截至 {report.now.slice(0, 16)} ·
                空闲时间仍需预约核验
              </Typography.Text>
            </Flex>
          </ProCard>
        </>
      )}
    </section>
  );
}
