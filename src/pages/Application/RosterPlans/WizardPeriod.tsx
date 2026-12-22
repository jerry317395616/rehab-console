import {
  CalendarOutlined,
  LeftOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { ProFormDateRangePicker } from '@ant-design/pro-components';
import { Button, Form, type FormInstance } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import calendar from '../DateRange.module.css';
import styles from './PlanWizard.module.css';

const iso = 'YYYY-MM-DD';
const weekLabels = ['一', '二', '三', '四', '五', '六', '日'];

function MonthPreview({ start, end }: { start: Dayjs; end: Dayjs }) {
  const [offset, setOffset] = useState(0);
  const first = start.startOf('month');
  const last = end.startOf('month');
  const month = first.add(Math.min(offset, last.diff(first, 'month')), 'month');
  const leading = (month.day() + 6) % 7;
  const weeks = Math.ceil((leading + month.daysInMonth()) / 7);
  return (
    <section className={styles.calendar} aria-label="有效日期预览">
      <header>
        <strong>{month.format('YYYY 年 M 月')}</strong>
        {!first.isSame(last, 'month') && (
          <div>
            <Button
              htmlType="button"
              type="text"
              size="small"
              icon={<LeftOutlined />}
              aria-label="预览上一月"
              disabled={month.isSame(first, 'month')}
              onClick={() => setOffset((i) => i - 1)}
            />
            <Button
              htmlType="button"
              type="text"
              size="small"
              icon={<RightOutlined />}
              aria-label="预览下一月"
              disabled={month.isSame(last, 'month')}
              onClick={() => setOffset((i) => i + 1)}
            />
          </div>
        )}
      </header>
      <table aria-label={`${month.format('YYYY年M月')}有效日期`}>
        <thead>
          <tr>
            {weekLabels.map((w) => (
              <th scope="col" key={w}>
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: weeks }, (_, w) => w * 7 - leading + 1).map(
            (weekStart) => (
              <tr key={month.date(weekStart).format(iso)}>
                {weekLabels.map((label, i) => {
                  const n = weekStart + i;
                  if (n < 1 || n > month.daysInMonth())
                    return <td key={label} />;
                  const date = month.date(n);
                  const active =
                    !date.isBefore(start, 'day') && !date.isAfter(end, 'day');
                  const edge =
                    date.isSame(start, 'day') || date.isSame(end, 'day');
                  return (
                    <td
                      key={label}
                      data-in-range={active}
                      data-endpoint={edge}
                      aria-label={`${n}日，${active ? '计划有效期内' : '计划有效期外'}`}
                    >
                      <span>{n}</span>
                    </td>
                  );
                })}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </section>
  );
}

export default function WizardPeriod({
  form,
  siteToday,
  disabled,
  onDirty,
}: {
  form: FormInstance;
  siteToday: string;
  disabled: boolean;
  onDirty: () => void;
}) {
  const dates = Form.useWatch('dates', { form, preserve: true });
  const start = dates?.[0] ? dayjs(dates[0]) : undefined;
  const end = dates?.[1] ? dayjs(dates[1]) : undefined;
  const valid =
    start !== undefined &&
    end !== undefined &&
    start.isValid() &&
    end.isValid() &&
    !end.isBefore(start, 'day');
  const today = dayjs(siteToday);
  const next = today.add(1, 'month').startOf('month');
  const presets = [
    { label: '本月剩余', start: today, end: today.endOf('month') },
    { label: '下个月', start: next, end: next.endOf('month') },
  ];
  return (
    <section
      className={styles.periodCard}
      aria-labelledby="roster-period-title"
    >
      <div className={styles.periodFields}>
        <h3 id="roster-period-title">
          <CalendarOutlined />
          计划有效期
        </h3>
        <ProFormDateRangePicker
          name="dates"
          label="有效日期范围"
          disabled={disabled}
          placeholder={['开始日期', '结束日期']}
          fieldProps={{
            format: iso,
            style: { width: '100%' },
            classNames: { popup: { root: calendar.datePopup } },
          }}
          rules={[
            { required: true, message: '请选择计划的开始日期和结束日期' },
          ]}
        />
        {today.isValid() && !disabled && (
          <fieldset className={styles.presets} aria-label="快捷选择有效期">
            {presets.map((p) => (
              <Button
                htmlType="button"
                key={p.label}
                size="small"
                onClick={() => {
                  form.setFieldValue('dates', [
                    p.start.format(iso),
                    p.end.format(iso),
                  ]);
                  onDirty();
                }}
              >
                {p.label}
              </Button>
            ))}
          </fieldset>
        )}
        {valid && (
          <span className={styles.dayCount}>
            有效期共 <strong>{end.diff(start, 'day') + 1}</strong> 天
          </span>
        )}
      </div>
      {valid && (
        <MonthPreview
          key={`${start.format(iso)}/${end.format(iso)}`}
          start={start}
          end={end}
        />
      )}
    </section>
  );
}
