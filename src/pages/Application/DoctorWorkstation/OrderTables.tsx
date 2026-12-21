import {
  DownOutlined,
  FileSearchOutlined,
  MedicineBoxOutlined,
  MoreOutlined,
  ProfileOutlined,
  UpOutlined,
} from '@ant-design/icons';
import { type ProColumns, ProTable } from '@ant-design/pro-components';
import {
  Button,
  Dropdown,
  Empty,
  Grid,
  Popconfirm,
  Progress as ProgressBar,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useState } from 'react';
import { popProps } from './ClinicalSurface';
import ui from './OrderBatch.module.css';
import { Attention, modeName } from './OrderContinuity';
import { queueChecks } from './orderChecks';
import * as S from './service';
import { stopLabel, stopNotice } from './stopStatus';
import styles from './Workstation.module.css';

export type ListedOrder = S.OrderRow & {
  items: S.OrderSummary[];
  summary?: S.OrderSummary;
};
export type PendingItem = { id: string; item: S.OrderItem };
export const stageNames: Record<string, string> = {
  Initial: '初期',
  Interim: '中期',
  Final: '出院 / 终期',
};
const statusColors: Record<string, string> = {
  'Pending Review': 'orange',
  Rejected: 'red',
  Returned: 'orange',
  Effective: 'blue',
  Authorized: 'blue',
  Completed: 'green',
};

function itemTitle(item: S.OrderSummary) {
  return item.order_item || item.therapy_type || item.template || '—';
}

export function execution(row: S.OrderRow) {
  if (row.stop_state)
    return (
      <Tooltip title={stopNotice(row)}>
        <Tag color={row.stop_state === 'Scheduled' ? 'orange' : 'default'}>
          {stopLabel(row)}
        </Tag>
      </Tooltip>
    );
  if (row.awaiting_department) return <Tag color="orange">待科室分派</Tag>;
  const phase =
    row.kind === 'Treatment' && row.status === 'Authorized' && row.progress
      ? row.execution_stage
      : null;
  const label = phase
    ? {
        Scheduled: '已预约',
        Accepted: '已接单',
        Completed: '已完成',
        Reserved: '次数已占用',
        Running: '执行中',
        Ended: '待提交',
        Interrupted: '已中断',
        'Awaiting Assignment': '待分派',
        'Awaiting Booking': '待预约',
      }[phase]
    : undefined;
  const color =
    phase === 'Interrupted'
      ? 'red'
      : phase === 'Awaiting Assignment'
        ? 'orange'
        : phase === 'Completed' || phase === 'Running' || phase === 'Accepted'
          ? 'green'
          : phase
            ? 'blue'
            : statusColors[row.status];
  return (
    <Tag color={color}>
      {label ||
        (row.kind === 'OrderDraft' && row.status === 'Completed'
          ? '已处理'
          : S.states[row.status] || row.status)}
    </Tag>
  );
}

export function scheduleText(item?: S.OrderSummary) {
  if (!item) return [];
  const {
    period_days: days,
    period_limit: cap,
    period_kind: kind,
    duration_min: min,
    duration_max: max,
    planned_duration: duration,
  } = item;
  const period =
    days && cap && kind
      ? (kind === 'Rolling'
          ? `滚动 ${days} 天`
          : days === 1
            ? '每日'
            : `每 ${days} 天`) +
        ' ≤ ' +
        cap +
        ' 次'
      : '';
  const time = duration
    ? `${duration} 分钟`
    : min && max
      ? `${min === max ? String(min) : `${min}–${max}`} 分钟`
      : '';
  return [period, time].filter(Boolean);
}

