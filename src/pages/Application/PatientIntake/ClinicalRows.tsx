import { type ProColumns, ProTable } from '@ant-design/pro-components';
import { Grid } from 'antd';
import type { ReactNode } from 'react';
import styles from './ClinicalRows.module.css';

type Field<T> = {
  title: string;
  value: (row: T) => ReactNode;
  numeric?: boolean;
};

// Keep the same fields, actions and order when the drawer narrows.
export function ClinicalRows<T extends object>({
  rows,
  rowKey,
  fields,
  title,
  action,
  emptyText,
  pageSize,
}: {
  rows: T[];
  rowKey: (row: T) => string;
  fields: Field<T>[];
  title?: string;
  action?: ReactNode;
  emptyText?: string;
  pageSize?: number;
}) {
  const compact = !Grid.useBreakpoint().md;
  const columns: ProColumns<T>[] = compact
    ? [
        {
          key: 'record',
          render: (_, row) => (
            <dl className={styles.record}>
              {fields.map((field) => (
                <div key={field.title}>
                  <dt>{field.title}</dt>
                  <dd>{field.value(row) ?? '—'}</dd>
                </div>
              ))}
            </dl>
          ),
        },
      ]
    : fields.map((field) => ({
        key: field.title,
        title: field.title,
        align: field.numeric ? 'right' : 'left',
        render: (_, row) => field.value(row) ?? '—',
      }));
  return (
    <div className={styles.rows}>
      {(title || action) && (
        <div className={styles.title}>
          <strong>{title}</strong>
          {action}
        </div>
      )}
      <ProTable<T>
        cardProps={false}
        rowKey={rowKey}
        size="small"
        search={false}
        toolBarRender={false}
        tableLayout="fixed"
        columns={columns}
        showHeader={!compact}
        dataSource={rows}
        pagination={
          pageSize
            ? {
                pageSize,
                showSizeChanger: false,
                hideOnSinglePage: true,
                simple: compact,
              }
            : false
        }
        locale={emptyText ? { emptyText } : undefined}
      />
    </div>
  );
}
