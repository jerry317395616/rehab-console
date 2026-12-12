import { DownOutlined, UpOutlined } from '@ant-design/icons';
import { type ProColumns, ProTable } from '@ant-design/pro-components';
import { Button, Empty, Grid, Popconfirm, Tag, Typography } from 'antd';
import { useState } from 'react';
import * as S from './service';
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

function Progress({ row }: { row: ListedOrder }) {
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
      <span>
        已完成 <strong>{progress.completed}</strong> / 计划 {progress.planned}{' '}
        次
      </span>
      <small>
        占用 {progress.reserved} 次 · 剩余 {progress.remaining} 次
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
};

export function OrderTable({
  kind,
  rows,
  locked,
  onOpen,
  onEdit,
  onAction,
}: Props) {
  const mobile = !Grid.useBreakpoint().lg;
  const treatment = kind === 'Treatment';
  const identity = (row: ListedOrder) => {
    const item = row.items[0];
    const title = item ? itemTitle(item) : row.title;
    return (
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
      </div>
    );
  };
  const period = ({ summary }: ListedOrder) =>
    treatment ? (
      <div className={styles.cell}>
        {mobile && <small>有效期</small>}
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
    <Tag color={statusColors[row.status]}>
      {S.states[row.status] || row.status}
    </Tag>
  );
  const info = (row: ListedOrder) =>
    treatment ? (
      <Progress row={row} />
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
      {row.can_cancel && (
        <Button
          type="link"
          size="small"
          disabled={locked}
          onClick={() => onAction({ row, action: 'cancel' })}
        >
          撤销
        </Button>
      )}
      {row.can_stop && (
        <Button
          type="link"
          size="small"
          disabled={locked}
          onClick={() => onAction({ row, action: 'stop' })}
        >
          停止
        </Button>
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
          title: treatment ? '有效期' : '评估阶段 / 要求完成日期',
          key: 'period',
          width: treatment ? 138 : 172,
          render: (_, row) => period(row),
        },
        {
          title: treatment ? '执行进度' : '下达或复核医师',
          key: 'info',
          width: treatment ? 190 : 164,
          render: (_, row) => info(row),
        },
        {
          title: '状态',
          dataIndex: 'status',
          width: 116,
          render: (_, row) => state(row),
        },
        {
          title: '操作',
          key: 'actions',
          width: 156,
          render: (_, row) => actions(row),
        },
      ];
  return (
    <ProTable<ListedOrder>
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
  draft,
  changed,
  locked,
  busy,
  onEdit,
  onRemove,
  onSave,
}: {
  rows: PendingItem[];
  draft?: S.Draft;
  changed: boolean;
  locked: boolean;
  busy: boolean;
  onEdit: (item: PendingItem) => void;
  onRemove: (item: PendingItem) => void;
  onSave: (preview: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const treatment = rows.filter((row) => row.item.kind === 'Treatment').length;
  return (
    <section aria-label="本次待开清单" className={styles.pending}>
      <div className={styles.pendingHeader}>
        <Button
          type="text"
          aria-expanded={expanded}
          icon={expanded ? <DownOutlined /> : <UpOutlined />}
          onClick={() => setExpanded(!expanded)}
        >
          本次待开（{rows.length} 条）
        </Button>
        <div className={styles.cell}>
          <span>
            康复 {treatment} 条 · 评估 {rows.length - treatment} 条
          </span>
          {draft && (
            <small>
              草稿 {draft.name}
              {changed ? ' · 有未保存变更' : ' · 已保存'}
            </small>
          )}
        </div>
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
            disabled={locked}
            onClick={() => onSave(true)}
          >
            核对待开清单
          </Button>
        </div>
      </div>
      {expanded && (
        <div className={styles.pendingItems}>
          {rows.map((r) => (
            <div key={r.id} className={styles.pendingRow}>
              <div className={styles.cell}>
                <Typography.Text strong>
                  {r.item.therapy_type || itemTitle(r.item)}
                </Typography.Text>
                <small>
                  {r.item.kind === 'Treatment'
                    ? `${r.item.order_item || '康复'} · ${r.item.sessions} 次`
                    : `评估 · ${stageNames[r.item.stage || ''] || '—'}`}
                </small>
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
