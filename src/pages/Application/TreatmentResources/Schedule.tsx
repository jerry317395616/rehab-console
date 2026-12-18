import {
  ClockCircleOutlined,
  LeftOutlined,
  RightOutlined,
} from '@ant-design/icons';
import {
  Button,
  DatePicker,
  Empty,
  Segmented,
  Space,
  Tag,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { type Board, days, type Resource, type Usage } from './service';
import s from './workspace.module.css';

export const clock = (v: string) => v.slice(11, 16);
const eventSummary = (e: Usage) => (
  <div>
    {e.running ? '执行中 · ' : ''}
    {dayjs(e.start).format('MM-DD HH:mm')} –{' '}
    {dayjs(e.treatment_end).format('HH:mm')} {e.project || '占用'} {e.therapist}{' '}
    {e.treatment_end !== e.end && ' · 准备至 ' + clock(e.end)}
  </div>
);
export function entries(row: Resource, date: string) {
  const a = dayjs(date).startOf('day'),
    b = a.add(1, 'day');
  return row.events
    .filter((e) => dayjs(e.start).isBefore(b) && dayjs(e.end).isAfter(a))
    .sort((x, y) => x.start.localeCompare(y.start));
}
export function UsageList({ items }: { items: Usage[] }) {
  return items.length ? (
    <div className={s.usage}>
      {items.map((e) => (
        <div key={e.slot_key}>
          <ClockCircleOutlined />
          {eventSummary(e)}
        </div>
      ))}
    </div>
  ) : (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description="所选日期暂无占用记录"
    />
  );
}
function Day({
  row,
  date,
  full,
  onOpen,
}: {
  row: Resource;
  date: string;
  full: boolean;
  onOpen: () => void;
}) {
  const items = entries(row, date);
  const anchor = dayjs(date)
    .startOf('day')
    .add(full ? 0 : 7, 'hour');
  const pos = (t: string) =>
    Math.max(
      0,
      Math.min(
        100,
        dayjs(t).diff(anchor, 'minute', true) / (full ? 14.4 : 7.2),
      ),
    );
  const lanes: number[] = [];
  const events = items.map((e) => {
    const left = pos(e.start),
      right = pos(e.end);
    let lane = lanes.findIndex((v) => v <= left);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = right;
    return { e, lane, left, right };
  });
  const hours = row.profile.hours;
  const weekday = anchor.day() || 7;
  return (
    <div
      className={s.track}
      style={{ height: Math.max(55, lanes.length * 25 + 14) }}
    >
      {!row.enabled || row.profile.bookable === 0 ? (
        <div className={s.closed} />
      ) : hours?.length ? (
        <>
          <div className={s.closed} />
          {hours
            .filter((h) => h.days.includes(weekday))
            .map((h) => (
              <div
                key={h.start}
                className={s.open}
                style={{
                  left: pos(date + ' ' + h.start) + '%',
                  width:
                    pos(date + ' ' + h.end) - pos(date + ' ' + h.start) + '%',
                }}
              />
            ))}
        </>
      ) : null}
      {events.map(({ e, lane, left, right }) => (
        <Tooltip key={e.slot_key} title={eventSummary(e)}>
          <button
            type="button"
            className={s.event}
            data-running={e.running}
            onClick={onOpen}
            aria-label={clock(e.start) + ' 资源占用'}
            style={{
              top: 7 + lane * 25,
              left: left + '%',
              width: right - left + '%',
            }}
          >
            {right - left >= 5.5 ? clock(e.start) : ''}{' '}
            {right - left > 14 ? e.therapist : ''}
          </button>
        </Tooltip>
      ))}
      {!items.length && (
        <span className={s.idle}>
          {row.enabled && row.profile.bookable !== 0 ? '暂无占用' : '未开放'}
        </span>
      )}
    </div>
  );
}

export default function Schedule({
  board,
  rows,
  span,
  onDate,
  onOpen,
}: {
  board: Board;
  rows: Resource[];
  span: number;
  onDate: (date: string | undefined, days: number) => void;
  onOpen: (r: Resource, date?: string) => void;
}) {
  const [kind, setKind] = useState('全部');
  const [page, setPage] = useState(0);
  const [allDay, setAllDay] = useState(false);
  const active = rows.filter(
    (r) =>
      kind === '全部' || (kind === '场地') === (r.resource_type === 'Room'),
  );
  const start = dayjs(board.date);
  const extended =
    span === 1 &&
    active.some((r) =>
      r.events.some(
        (e) =>
          dayjs(e.start).isBefore(start.add(7, 'hour')) ||
          dayjs(e.end).isAfter(start.add(19, 'hour')),
      ),
    );
  const full = allDay || extended;
  const dates = Array.from({ length: span }, (_, i) =>
    start.add(i, 'day').format('YYYY-MM-DD'),
  );
  const step = (n: number) =>
    onDate(start.add(n * span, 'day').format('YYYY-MM-DD'), span);
  const first = page * 30 < active.length ? page * 30 : 0;
  return (
    <>
      <div className={s.period}>
        <Space wrap>
          <Segmented
            value={kind}
            onChange={(v) => {
              setKind(v);
              setPage(0);
            }}
            options={['全部', '场地', '设备']}
          />
          <Segmented
            value={span}
            onChange={(v) => onDate(board.date, v)}
            options={[
              { label: '日', value: 1 },
              { label: '7 天', value: 7 },
            ]}
          />
          <Button
            aria-label="上一周期"
            icon={<LeftOutlined />}
            onClick={() => step(-1)}
          />
          <DatePicker
            allowClear={false}
            value={start}
            disabledDate={(d) =>
              Math.abs(d.diff(dayjs(board.today), 'day')) > 366
            }
            onChange={(v) => v && onDate(v.format('YYYY-MM-DD'), span)}
          />
          <Button
            aria-label="下一周期"
            icon={<RightOutlined />}
            onClick={() => step(1)}
          />
          <Button onClick={() => onDate(undefined, span)}>今天</Button>
          {span === 1 && !extended && (
            <Button type="text" onClick={() => setAllDay((v) => !v)}>
              {full ? '日间' : '全天'}
            </Button>
          )}
        </Space>
        <Space size={4}>
          <Tag color="blue">占用含准备时间</Tag>
          <Tag color="cyan">执行中</Tag>
          <Tag>非开放时段</Tag>
        </Space>
      </div>
      <div className={s.schedule}>
        <div className={s.sheet}>
          <div className={s.sheetHead}>
            <b>资源名称</b>
            {span === 1 ? (
              <div className={s.axis}>
                {Array.from({ length: 12 }, (_, i) =>
                  full ? i * 2 : i + 7,
                ).map((hour) => (
                  <span key={hour}>{String(hour).padStart(2, '0')}:00</span>
                ))}
              </div>
            ) : (
              dates.map((d) => (
                <span key={d}>
                  {d.slice(5)} 周{days[(dayjs(d).day() || 7) - 1]}
                </span>
              ))
            )}
          </div>
          {active.slice(first, first + 30).map((row) => (
            <div className={s.slots} key={row.name}>
              <button
                type="button"
                className={s.fixed}
                onClick={() => onOpen(row)}
              >
                {row.resource_name}
                <small>
                  {row.resource_type === 'Room'
                    ? row.capacity + ' 人 · '
                    : '设备 · '}
                  {row.department}
                </small>
              </button>
              {span === 1 ? (
                <Day
                  row={row}
                  full={full}
                  date={board.date}
                  onOpen={() => onOpen(row)}
                />
              ) : (
                dates.map((date) => {
                  const events = entries(row, date);
                  const closed =
                    !row.enabled ||
                    row.profile.bookable === 0 ||
                    (!!row.profile.hours?.length &&
                      !row.profile.hours.some((h) =>
                        h.days.includes(dayjs(date).day() || 7),
                      ));
                  return (
                    <button
                      type="button"
                      key={date}
                      className={s.cell}
                      data-busy={!!events.length}
                      onClick={() => onOpen(row, date)}
                    >
                      {events.length ? (
                        <>
                          {events.length} 次占用
                          <small>{clock(events[0].start)} 起</small>
                        </>
                      ) : closed ? (
                        '未开放'
                      ) : (
                        '暂无占用'
                      )}
                    </button>
                  );
                })
              )}
            </div>
          ))}
        </div>
        {!active.length && <Empty description="当前范围暂无资源" />}
      </div>
      {active.length > 30 && (
        <Space>
          <Button disabled={!first} onClick={() => setPage(page - 1)}>
            上一页
          </Button>
          {first + 1} – {Math.min(first + 30, active.length)} / {active.length}
          <Button
            disabled={first + 30 >= active.length}
            onClick={() => setPage(first / 30 + 1)}
          >
            下一页
          </Button>
        </Space>
      )}
    </>
  );
}