export function ExecutionProgress({ row }: { row: ListedOrder }) {
  const progress =
    row.kind === 'Treatment' && row.status === 'Authorized'
      ? row.progress
      : undefined;
  if (!progress)
    return (
      <div className={styles.cell}>
        <span>
          {row.summary?.sessions == null
            ? '—'
            : `计划 ${row.summary.sessions} 次`}
        </span>
        {progress === null && (
          <small className={styles.unavailable}>
            进度不可用，权限不足或来源不完整。请联系管理员核对治疗任务、治疗记录的读取范围。
          </small>
        )}
      </div>
    );
  return (
    <div className={styles.cell}>
      <div className={styles.progress}>
        <ProgressBar
          size="small"
          strokeColor="#09897e"
          railColor="#e3ebf1"
          showInfo={false}
          percent={
            progress.planned > 0
              ? Math.round((progress.completed * 100) / progress.planned)
              : 0
          }
        />
        <strong aria-hidden>
          {progress.completed}/{progress.planned}
        </strong>
      </div>
      <span className={styles.srOnly}>
        已完成 <strong>{progress.completed}</strong> / 计划 {progress.planned}{' '}
        次
      </span>
      <small>
        {row.stop_state === 'Stopped' ? (
          '已停止，保留执行记录'
        ) : (
          <>
            占用 {progress.reserved} 次 · 剩余 {progress.remaining} 次
          </>
        )}
      </small>
    </div>
  );
}

type Props = {
  kind: S.OrderItem['kind'];
  rows: ListedOrder[];
  locked: boolean;
  onOpen: (row: ListedOrder) => void;
  onEdit: (row: ListedOrder) => void;
  onAction: (value: { row: ListedOrder; action: string }) => void;
  onContinue?: (row: ListedOrder, mode: S.ContinuationMode) => void;
  onInterruptions?: () => void;
};

