import {
  ApartmentOutlined,
  ArrowLeftOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  MedicineBoxOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Alert, Button, Tag } from 'antd';
import dayjs from 'dayjs';
import type { CSSProperties, ReactNode } from 'react';
import styles from './directory.module.css';
import { kinds, type Plan, type WeekSlot, weekdays } from './service';

export function planExpiry(
  plan: Pick<Plan, 'enabled' | 'ends_on' | 'site_today'>,
) {
  if (!plan.enabled || !plan.site_today || !plan.ends_on) return '';
  const days = dayjs(plan.ends_on).diff(dayjs(plan.site_today), 'day');
  if (days < 0) return '计划有效期已结束';
  if (days === 0) return '计划今日到期';
  return days <= 14 ? `计划将于 ${days} 天后到期` : '';
}

function minutes(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function WeekChart({
  slots,
  total,
  onFull,
}: {
  slots?: WeekSlot[];
  total: number;
  onFull: () => void;
}) {
  const rules = slots || [];
  const earliest = rules.length
    ? Math.min(...rules.map((row) => minutes(row.start)))
    : 480;
  const latest = rules.length
    ? Math.max(...rules.map((row) => minutes(row.end)))
    : 1080;
  const first = Math.max(0, Math.floor((earliest - 30) / 120) * 120);
  const last = Math.min(
    1440,
    Math.max(first + 120, Math.ceil((latest + 30) / 120) * 120),
  );
  const axis = Array.from(
    { length: 5 },
    (_, i) => first + ((last - first) * i) / 4,
  );
  const clock = (value: number) =>
    `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
  function shiftLabel(slot: WeekSlot) {
    return kinds[slot.kind as keyof typeof kinds] ?? slot.kind;
  }
  return (
    <section className={styles.board} aria-label="每周班次时间轴">
      <header className={styles.boardHeader}>
        <div className={styles.boardTitle}>
          <CalendarOutlined />
          <h3>每周班次</h3>
          <span>共 {total} 个时段</span>
        </div>
        <Button type="link" size="small" onClick={onFull}>
          班次详情
        </Button>
      </header>
      {slots === undefined ? (
        <p className={styles.noSchedule}>时段可在班次详情中查看。</p>
      ) : (
        <div className={styles.chart}>
          <div className={styles.axisRow}>
            <span>星期</span>
            <div className={styles.axis}>
              {axis.map((t) => (
                <span key={t}>{clock(t)}</span>
              ))}
            </div>
            <span className={styles.timesHead}>班次时段</span>
          </div>
          {Object.entries(weekdays).map(([key, label]) => {
            const day = Number(key);
            const periods = rules
              .filter((row) => row.weekday === day)
              .sort((a, b) => a.start.localeCompare(b.start));
            return (
              <section
                key={key}
                className={styles.dayRow}
                aria-label={`${label}班次`}
              >
                <strong className={styles.dayLabel}>{label}</strong>
                <div className={styles.lane} aria-hidden="true">
                  {periods.map((slot) => (
                    <span
                      key={slot.start}
                      data-kind={slot.kind}
                      style={
                        {
                          '--left': `${(100 * (minutes(slot.start) - first)) / (last - first)}%`,
                          '--width': `${(100 * (minutes(slot.end) - minutes(slot.start))) / (last - first)}%`,
                        } as CSSProperties
                      }
                    />
                  ))}
                </div>
                <div className={styles.times}>
                  {periods.length ? (
                    periods.map((slot) => (
                      <span
                        className={styles.period}
                        key={slot.start}
                        data-kind={slot.kind}
                      >
                        <b>
                          {slot.start}–{slot.end}
                        </b>
                        <small>{shiftLabel(slot)}</small>
                      </span>
                    ))
                  ) : (
                    <span className={styles.off}>未排班</span>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function PlanOverview({
  plan,
  actions,
  onBack,
  onDetail,
  onWeek,
}: {
  plan: Plan;
  actions: ReactNode;
  onBack: () => void;
  onDetail: () => void;
  onWeek: () => void;
}) {
  const staff = plan.staff_summary || [];
  const projects = plan.project_summary || [];
  return (
    <section aria-label="计划排班概览" className={styles.overview}>
      <div className={styles.summaryHead}>
        <Button
          type="text"
          aria-label="计划列表"
          className={styles.back}
          icon={<ArrowLeftOutlined />}
          onClick={onBack}
        >
          计划列表
        </Button>
        <div className={styles.planHeadline}>
          <div className={styles.planIdentity}>
            <div className={styles.breadcrumb}>
              <ApartmentOutlined />
              {[plan.company, plan.department].filter(Boolean).join(' / ')}
            </div>
            <h2>
              {plan.plan_title}
              <Tag
                className={styles.state}
                data-enabled={Boolean(plan.enabled)}
              >
                {plan.enabled ? '启用' : '停用'}
              </Tag>
            </h2>
          </div>
          {actions}
        </div>
        <div className={styles.facts}>
          <div>
            <span className={styles.label}>
              <CalendarOutlined />
              有效期
            </span>
            <strong>
              {plan.starts_on} <span>至</span> {plan.ends_on}
            </strong>
          </div>
          <div>
            <span className={styles.label}>
              <TeamOutlined />
              适用人员
            </span>
            <strong>
              {staff.length ? staff.join('、') : `${plan.people_count} 人`}
              {plan.people_count > staff.length && staff.length
                ? ` 等 ${plan.people_count} 人`
                : ''}
            </strong>
          </div>
          <div>
            <span className={styles.label}>
              <MedicineBoxOutlined />
              涉及项目
            </span>
            <strong>{projects.length ? projects.join('、') : '—'}</strong>
          </div>
        </div>
      </div>
      {planExpiry(plan) && (
        <Alert
          showIcon
          type="warning"
          title={planExpiry(plan) + ' · ' + plan.ends_on}
          description={`请核对 ${dayjs(plan.ends_on).add(1, 'day').format('YYYY-MM-DD')} 起的排班明细。若无接续班次，${plan.can_create ? '可复制计划，调整有效期后预览并生成班次。' : '请联系排班负责人安排。'}`}
        />
      )}
      <WeekChart
        slots={plan.weekly_slots}
        total={plan.slots_count}
        onFull={onWeek}
      />
      <footer className={styles.foot}>
        <span>
          <ClockCircleOutlined />
          计划版本 {plan.revision}
        </span>
        <Button
          size="small"
          type="link"
          icon={<FileTextOutlined />}
          onClick={onDetail}
        >
          计划详情
        </Button>
      </footer>
    </section>
  );
}
