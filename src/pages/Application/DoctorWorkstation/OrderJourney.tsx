import { Alert, Button, Empty, Space, Spin, Timeline, Typography } from 'antd';
import dayjs from 'dayjs';
import ui from './OrderBatch.module.css';
import type { Bound } from './pathway';
import * as S from './service';
import { taskLabels, useOrderTrace } from './useOrderTrace';

export default function OrderJourney({
  record,
  bound,
}: {
  record: S.OrderDetail;
  bound?: Bound;
}) {
  const { detail, error, retry } = useOrderTrace(bound, record.row.name);
  const missing = detail
    ? [
        detail.assignments === null && '责任分派',
        detail.tasks === null && '预约任务',
        detail.sessions === null && '治疗记录',
      ].filter(Boolean)
    : [];
  const rows: {
    key: string;
    date: string;
    title: string;
    description: string;
    color: string;
  }[] = [];
  const append = (
    key: string,
    date: unknown,
    title: string,
    description = '',
    color = '#607c99',
  ) => {
    if (typeof date === 'string' && dayjs(date).isValid())
      rows.push({ key, date, title, description, color });
  };
  append('created', record.row.created_at, '创建医嘱');
  for (const event of record.events || []) {
    const status = S.states[String(event.to_status)];
    append(
      `event-${String(event.name)}`,
      event.event_time,
      event.action === 'Booking Confirmed'
        ? '确认可预约'
        : status || String(event.action || '医嘱变更'),
      [event.actor, event.comment].filter(Boolean).join(' · '),
    );
  }

  if (record.row.stop_state)
    append(
      'stop',
      record.row.stop_at,
      record.row.stop_state === 'Scheduled'
        ? '计划停止 · 尚未生效'
        : '停止生效',
      '',
      '#bd551a',
    );
  for (const entry of detail?.assignments ?? []) {
    append(
      'assignment-' + entry.name,
      entry.effective,
      entry.action || '责任分派',
      [entry.active && '当前生效', entry.therapist, entry.team]
        .filter(Boolean)
        .join(' · '),
      '#6366b3',
    );
  }
  const tasks =
    detail?.tasks ??
    (record.tasks ?? []).map((task) => ({
      name: String(task.name),
      starts: task.starts_at,
      ends: '',
      status: String(task.status ?? ''),
      therapist: task.assigned_to,
    }));
  for (const task of tasks) {
    append(
      'task-' + task.name,
      task.starts,
      '预约时段',
      [taskLabels[task.status] || task.status, task.therapist, task.name]
        .filter(Boolean)
        .join(' · '),
      '#2774c5',
    );
  }
  for (const session of detail?.sessions ?? []) {
    append(
      'session-' + session.name,
      session.starts,
      '实际治疗 · 已提交',
      [session.title, session.name].filter(Boolean).join(' · '),
      '#107568',
    );
  }
  rows.sort((a, b) => dayjs(b.date).valueOf() - dayjs(a.date).valueOf());
  const planned = record.content.sessions_planned;
  return (
    <Space orientation="vertical" size={12} style={{ width: '100%' }}>
      {error ? (
        <Alert
          showIcon
          type="warning"
          title="无法补充执行轨迹"
          description={error}
          action={<Button onClick={retry}>重新加载</Button>}
        />
      ) : !detail ? (
        <Space>
          <Spin size="small" />
          正在读取分派与治疗记录
        </Space>
      ) : missing.length ? (
        <Alert
          showIcon
          type="warning"
          title={missing.join('、') + '可能不完整，请核对权限和记录来源。'}
        />
      ) : (
        <div className={ui.batch}>
          <div className={ui.metrics}>
            {typeof planned === 'number' && <span>计划 {planned} 次</span>}
            <span>预约任务 {detail.tasks?.length} 条</span>
            <strong>已提交治疗记录 {detail.sessions?.length} 条</strong>
          </div>
        </div>
      )}
      <Typography.Text type="secondary">
        按医院时间倒序排列。预约显示计划时间，实际治疗仅显示已提交记录。
      </Typography.Text>
      {rows.length ? (
        <Timeline
          items={rows.map((row) => ({
            key: row.key,
            color: row.color,
            content: (
              <div className={ui.meta}>
                <strong>
                  {dayjs(row.date).format('YYYY-MM-DD HH:mm')} · {row.title}
                </strong>
                {row.description && <small>{row.description}</small>}
              </div>
            ),
          }))}
        />
      ) : !error && detail ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="暂无可见的医嘱时间记录"
        />
      ) : null}
    </Space>
  );
}