export function OrderTable({
  kind,
  rows,
  locked,
  onOpen,
  onEdit,
  onAction,
  onContinue,
  onInterruptions,
}: Props) {
  const screens = Grid.useBreakpoint();
  const mobile = !screens.lg;
  const separate = screens.xl;
  const treatment = kind === 'Treatment';
  const identity = (row: ListedOrder) => {
    const item = row.items[0];
    const title = item ? itemTitle(item) : row.title;
    return (
      <div className={styles.project}>
        <span
          className={treatment ? styles.symbol : styles.assessmentSymbol}
          aria-hidden
        >
          {treatment ? <MedicineBoxOutlined /> : <FileSearchOutlined />}
        </span>
        <div className={styles.cell}>
          {row.summary?.therapy_type && title !== row.summary.therapy_type && (
            <strong>{row.summary.therapy_type}</strong>
          )}
          <Button
            className={styles.orderLink}
            type="link"
            size="small"
            onClick={() => onOpen(row)}
          >
            {title}
            {row.items.length > 1 ? ` 等 ${row.items.length} 项` : ''}
          </Button>
          {row.continued_from && (
            <Button
              type="link"
              className={styles.orderLink}
              size="small"
              onClick={() => {
                const id = row.continued_from?.name;
                if (id) onOpen({ ...row, name: id });
              }}
            >
              {modeName(row.continued_from.mode)}自 {row.continued_from.name}
            </Button>
          )}
          {row.continued_to && (
            <Button
              type="link"
              className={styles.orderLink}
              size="small"
              onClick={() => {
                if (row.continued_to)
                  onOpen({ ...row, name: row.continued_to });
              }}
            >
              后续医嘱 {row.continued_to}
            </Button>
          )}
          {treatment && !separate && (
            <small>{scheduleText(row.summary).join(' · ')}</small>
          )}
        </div>
      </div>
    );
  };
  const period = ({ summary, order_term }: ListedOrder) =>
    treatment ? (
      <div className={styles.cell}>
        {order_term === 'Long Term' ? (
          <small>长期医嘱</small>
        ) : (
          mobile && <small>有效期</small>
        )}
        <span>{summary?.start_date || '—'}</span>
        {summary?.end_date && summary.end_date !== summary.start_date && (
          <small>至 {summary.end_date}</small>
        )}
      </div>
    ) : (
      <div className={styles.cell}>
        <span>{stageNames[summary?.stage || ''] || '—'}</span>
        <small>要求完成 {summary?.due_date || '—'}</small>
      </div>
    );
  const state = (row: ListedOrder) => (
    <div className={styles.stage}>
      {execution(row)}
      <Attention row={row} />
      {row.execution_stage === 'Interrupted' && onInterruptions && (
        <Button
          type="link"
          size="small"
          disabled={locked}
          onClick={onInterruptions}
        >
          查看交接
        </Button>
      )}
      {row.stop_at && <small>生效 {row.stop_at.slice(0, 16)}</small>}
      {!row.stop_state &&
        row.status === 'Authorized' &&
        !!row.execution_stage &&
        !!row.progress && <small>医嘱已下达</small>}
    </div>
  );
  const info = (row: ListedOrder) =>
    treatment ? (
      <ExecutionProgress row={row} />
    ) : (
      <span>
        {mobile && '下达或复核医师 '}
        {row.reviewer_name || row.reviewer || '—'}
      </span>
    );
  const actions = (row: ListedOrder) => (
    <div className={styles.actions}>
      {row.can_edit && (
        <Button
          type="link"
          size="small"
          disabled={locked}
          onClick={() => onEdit(row)}
        >
          {row.items.length > 1 ? '载入草稿' : '编辑'}
        </Button>
      )}
      {row.can_review && (
        <Button
          type="link"
          size="small"
          disabled={locked}
          onClick={() => onAction({ row, action: 'review' })}
        >
          复核 / 退回
        </Button>
      )}
      {!row.can_review && !row.can_edit && (
        <Button
          type="link"
          size="small"
          disabled={locked}
          onClick={() => onOpen(row)}
        >
          详情
        </Button>
      )}
      {(row.can_cancel || row.can_stop || (row.can_continue && onContinue)) && (
        <Dropdown
          disabled={locked}
          trigger={['click']}
          menu={{
            items: [
              ...(row.can_continue && onContinue
                ? [
                    ...(!row.stop_state
                      ? [{ key: 'renew', label: '续开长期医嘱' }]
                      : []),
                    { key: 'adjust', label: '调整长期医嘱' },
                  ]
                : []),
              ...(row.can_cancel
                ? [{ key: 'cancel', label: '撤销医嘱', danger: true }]
                : []),
              ...(row.can_stop
                ? [{ key: 'stop', label: '停止医嘱', danger: true }]
                : []),
            ],
            onClick: ({ key }) => {
              if (key === 'renew' || key === 'adjust') {
                onContinue?.(row, key);
                return;
              }
              onAction({ row, action: key });
            },
          }}
        >
          <Button
            type="text"
            size="small"
            disabled={locked}
            aria-label={`${row.title}更多操作`}
            icon={<MoreOutlined />}
          />
        </Dropdown>
      )}
    </div>
  );
  const columns: ProColumns<ListedOrder>[] = mobile
    ? [
        {
          title: S.kindName(kind),
          key: 'compact',
          render: (_, row) => (
            <div className={styles.mobileOrder}>
              <div className={styles.line}>
                {identity(row)}
                {state(row)}
              </div>
              <div className={styles.line}>
                {period(row)}
                {info(row)}
              </div>
              {actions(row)}
            </div>
          ),
        },
      ]
    : [
        {
          title: treatment ? '治疗项目 / 医嘱项目' : '评估量表',
          dataIndex: 'title',
          render: (_, row) => identity(row),
        },
        {
          title: '频次与时长',
          key: 'frequency',
          width: 155,
          hideInTable: !treatment || !separate,
          render: (_, r) => {
            const [first, second] = scheduleText(r.summary);
            return (
              <div className={styles.cell}>
                <span>{first || '—'}</span>
                {second && <small>{second}</small>}
              </div>
            );
          },
        },
        {
          title: treatment ? '有效期' : '评估阶段 / 要求完成日期',
          key: 'period',
          width: treatment ? 122 : 172,
          render: (_, row) => period(row),
        },
        {
          title: treatment ? '执行进度' : '下达或复核医师',
          key: 'info',
          width: treatment ? 180 : 164,
          render: (_, row) => info(row),
        },
        {
          title: treatment ? '执行状态' : '状态',
          dataIndex: 'status',
          width: 110,
          render: (_, row) => state(row),
        },
        {
          title: '操作',
          key: 'actions',
          width: 124,
          render: (_, row) => actions(row),
        },
      ];
  return (
    <ProTable<ListedOrder>
      className={styles.orders}
      rowKey={(row) => `${row.doctype}:${row.name}`}
      cardProps={{ styles: { body: { padding: 0 } } }}
      size="small"
      showHeader={!mobile}
      columns={columns}
      dataSource={rows}
      tableLayout="fixed"
      scroll={{ y: '100%' }}
      search={false}
      toolBarRender={false}
      pagination={{
        defaultPageSize: 20,
        showSizeChanger: !mobile,
        pageSizeOptions: [10, 20, 50],
        size: 'small',
        simple: mobile,
        showLessItems: true,
        showTotal: (total) => `共 ${total} 条`,
      }}
      locale={{
        emptyText: (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={`当前范围暂无${S.kindName(kind)}`}
          />
        ),
      }}
    />
  );
}

