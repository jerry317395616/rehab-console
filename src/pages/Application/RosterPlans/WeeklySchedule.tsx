import {
  CalendarOutlined,
  ClockCircleOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { Button, Popconfirm, Tag } from 'antd';
import styles from './RosterEditor.module.css';
import { type Choice, kinds, type Slot, weekdays } from './service';

export function availableKind(kind: string) {
  return kind === 'Work' || kind === 'Duty';
}

export default function WeeklySchedule({
  slots,
  projectOptions,
  editable,
  scoped,
  onAdd,
  onEdit,
  onRemove,
}: {
  slots: Slot[];
  projectOptions: Choice[];
  editable: boolean;
  scoped: boolean;
  onAdd: (day?: number) => void;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}) {
  const names = new Map(projectOptions.map((p) => [p.value, p.label]));
  return (
    <section className={styles.schedule} aria-label="每周班次安排">
      <header className={styles.sectionHeading}>
        <div>
          <h3>
            <CalendarOutlined /> 每周班次
          </h3>
          <p>按站点时间显示，同日可安排多个时段。</p>
        </div>
        {editable && (
          <Button
            icon={<PlusOutlined />}
            disabled={!scoped}
            onClick={() => onAdd()}
          >
            添加每周班次
          </Button>
        )}
      </header>
      {Object.entries(weekdays).map(([key, label]) => {
        const day = Number(key);
        const records = slots
          .map((slot, index) => ({ slot, index }))
          .filter(({ slot }) => slot.weekday === day)
          .sort((a, b) => a.slot.start.localeCompare(b.slot.start));
        return (
          <section key={day} aria-label={label} className={styles.day}>
            <h4>{label}</h4>
            <div className={styles.periods}>
              {records.length === 0 && (
                <span className={styles.noSlot}>未排班</span>
              )}
              {records.map(({ slot, index }) => {
                const conflict = records.some(
                  (other) =>
                    other.index !== index &&
                    other.slot.start < slot.end &&
                    other.slot.end > slot.start,
                );
                return (
                  <div
                    key={index}
                    className={styles.period}
                    data-kind={
                      availableKind(slot.kind) ? 'available' : 'absence'
                    }
                    data-conflict={conflict}
                  >
                    <div className={styles.periodTitle}>
                      <strong>
                        <ClockCircleOutlined /> {slot.start}–{slot.end}
                      </strong>
                      <Tag>{kinds[slot.kind as keyof typeof kinds]}</Tag>
                      {conflict && <Tag color="error">时段重叠</Tag>}
                    </div>
                    {slot.projects.length > 0 && (
                      <div className={styles.projectLine}>
                        {slot.projects
                          .map((code) => names.get(code) || code)
                          .join('、')}
                      </div>
                    )}
                    {editable && (
                      <div className={styles.inlineActions}>
                        <Button
                          size="small"
                          type="link"
                          aria-label={`编辑${label} ${slot.start}–${slot.end}`}
                          onClick={() => onEdit(index)}
                        >
                          编辑
                        </Button>
                        <Popconfirm
                          title={`移除${label} ${slot.start}–${slot.end}？`}
                          okText="移除"
                          cancelText="保留"
                          onConfirm={() => onRemove(index)}
                        >
                          <Button
                            size="small"
                            type="text"
                            aria-label={`移除${label} ${slot.start}–${slot.end}`}
                          >
                            移除
                          </Button>
                        </Popconfirm>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {editable && (
              <Button
                size="small"
                type="text"
                disabled={!scoped}
                icon={<PlusOutlined />}
                aria-label={`为${label}添加时段`}
                onClick={() => onAdd(day)}
              />
            )}
          </section>
        );
      })}
    </section>
  );
}
