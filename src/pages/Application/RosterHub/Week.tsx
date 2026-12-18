import {
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  MedicineBoxOutlined,
  PlusOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Button,
  Dropdown,
  Empty,
  Input,
  Progress,
  Space,
  Tag,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { type Action, actions } from '../RosterSlots/service';
import type { Flow } from './Batch';
import s from './Roster.module.css';
import {
  type Board,
  type Coverage,
  clock,
  type Finding,
  iso,
  type Plan,
  type Slot,
  summarize,
  title,
} from './service';

type Props = {
  board: Board;
  today: string;
  tab: string;
  setTab: (s: string) => void;
  active?: Plan;
  action: (f: Flow) => void;
  detail: (name: string) => void;
  handle: (f: Finding) => void;
  change: (r: Slot, a: Action) => void;
};
function entryActions(row: Slot) {
  const available = ['Work', 'Duty'].includes(row.work_kind);
  const list: Action[] = row.can_edit_projects ? ['projects'] : [];
  if (row.can_edit) {
    if (!row.enabled) list.push('enable');
    else {
      if (available) list.push('replace', 'swap');
      list.push('adjust', 'disable');
    }
  }
  return list;
}
const ranges = (start: string) =>
  Array.from('一二三四五六日', (v, i) => ({
    date: iso(dayjs(start).add(i, 'day')),
    week: '周' + v,
  }));
const percent = (r: Slot) =>
  r.minutes != null && r.available_minutes
    ? Math.round((r.minutes / r.available_minutes) * 100)
    : null;
function Shift({ r, open }: { r: Slot; open: () => void }) {
  const capacity = percent(r);
  return (
    <Tooltip
      title={
        r.plan_title +
        ' · ' +
        (r.projects.map((x) => x.label).join('、') || title(r.work_kind))
      }
    >
      <button
        className={s.cell}
        type="button"
        onClick={open}
        data-state={
          !r.enabled || !r.available_minutes
            ? 'closed'
            : r.changed
              ? 'adjusted'
              : 'active'
        }
      >
        <span className={s.cellTitle}>
          <strong>{clock(r)}</strong>
          {!r.enabled ? '停用' : title(r.work_kind)}
        </span>
        {r.enabled && r.projects.length ? (
          <span>
            {r.projects.length} 项
            {r.booked != null ? ' · ' + r.booked + ' 预约' : ''}
            {capacity != null ? ' · ' + capacity + '%' : ''}
          </span>
        ) : null}
        {!!r.hr_impacts.length && <span className={s.bad}>人事占用</span>}
        {r.enabled && capacity != null ? (
          <span className={s.track}>
            <i style={{ width: capacity + '%' }} />
          </span>
        ) : null}
      </button>
    </Tooltip>
  );
}

export default function Week({
  board: b,
  today,
  tab,
  setTab,
  active,
  action,
  detail,
  handle,
  change,
}: Props) {
  const [keyword, search] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = () =>
      el.style.setProperty(
        '--roster-height',
        Math.max(
          236,
          window.innerHeight -
            el.getBoundingClientRect().top -
            window.scrollY -
            58,
        ) + 'px',
      );
    size();
    const ob =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(size);
    if (el.parentElement?.parentElement)
      ob?.observe(el.parentElement.parentElement);
    window.addEventListener('resize', size);
    return () => {
      ob?.disconnect();
      window.removeEventListener('resize', size);
    };
  }, [tab, b]);
  const dates = ranges(b.start);
  const staff = b.staff.filter(
    (x) =>
      !keyword ||
      [x.value, x.label].some((t) =>
        t.toLowerCase().includes(keyword.toLowerCase()),
      ),
  );
  const missing = b.rules.filter((x) => x.state === 'missing').length;
  const gaps = b.coverage.filter((p) => !p.days.length);
  const labels = new Map(b.staff.map((x) => [x.value, x.label]));
  const totals = summarize(b);
  const metrics = [
    ['排班人员', b.staff.length, 'week', <TeamOutlined key="staff" />],
    [
      '实际工作班次',
      totals.shifts,
      'manage',
      <CheckCircleOutlined key="work" />,
    ],
    [
      '可见预约',
      totals.booked ?? '受限',
      'analysis',
      <ClockCircleOutlined key="booked" />,
    ],
    ['未生成时段', missing, 'issues', <CalendarOutlined key="missing" />],
    [
      '未覆盖项目',
      gaps.length,
      'analysis',
      <MedicineBoxOutlined key="projects" />,
    ],
  ] as const;
  const entries = new Map<string, Slot[]>(),
    rules = new Map<string, Board['rules']>();
  for (const r of b.rows) {
    const k = r.therapist + '|' + r.work_date;
    entries.set(k, [...(entries.get(k) || []), r]);
  }
  for (const r of b.rules) {
    const k = r.therapist + '|' + r.date;
    rules.set(k, [...(rules.get(k) || []), r]);
  }
  if (tab === 'issues')
    return (
      <div className={s.frame}>
        <div className={s.toolbar}>
          <h3>排班异常 · {b.issues.length}</h3>
          <span className={s.muted}>
            按当前科室与所选周核对，调整不会覆盖已完成记录
          </span>
        </div>
        <div className={s.data}>
          <ProTable<Finding>
            rowKey={(_, i) => String(i)}
            cardProps={false}
            search={false}
            options={false}
            toolBarRender={false}
            dataSource={b.issues}
            size="middle"
            pagination={{ pageSize: 12, hideOnSinglePage: true }}
            scroll={{ x: 670 }}
            columns={[
              {
                title: '类型',
                width: 115,
                render: (_, r) => <Tag color="orange">{r.kind}</Tag>,
              },
              {
                title: '人员与日期',
                width: 145,
                render: (_, r) => (
                  <>
                    {labels.get(r.therapist || '') || '科室'}
                    <span className={s.sub}>{r.date}</span>
                  </>
                ),
              },
              {
                title: '核对事项',
                render: (_, r) => (
                  <>
                    {r.text}
                    <span className={s.sub}>
                      {b.plans.find((p) => p.name === r.plan)?.label}
                    </span>
                  </>
                ),
              },
              {
                title: '操作',
                width: 135,
                render: (_, r) => (
                  <Button type="link" size="small" onClick={() => handle(r)}>
                    {
                      (
                        {
                          detail: '查看班次',
                          generate: '预览排班',
                          coverage: '查看项目',
                          plan: '查看计划',
                          roll: '查看续排',
                          add: '临时补班',
                          qualifications: '核对资质',
                        } as Record<string, string>
                      )[r.target]
                    }
                  </Button>
                ),
              },
            ]}
          />
        </div>
      </div>
    );
  if (tab === 'analysis')
    return (
      <div className={s.stack}>
        <section className={s.box}>
          <div className={s.between}>
            <h3>
              项目覆盖 · {b.coverage.length - gaps.length} / {b.coverage.length}
            </h3>
            <span className={s.muted}>
              按本周实际已核验班次统计，扣除人事占用。具体预约仍需核对连续时长、患者与资源。
            </span>
          </div>
          <ProTable<Coverage>
            rowKey="value"
            search={false}
            toolBarRender={false}
            options={false}
            size="small"
            cardProps={false}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            dataSource={[...b.coverage].sort(
              (a, c) => a.days.length - c.days.length,
            )}
            scroll={{ x: 790 }}
            columns={[
              { title: '治疗项目', dataIndex: 'label', width: 205 },
              ...dates.map(({ date, week }) => ({
                title: week + ' ' + date.slice(8),
                width: 78,
                render: (_: unknown, r: Coverage) =>
                  r.days.includes(date) ? (
                    <span className={s.good}>已排</span>
                  ) : (
                    <span className={s.muted}>—</span>
                  ),
              })),
              {
                title: '覆盖天数',
                width: 82,
                render: (_, r) => (
                  <Tag color={r.days.length ? 'cyan' : 'orange'}>
                    {r.days.length} 天
                  </Tag>
                ),
              },
              {
                title: '操作',
                width: 82,
                render: (_, r) =>
                  active?.can_generate ? (
                    <Button
                      type="link"
                      size="small"
                      onClick={() =>
                        action({
                          plan: active,
                          mode: 'add',
                          projects: [r.value],
                        })
                      }
                    >
                      补排
                    </Button>
                  ) : (
                    '—'
                  ),
              },
            ]}
          />
        </section>
        <section className={s.box}>
          <h3>人员负荷</h3>
          <span className={s.muted}>
            根据当前账号可见的主治疗师任务计算。同一时段的团体预约合并计时，不含已取消和协作任务。
            {!b.can_load && ' 当前无任务读取权限。'}
          </span>
          <ProTable
            rowKey="value"
            options={false}
            search={false}
            toolBarRender={false}
            cardProps={false}
            size="small"
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            scroll={{ x: 620 }}
            dataSource={b.staff.map((person) => ({
              ...person,
              ...summarize(b, person.value),
            }))}
            columns={[
              { title: '治疗师', dataIndex: 'label' },
              { title: '工作班次', dataIndex: 'shifts' },
              { title: '有效分钟', dataIndex: 'available' },
              { title: '预约数', dataIndex: 'booked' },
              {
                title: '占用分钟',
                render: (_, r) => (b.can_load ? r.minutes : '—'),
              },
              {
                title: '时间占用率',
                width: 196,
                render: (_, r) =>
                  r.percent != null ? (
                    <Progress
                      percent={r.percent}
                      size="small"
                      strokeColor="#238477"
                    />
                  ) : (
                    '—'
                  ),
              },
            ]}
          />
        </section>
      </div>
    );
  if (tab === 'manage')
    return (
      <div className={s.frame}>
        <div className={s.toolbar}>
          <h3>调班管理 · {b.rows.length} 个班次</h3>
          <span className={s.muted}>
            未开始班次可调整人员或时间，进行中只能追加项目。历史可在详情中查看。
          </span>
        </div>
        <div className={s.data}>
          <ProTable<Slot>
            options={false}
            search={false}
            toolBarRender={false}
            cardProps={false}
            rowKey="name"
            pagination={{ pageSize: 12, hideOnSinglePage: true }}
            dataSource={b.rows}
            size="middle"
            scroll={{ x: 710 }}
            columns={[
              { title: '治疗师', dataIndex: 'person', width: 140 },
              {
                title: '班次',
                width: 174,
                render: (_, r) => (
                  <>
                    {r.work_date} <b>{title(r.work_kind)}</b>
                    <span className={s.sub}>{clock(r)}</span>
                  </>
                ),
              },
              {
                title: '计划 / 项目',
                render: (_, r) => (
                  <>
                    {r.plan_title}
                    <span className={s.sub}>
                      第 {r.plan_revision} 版 · {r.projects.length} 个项目
                    </span>
                  </>
                ),
              },
              {
                title: '状态',
                width: 96,
                render: (_, r) => (
                  <Tag color={r.enabled ? 'cyan' : 'default'}>
                    {r.enabled
                      ? {
                          Ongoing: '进行中',
                          Pending: '待开始',
                          Ended: '已结束',
                        }[r.progress as 'Pending']
                      : '已停用'}
                  </Tag>
                ),
              },
              {
                title: '操作',
                width: 164,
                render: (_, r) => (
                  <Space size={2}>
                    <Button
                      type="link"
                      size="small"
                      onClick={() => detail(r.name)}
                    >
                      详情
                    </Button>
                    {entryActions(r).length > 0 && (
                      <Dropdown
                        trigger={['click']}
                        menu={{
                          items: entryActions(r).map((k) => ({
                            key: k,
                            label: actions[k],
                          })),
                          onClick: ({ key }) => change(r, key as Action),
                        }}
                      >
                        <Button size="small">变更班次</Button>
                      </Dropdown>
                    )}
                  </Space>
                ),
              },
            ]}
          />
        </div>
      </div>
    );
  const first =
    b.issues.find((r) => r.target === 'generate' && r.plan === active?.name) ||
    b.issues.find((r) => r.target === 'generate') ||
    b.issues[0];
  const remaining = b.rules.filter(
    (r) => r.state === 'missing' && !r.passed,
  ).length;
  const projects = new Map(b.coverage.map((p) => [p.value, p.label]));
  const issuePlan = b.plans.find((p) => p.name === first?.plan);
  return (
    <div className={s.stack}>
      <div className={s.kpis}>
        {metrics.map(([label, n, page, icon], i) => (
          <button
            className={s.metric}
            type="button"
            key={label}
            data-warn={i >= 3 && !!n}
            onClick={() => setTab(page)}
          >
            <span className={s.symbol}>{icon}</span>
            {label}
            <strong>{n}</strong>
          </button>
        ))}
      </div>
      {first && (
        <div className={s.notice}>
          <Space>
            <ExclamationCircleOutlined />
            <span>
              <strong>{first.kind}　</strong>
              {first.target === 'generate'
                ? `全科本周 ${missing} 个计划时段未生成，其中 ${remaining} 个尚未开始。`
                : first.text}
            </span>
          </Space>
          <Space wrap>
            {first.target === 'generate' && issuePlan?.can_generate && (
              <Button size="small" onClick={() => handle(first)}>
                {issuePlan.name === active?.name
                  ? '预览排班'
                  : '预览 ' + issuePlan.label}
              </Button>
            )}
            <button
              type="button"
              className={s.link}
              onClick={() => setTab('issues')}
            >
              全部异常 {b.issues.length} ›
            </button>
          </Space>
        </div>
      )}
      <ProCard className={s.frame} styles={{ body: { padding: 0 } }}>
        <div className={s.toolbar}>
          <div className={s.actions}>
            <h3>人员周排班</h3>
            <Input.Search
              allowClear
              placeholder="搜索治疗师"
              style={{ width: 176 }}
              value={keyword}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className={s.legend}>
            <span>
              <i style={{ color: '#319681', background: '#eaf7f2' }} />
              已排班
            </span>
            <span>
              <i
                style={{
                  color: '#c68f40',
                  borderStyle: 'dashed',
                  background: '#fff7e5',
                }}
              />
              计划待生成
            </span>
            <span>
              <i style={{ color: '#5f93c4', background: '#f0f6ff' }} />
              人工调整
            </span>
            <span>
              <i style={{ color: '#8ba0b0', background: '#f3f6f9' }} />
              非工作 / 停用
            </span>
          </div>
        </div>
        <div ref={ref} className={s.grid}>
          <table aria-label="人员周排班表">
            <thead>
              <tr>
                <th>治疗师 / 负荷</th>
                {dates.map((d) => (
                  <th key={d.date} data-current={d.date === today}>
                    {d.week}
                    <b>{d.date.slice(5)}</b>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {staff.map((u) => {
                const info = summarize(b, u.value);
                return (
                  <tr key={u.value}>
                    <th>
                      <b>{u.label}</b>
                      <span className={s.sub}>
                        {info.shifts} 个班次 ·{' '}
                        {Number((info.available / 60).toFixed(1))} h
                      </span>
                      {info.percent != null && (
                        <>
                          <Progress
                            percent={info.percent}
                            strokeColor="#2b8d7a"
                            size="small"
                            showInfo={false}
                          />
                          <span className={s.muted}>已占 {info.percent}%</span>
                        </>
                      )}
                    </th>
                    {dates.map(({ date }) => {
                      const k = u.value + '|' + date,
                        slots = entries.get(k) || [],
                        pending =
                          rules.get(k)?.filter((r) => r.state === 'missing') ||
                          [];
                      const canPlan =
                        active?.staff.some((r) => r.value === u.value) &&
                        active?.can_generate &&
                        date >= today &&
                        date >= active.starts_on &&
                        date <= active.ends_on;
                      return (
                        <td key={date} data-current={date === today}>
                          {slots.map((r) => (
                            <Shift
                              key={r.name}
                              r={r}
                              open={() => detail(r.name)}
                            />
                          ))}
                          {pending.map((r) => (
                            <Tooltip
                              key={r.plan + r.start}
                              title={
                                <div>
                                  {
                                    b.plans.find((p) => p.name === r.plan)
                                      ?.label
                                  }
                                  <br />
                                  {r.projects
                                    .map((p) => projects.get(p) || p)
                                    .join('、')}
                                </div>
                              }
                            >
                              <button
                                className={s.cell}
                                data-state="missing"
                                type="button"
                                onClick={() =>
                                  handle({
                                    kind: '',
                                    text: '',
                                    plan: r.plan,
                                    target:
                                      r.passed && date === today
                                        ? 'add'
                                        : r.passed
                                          ? 'plan'
                                          : 'generate',
                                    therapist: u.value,
                                    date,
                                  })
                                }
                              >
                                <strong>
                                  {r.start}–{r.end}
                                </strong>
                                <span>
                                  {title(r.kind)} · {r.projects.length} 项
                                </span>
                                <span>
                                  {r.passed ? '已过开始时间' : '待生成'}
                                </span>
                              </button>
                            </Tooltip>
                          ))}
                          {canPlan ? (
                            <button
                              type="button"
                              className={s.action}
                              aria-label={'为' + u.label + '在' + date + '补班'}
                              onClick={() =>
                                action({
                                  mode: 'add',
                                  plan: active,
                                  user: u.value,
                                  date,
                                })
                              }
                            >
                              <PlusOutlined />
                              补班
                            </button>
                          ) : !slots.length && !pending.length ? (
                            <span className={s.muted}>—</span>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!staff.length && (
            <Empty
              description={
                keyword ? '未找到治疗师' : '本周暂无人员排班，请核对科室和计划'
              }
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          )}
        </div>
        <div className={s.footer}>
          <div className={s.between}>
            <span className={s.muted}>
              共 {staff.length} 人 ·
              仅实际生成的工作班次用于预约，时间占用率按可见预约计算。
            </span>
            <Button type="link" size="small" onClick={() => setTab('analysis')}>
              查看项目覆盖与负荷 →
            </Button>
          </div>
        </div>
      </ProCard>
    </div>
  );
}
