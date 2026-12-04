import { DownOutlined, WarningOutlined } from '@ant-design/icons';
import { Button, Dropdown } from 'antd';
import dayjs from 'dayjs';
import styles from './agenda.module.css';
import { type Action, actions, kinds, progress, type Row } from './service';

const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export default function ShiftEntry({
  row,
  firstForDate,
  today,
  onOpen,
  onChange,
}: {
  row: Row;
  firstForDate: boolean;
  today: string;
  onOpen: () => void;
  onChange: (action: Action) => void;
}) {
  const date = dayjs(row.work_date);
  const available = row.work_kind === 'Work' || row.work_kind === 'Duty';
  const allowed: Action[] = [];
  if (row.can_edit_projects) allowed.push('projects');
  if (row.can_edit) {
    if (!row.enabled) allowed.push('enable');
    else if (available) allowed.push('adjust', 'replace', 'swap', 'disable');
    else allowed.push('adjust', 'disable');
  }
  const projects = row.projects.map((x) => x.label).join('、');
  const crossesMidnight =
    row.starts_at.slice(0, 10) !== row.ends_at.slice(0, 10);
  return (
    <article
      className={styles.entry}
      data-first={firstForDate}
      aria-label={`${row.work_date} ${row.person} ${row.starts_at.slice(11, 16)}`}
    >
      <div
        className={styles.dateStamp}
        data-continuation={!firstForDate}
        data-today={row.work_date === today}
      >
        <strong>{date.format('MM.DD')}</strong>
        <span>{row.work_date === today ? '今天' : days[date.day()]}</span>
      </div>
      <div className={styles.timeCell}>
        <strong>
          {row.starts_at.slice(11, 16)}
          <span>–</span>
          {crossesMidnight ? '次日 ' : ''}
          {row.ends_at.slice(11, 16)}
        </strong>
        <span className={styles.kind}>
          {kinds[row.work_kind as keyof typeof kinds] || row.work_kind}
        </span>
      </div>
      <div className={styles.person}>
        <button type="button" onClick={onOpen}>
          {row.person}
        </button>
        <small>
          {[row.department, row.company].filter(Boolean).join(' · ')}
        </small>
      </div>
      <div className={styles.projects}>
        <span>{projects || '无可安排项目'}</span>
        <small>
          {row.plan_title} · 版本 {row.plan_revision}
        </small>
      </div>
      <div className={styles.state}>
        <strong data-tone={!row.enabled ? 'disabled' : row.progress}>
          {progress[row.progress as keyof typeof progress] || row.progress}
        </strong>
        <small>
          {row.enabled ? '启用' : '停用'}
          {!available && ' · 无可预约时段'}
        </small>
        {!!row.hr_impacts.length && (
          <span className={styles.impact}>
            <WarningOutlined /> 缺勤影响 · 可用 {row.available_minutes} 分钟
          </span>
        )}
      </div>
      <div className={styles.rowActions}>
        <Button type="link" size="small" onClick={onOpen}>
          查看
        </Button>
        {allowed.length > 0 && (
          <Dropdown
            trigger={['click']}
            menu={{
              items: allowed.map((a) => ({ key: a, label: actions[a] })),
              onClick: ({ key }) => onChange(key as Action),
            }}
          >
            <Button size="small" aria-label="变更班次">
              变更 <DownOutlined />
            </Button>
          </Dropdown>
        )}
      </div>
    </article>
  );
}
