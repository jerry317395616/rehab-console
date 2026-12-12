import { ReloadOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Alert, Button, Empty, Skeleton, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from './feedback';
import styles from './OrderCatalog.module.css';
import { get, type List } from './service';

type RecordRow = {
  name: string;
  creation: string;
  actor: string;
  fields: string[];
  action?: '创建' | '修改' | '启用' | '停用';
};
const labels: Record<string, string> = {
  code: '编码',
  order_type: '医嘱类型',
  order_category: '医嘱分类',
  item_name: '名称',
  order_term: '默认期限',
  default_sessions: '默认次数',
  description: '说明',
  disabled: '状态',
  charge_items: '关联收费项目',
};
const statusColor = {
  创建: 'processing',
  修改: 'default',
  启用: 'success',
  停用: 'warning',
};

export default function OrderHistory({ name }: { name: string }) {
  const [attempt, retry] = useState(0);
  const [events, setEvents] = useState<RecordRow[]>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    setError(undefined);
    setEvents(undefined);
    get<List<RecordRow>>('charge_order_item', 'get_history', { name })
      .then((result) => {
        if (!result?.success || !Array.isArray(result.data))
          throw new Error('未能读取操作记录');
        if (active) setEvents(result.data);
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [name, attempt]);
  return (
    <ProCard
      className={styles.history}
      title="近期操作"
      extra={
        <Button
          size="small"
          aria-label="刷新操作记录"
          icon={<ReloadOutlined aria-hidden />}
          loading={!events && !error}
          onClick={() => retry((value) => value + 1)}
        >
          刷新
        </Button>
      }
    >
      {error ? (
        <Alert
          showIcon
          type="error"
          title={error}
          action={
            <Button size="small" onClick={() => retry((value) => value + 1)}>
              重试
            </Button>
          }
        />
      ) : !events ? (
        <Skeleton active />
      ) : !events.length ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="暂无操作记录"
        />
      ) : (
        <ol>
          {events.map((event) => {
            const action = event.action || '修改';
            const fields = event.fields
              .map((field) => labels[field])
              .filter(Boolean);
            return (
              <li key={event.name}>
                <Tag color={statusColor[action]}>{action}</Tag>
                <div>
                  <div className={styles.eventHeader}>
                    <strong>{event.actor || '—'}</strong>
                    <time>{event.creation.split('.')[0]}</time>
                  </div>
                  <span>
                    {fields.length
                      ? fields.join('、')
                      : action === '创建'
                        ? '创建医嘱项目'
                        : '无可显示的字段变更'}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </ProCard>
  );
}
