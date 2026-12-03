import {
  CalendarOutlined,
  LeftOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Button } from 'antd';
import dayjs from 'dayjs';
import styles from './agenda.module.css';

export type Period = { starts_on: string; ends_on: string };
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
export const iso = 'YYYY-MM-DD';
function monday(date: string) {
  const start = dayjs(date);
  return start.subtract((start.day() + 6) % 7, 'day');
}
function weekOf(date: string) {
  const start = monday(date);
  return {
    starts_on: start.format(iso),
    ends_on: start.add(6, 'day').format(iso),
  };
}
export default function SlotCalendar({
  period,
  today,
  timezone,
  onChange,
}: {
  period: Period;
  today: string;
  timezone: string;
  onChange: (value: Period) => void;
}) {
  const week = weekOf(period.starts_on);
  const day = period.starts_on === period.ends_on;
  const fullWeek =
    period.starts_on === week.starts_on && period.ends_on === week.ends_on;
  const isCustom = !day && !fullWeek;
  const from = dayjs(period.starts_on);
  const to = dayjs(period.ends_on);
  const dateFormat = from.isSame(to, 'year') ? 'M 月 D 日' : 'YYYY.M.D';
  function move(n: number) {
    const distance = isCustom ? to.diff(from, 'day') + 1 : 7;
    onChange({
      starts_on: from.add(n * distance, 'day').format(iso),
      ends_on: to.add(n * distance, 'day').format(iso),
    });
  }
  return (
    <ProCard className={styles.calendarCard} styles={{ body: { padding: 0 } }}>
      <section aria-label="选择排班日期">
        <header className={styles.calendarHeader}>
          <div className={styles.periodTitle}>
            <span className={styles.calendarIcon}>
              <CalendarOutlined />
            </span>
            <div>
              <h2 className={styles.fullDate}>
                {from.format(dateFormat)}
                {!day && ` – ${to.format(dateFormat)}`}
              </h2>
              <h2 className={styles.shortDate}>
                {from.format('MM.DD')}
                {!day && ` – ${to.format('MM.DD')}`}
              </h2>
              <span>
                {from.isSame(to, 'year')
                  ? from.format('YYYY 年 · ')
                  : `${from.year()}–${to.year()} 年 · `}
                {day ? '单日班次' : fullWeek ? '整周班次' : '自选日期'}
                <span className={styles.timezone}> · {timezone}</span>
              </span>
            </div>
          </div>
          <div className={styles.dateActions}>
            <Button
              type="text"
              icon={<LeftOutlined />}
              aria-label={isCustom ? '上一个日期范围' : '上一周'}
              onClick={() => move(-1)}
            />
            <Button
              onClick={() => onChange({ starts_on: today, ends_on: today })}
            >
              今天
            </Button>
            <Button
              type={fullWeek ? 'primary' : 'default'}
              aria-label="整周"
              aria-pressed={fullWeek}
              onClick={() => onChange(week)}
            >
              整周
            </Button>
            <Button
              type="text"
              icon={<RightOutlined />}
              aria-label={isCustom ? '下一个日期范围' : '下一周'}
              onClick={() => move(1)}
            />
          </div>
        </header>
        {!isCustom && (
          <div className={styles.week}>
            {weekdays.map((label, i) => {
              const date = dayjs(week.starts_on).add(i, 'day');
              const value = date.format(iso);
              return (
                <button
                  key={value}
                  type="button"
                  className={styles.day}
                  aria-label={`查看 ${value} 的班次`}
                  aria-pressed={day && value === period.starts_on}
                  aria-current={today === value ? 'date' : undefined}
                  data-today={today === value}
                  onClick={() => onChange({ starts_on: value, ends_on: value })}
                >
                  <span>{today === value ? '今天' : label}</span>
                  <strong>{date.format('DD')}</strong>
                  {value === today && <i aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </ProCard>
  );
}
