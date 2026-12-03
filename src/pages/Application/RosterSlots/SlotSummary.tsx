import { CalendarOutlined, ClockCircleOutlined } from '@ant-design/icons';
import { Tag } from 'antd';
import styles from './SlotForms.module.css';
import { kinds, progress, type Row } from './service';

export function slotTime(start: string, end: string) {
  const finish =
    end.slice(0, 10) === start.slice(0, 10)
      ? end.slice(11, 16)
      : end.slice(0, 16);
  return `${start.slice(11, 16)}–${finish}`;
}

export default function SlotSummary({ row }: { row: Row }) {
  return (
    <section className={styles.summary} aria-label="当前班次">
      <div className={styles.identity}>
        <span className={styles.calendarIcon}>
          <CalendarOutlined />
        </span>
        <div>
          <h3>{row.person}</h3>
          <span className={styles.muted}>
            {row.company} · {row.department}
          </span>
        </div>
      </div>
      <div className={styles.when}>
        <strong>
          <ClockCircleOutlined /> {slotTime(row.starts_at, row.ends_at)}
        </strong>
        <span>{row.work_date}</span>
      </div>
      <div className={styles.state}>
        <Tag>{kinds[row.work_kind as keyof typeof kinds] || row.work_kind}</Tag>
        <Tag color={row.enabled ? 'success' : 'default'}>
          {row.enabled ? '启用' : '停用'}
        </Tag>
        <span>
          {progress[row.progress as keyof typeof progress] || row.progress}
        </span>
      </div>
    </section>
  );
}