export function PendingOrders({
  rows,
  records,
  draft,
  changed,
  locked,
  busy,
  onEdit,
  onRemove,
  onSave,
}: {
  rows: PendingItem[];
  records?: S.OrderRow[];
  draft?: S.Draft;
  changed: boolean;
  locked: boolean;
  busy: boolean;
  onEdit: (item: PendingItem) => void;
  onRemove: (item: PendingItem) => void;
  onSave: (preview: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(!Grid.useBreakpoint().md);
  const checks = queueChecks(
    rows.map((r) => r.item),
    records,
  );
  const blocked = checks.filter((r) => r?.block).length;
  const treatment = rows.filter((row) => row.item.kind === 'Treatment').length;
  return (
    <section aria-label="本次待开清单" className={styles.pending}>
      <div className={styles.pendingHeader}>
        <Button
          type="text"
          aria-expanded={expanded}
          icon={<ProfileOutlined aria-hidden />}
          onClick={() => setExpanded(!expanded)}
        >
          待开清单 {rows.length} 项{' '}
          {expanded ? <DownOutlined aria-hidden /> : <UpOutlined aria-hidden />}
        </Button>
        <div className={styles.cell}>
          <span>
            康复 {treatment} 条 · 评估 {rows.length - treatment} 条
          </span>
          {blocked > 0 && (
            <Button
              type="link"
              size="small"
              danger
              onClick={() => setExpanded(true)}
            >
              {blocked} 项需处理
            </Button>
          )}
          {draft && (
            <small>
              草稿 {draft.name}
              {changed ? ' · 有未保存变更' : ' · 已保存'}
            </small>
          )}
        </div>
        {!expanded && (
          <div className={styles.chips}>
            {rows.slice(0, 2).map((r) => (
              <Tooltip key={r.id} title="编辑待开项目">
                <Button
                  type="text"
                  size="small"
                  disabled={locked}
                  onClick={() => onEdit(r)}
                >
                  {r.item.therapy_type || itemTitle(r.item)}
                </Button>
              </Tooltip>
            ))}
            {rows.length > 2 && <span>+{rows.length - 2}</span>}
          </div>
        )}
        <div className={styles.actions}>
          <Button
            loading={busy}
            disabled={locked}
            onClick={() => onSave(false)}
          >
            保存草稿
          </Button>
          <Button
            type="primary"
            loading={busy}
            disabled={locked || blocked > 0}
            onClick={() => onSave(true)}
          >
            核对待开清单
          </Button>
        </div>
      </div>
      {expanded && (
        <div className={styles.pendingItems}>
          {rows.map((r, i) => (
            <div key={r.id} className={styles.pendingRow}>
              <div className={styles.cell}>
                <Typography.Text strong>
                  <span>{i + 1}. </span>
                  <span>{r.item.therapy_type || itemTitle(r.item)}</span>
                </Typography.Text>
                {checks[i] && (
                  <div className={ui.caution}>{checks[i]?.note}</div>
                )}
                <small>
                  {r.item.kind === 'Treatment'
                    ? `${r.item.order_item || '康复'} · ${r.item.sessions} 次`
                    : `评估 · ${stageNames[r.item.stage || ''] || '—'}`}
                </small>
                {r.item.continuation && (
                  <small>
                    {modeName(r.item.continuation.mode)}自{' '}
                    {r.item.continuation.source}
                  </small>
                )}
                {r.item.plan_ref && (
                  <small>
                    方案 {r.item.plan_ref.plan} · 第 {r.item.plan_ref.line} 项
                  </small>
                )}
              </div>
              <div className={styles.actions}>
                <Button
                  type="link"
                  size="small"
                  disabled={locked}
                  onClick={() => onEdit(r)}
                >
                  编辑
                </Button>
                <Popconfirm
                  {...popProps}
                  title="从本次待开清单移除？"
                  onConfirm={() => onRemove(r)}
                >
                  <Button type="link" size="small" danger disabled={locked}>
                    移除
                  </Button>
                </Popconfirm>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
