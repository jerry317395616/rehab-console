import {
  CalendarOutlined,
  DownOutlined,
  LeftOutlined,
  RightOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { ProCard, ProTable } from '@ant-design/pro-components';
import { history } from '@umijs/max';
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Dropdown,
  Empty,
  Grid,
  Input,
  Progress,
  Segmented,
  Space,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { Routes } from './Handoff';
import {
  active,
  api,
  type Board,
  clock,
  type Editor,
  errorMessage,
  type Links,
  link,
  type Member,
  type Project,
  period,
  personName,
  roles,
  times,
} from './service';
import s from './Team.module.css';

const basic = {
  size: 'small' as const,
  cardProps: false as const,
  options: false as const,
  search: false as const,
  toolBarRender: false as const,
  pagination: false as const,
};
const category = (m: Member, d: string) =>
  active(m, d) ? '在组' : m.valid_from > d ? '待入组' : '已结束';
const kinds: Record<string, string> = {
  Work: '上班',
  Duty: '值班',
  Leave: '请假',
  Rest: '调休',
  Travel: '出差',
};
function History({ name }: { name: string }) {
  const [items, set] =
      useState<
        { name: string; actor: string; creation: string; content: string }[]
      >(),
    [error, fail] = useState('');
  useEffect(() => {
    let live = true;
    api<NonNullable<typeof items>>('get_history', { name })
      .then((rows) => {
        if (live) set(rows);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [name]);
  return error ? (
    <Alert type="error" title={error} />
  ) : (
    <ProTable
      {...basic}
      rowKey="name"
      loading={!items}
      dataSource={items || []}
      scroll={{ x: 550 }}
      columns={[
        {
          title: '时间',
          width: 160,
          render: (_, r) => r.creation.slice(0, 16),
        },
        { title: '操作账号', dataIndex: 'actor', width: 162 },
        { title: '变更记录', dataIndex: 'content' },
      ]}
    />
  );
}
function Coverage({ data, links }: { data: Board; links: Links }) {
  const [project, inspect] = useState<Project>(),
    [term, search] = useState(''),
    [gaps, filter] = useState('全部');
  if (!data.projects)
    return (
      <Alert
        showIcon
        type="info"
        title="成员或项目资料读取权限不足，未汇总覆盖数据。"
      />
    );
  const stats = (p: Project) => {
    const candidates = p.people.filter((r) => !r.reason),
      scheduled = candidates.filter((r) => r.scheduled).length;
    return {
      count: candidates.length,
      scheduled,
      status: !data.team.enabled
        ? '组已停用'
        : !candidates.length
          ? '无匹配人员'
          : data.slots === null
            ? '排班受限'
            : scheduled
              ? '有已核验班次'
              : '尚未排班',
    };
  };
  const rows = data.projects
    .filter(
      (p) => p.label.includes(term.trim()) || p.value.includes(term.trim()),
    )
    .filter(
      (p) =>
        gaps === '全部' || ['无匹配人员', '尚未排班'].includes(stats(p).status),
    );
  return (
    <div className={s.stack}>
      <div className={s.line}>
        <Space wrap>
          <Input.Search
            allowClear
            value={term}
            placeholder="搜索项目名称或编号"
            onChange={(e) => search(e.target.value)}
            style={{ width: 218 }}
          />
          <Segmented
            options={['全部', '待处理']}
            value={gaps}
            onChange={filter}
          />
        </Space>
        {links.projects && (
          <Button
            onClick={() => links.projects && history.push(links.projects)}
          >
            人员项目对照
          </Button>
        )}
      </div>
      <span className={s.dim}>
        按所选日在组成员的项目授权、岗位和资质初筛。当天取当前时刻，其他日期取中午。实际可约时段以预约核验为准。
      </span>
      <ProTable<Project>
        {...basic}
        rowKey="value"
        dataSource={rows}
        scroll={{ x: 605 }}
        columns={[
          {
            title: '治疗项目',
            dataIndex: 'label',
            render: (_, p) => (
              <button
                type="button"
                className={s.link}
                onClick={() => inspect(p)}
              >
                {p.label}
              </button>
            ),
          },
          {
            title: '匹配人员',
            width: 90,
            render: (_, p) => stats(p).count + ' 人',
          },
          {
            title: '已排人员',
            width: 90,
            render: (_, p) =>
              data.slots ? stats(p).scheduled + ' 人' : '受限',
          },
          {
            title: '覆盖状态',
            width: 134,
            render: (_, p) => (
              <Tag
                color={
                  stats(p).scheduled
                    ? 'success'
                    : stats(p).count
                      ? 'warning'
                      : 'default'
                }
              >
                {stats(p).status}
              </Tag>
            ),
          },
          {
            title: '操作',
            width: 82,
            render: (_, p) => (
              <Button type="link" size="small" onClick={() => inspect(p)}>
                核对人员
              </Button>
            ),
          },
        ]}
      />
      {project && (
        <Drawer
          title={project.label}
          open
          size="min(510px,100vw)"
          onClose={() => inspect(undefined)}
        >
          <div className={s.stack}>
            <strong>{data.date}　项目覆盖核对</strong>
            {project.people.map((r) => (
              <div className={s.summary} key={r.therapist}>
                <strong>{r.person}</strong>
                <span className={r.reason ? s.caution : s.good}>
                  {r.reason ||
                    (r.scheduled == null
                      ? '排班受限'
                      : r.scheduled
                        ? '已排班'
                        : '符合初筛，尚无已核验班次')}
                </span>
              </div>
            ))}
            {!project.people.length && (
              <Empty description="所选日期没有在组成员" />
            )}
            {links.plans && (
              <Button
                onClick={() =>
                  history.push(link(links.plans || '', { day: data.date }))
                }
              >
                前往排班管理
              </Button>
            )}
          </div>
        </Drawer>
      )}
    </div>
  );
}
function Schedule({
  data,
  links,
  change,
}: {
  data: Board;
  links: Links;
  change: (v: string) => void;
}) {
  if (!data.slots)
    return <Alert type="info" title="当前账号无权查看排班明细。" />;
  const dates = Array.from({ length: 7 }, (_, i) =>
    dayjs(data.first).add(i, 'day').format('YYYY-MM-DD'),
  );
  const staff = Array.from(
    new Map(
      data.team.members
        .filter((m) => m.therapist && dates.some((d) => active(m, d)))
        .map((m) => [m.therapist, m]),
    ).values(),
  );
  return (
    <div className={s.stack}>
      <div className={s.line}>
        <span className={s.dim}>
          只显示在组日期内的实际班次，已扣除请假、调休等不可用时间。
        </span>
        {links.plans && (
          <Button
            icon={<CalendarOutlined />}
            onClick={() =>
              history.push(link(links.plans || '', { day: data.date }))
            }
          >
            排班与补班
          </Button>
        )}
      </div>
      <div className={s.scroll}>
        <table className={s.calendar}>
          <thead>
            <tr>
              <th>治疗师</th>
              {dates.map((d, i) => (
                <th key={d} data-selected={d === data.date}>
                  <button
                    type="button"
                    className={s.link}
                    onClick={() => change(d)}
                  >
                    周{'一二三四五六日'[i]} {d.slice(5)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {staff.map((m) => (
              <tr key={m.therapist}>
                <th>{personName(m)}</th>
                {dates.map((d) => {
                  const rows =
                    data.slots?.filter(
                      (r) => r.date === d && r.therapist === m.therapist,
                    ) || [];
                  const current = data.team.members.some(
                    (r) => r.therapist === m.therapist && active(r, d),
                  );
                  return (
                    <td key={d} data-selected={data.date === d}>
                      {rows.length ? (
                        rows.map((r) => (
                          <button
                            key={r.starts_at}
                            type="button"
                            disabled={!links.shifts}
                            className={s.slot}
                            data-off={!r.available}
                            onClick={() =>
                              history.push(
                                link(links.shifts || '', {
                                  day: d,
                                  keyword: personName(m),
                                }),
                              )
                            }
                          >
                            <strong>{clock(r)}</strong>
                            <span>
                              {kinds[r.kind] || r.kind} · {r.projects.length} 项
                            </span>
                            <span>
                              {r.affected ? '出勤有变动' : times(r.available)}
                            </span>
                          </button>
                        ))
                      ) : (
                        <span className={s.dim}>
                          {current ? '未排班' : '不在组'}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!staff.length && <Empty description="本周没有在组成员" />}
      </div>
    </div>
  );
}

export default function Workspace({
  data,
  links,
  today,
  tab,
  openTab,
  edit,
  change,
}: {
  data: Board;
  links: Links;
  today: string;
  tab: string;
  openTab: (tab: string) => void;
  edit: (e: Editor) => void;
  change: (d: string) => void;
}) {
  const { team, slots, stats, date } = data;
  const [mode, filter] = useState('在组'),
    [keyword, search] = useState(''),
    [detail, inspect] = useState<Member>();
  const mobile = !Grid.useBreakpoint().md;
  const write = team.can_edit;
  const go = (action: Editor['action'], member?: Member) =>
    edit({ action, member, team });
  const rows = team.members.filter(
    (m) =>
      (mode === '全部' || mode === category(m, date)) &&
      [personName(m), m.therapist].some((v) =>
        v?.toLowerCase().includes(keyword.trim().toLowerCase()),
      ),
  );
  const figures = Object.values(stats);
  const numbers = [
    ['在组成员', team.members.filter((m) => active(m, date)).length],
    ['实际排班人数', slots ? figures.filter((v) => v.on_duty).length : '受限'],
    [
      '当日预约',
      data.can_load ? figures.reduce((n, r) => n + (r.booked || 0), 0) : '受限',
    ],
    ['当前未结派工', data.pending ?? '受限'],
  ];
  const summary = team.hidden_links
    ? '部分人员无权查看，成员与工作量仅统计可见数据。'
    : '';
  const stat = (m: Member) =>
    active(m, date) ? stats[m.therapist] : undefined;
  return (
    <ProCard className={s.panel} styles={{ body: { padding: 0 } }}>
      <div className={s.work}>
        <div className={s.head}>
          <div className={s.line}>
            <Space>
              <span className={s.symbol}>
                <TeamOutlined />
              </span>
              <div>
                <div className={s.inline}>
                  <h2>{team.team_name}</h2>
                  <Tag color={team.enabled ? 'success' : 'default'}>
                    {team.enabled ? '启用' : '停用'}
                  </Tag>
                </div>
                <div className={s.dim}>
                  {team.company} · {team.department}　组长 {team.leader}
                </div>
              </div>
            </Space>
            {write && (
              <Space>
                <Button onClick={() => go('edit')}>编辑治疗组</Button>
                <Dropdown
                  trigger={['click']}
                  menu={{
                    items: [
                      { key: 'leader', label: '更换组长' },
                      {
                        key: 'state',
                        label: team.enabled ? '停用治疗组' : '启用治疗组',
                      },
                    ],
                    onClick: ({ key }) => go(key as Editor['action']),
                  }}
                >
                  <Button>
                    更多 <DownOutlined />
                  </Button>
                </Dropdown>
              </Space>
            )}
          </div>
          {team.notes && <div className={s.dim}>{team.notes}</div>}
          <div className={s.line}>
            <Space.Compact>
              <Button
                aria-label="前一天"
                icon={<LeftOutlined />}
                onClick={() =>
                  change(dayjs(date).subtract(1, 'day').format('YYYY-MM-DD'))
                }
              />
              <DatePicker
                aria-label="工作日期"
                allowClear={false}
                value={dayjs(date)}
                onChange={(d) => d && change(d.format('YYYY-MM-DD'))}
              />
              <Button
                aria-label="后一天"
                icon={<RightOutlined />}
                onClick={() =>
                  change(dayjs(date).add(1, 'day').format('YYYY-MM-DD'))
                }
              />
              <Button onClick={() => change(today)}>今天</Button>
            </Space.Compact>
            <Routes team={team.name} day={date} links={links} />
          </div>
          <div className={s.grid}>
            {numbers.map(([label, n]) => (
              <div key={label} className={s.stat}>
                <span>{label}</span>
                <b>{n}</b>
              </div>
            ))}
          </div>
          {(summary || !!data.alerts.length) && (
            <Alert
              type="warning"
              showIcon
              title={
                <Tooltip
                  title={[summary, ...data.alerts].filter(Boolean).join('；')}
                >
                  {summary || data.alerts[0]}{' '}
                  {data.alerts.length > 1
                    ? '（共 ' + data.alerts.length + ' 项）'
                    : ''}
                </Tooltip>
              }
            />
          )}
        </div>
        <Tabs
          size="small"
          activeKey={tab}
          onChange={openTab}
          items={[
            { key: 'members', label: '成员管理' },
            { key: 'coverage', label: '项目覆盖' },
            { key: 'schedule', label: '排班日程' },
            { key: 'history', label: '操作记录' },
          ]}
        />
        <div className={s.body}>
          {tab === 'history' ? (
            <History name={team.name || ''} />
          ) : tab === 'coverage' ? (
            <Coverage data={data} links={links} />
          ) : tab === 'schedule' ? (
            <Schedule data={data} links={links} change={change} />
          ) : (
            <div className={s.stack}>
              <div className={s.line}>
                <Space wrap>
                  <Segmented
                    options={['在组', '待入组', '已结束', '全部']}
                    value={mode}
                    onChange={filter}
                  />
                  <Input.Search
                    allowClear
                    value={keyword}
                    onChange={(e) => search(e.target.value)}
                    placeholder="搜索成员"
                    style={{ width: 168 }}
                  />
                </Space>
                {write && (
                  <Button type="primary" onClick={() => go('members')}>
                    管理成员
                  </Button>
                )}
              </div>
              <ProTable<Member>
                {...basic}
                className={s.members}
                rowKey={(m) => m.name || m.therapist}
                dataSource={rows}
                scroll={mobile ? undefined : { x: 785 }}
                locale={{ emptyText: '所选条件下暂无成员' }}
                columns={[
                  {
                    title: '治疗师 / 职责',
                    width: 144,
                    render: (_, m) => (
                      <>
                        <button
                          type="button"
                          className={s.link}
                          onClick={() => inspect(m)}
                        >
                          {personName(m)}
                        </button>
                        <span className={s.sub}>
                          {m.therapist && team.team_lead === m.therapist
                            ? m.member_role === 'Member'
                              ? '组长'
                              : '组长 · '
                            : ''}
                          {!(
                            m.therapist &&
                            team.team_lead === m.therapist &&
                            m.member_role === 'Member'
                          ) && roles[m.member_role]}{' '}
                          {m.mentor_label ? ' · 带教 ' + m.mentor_label : ''}
                        </span>
                      </>
                    ),
                  },
                  {
                    title: '当日排班',
                    render: (_, m) => {
                      const shifts = slots?.filter(
                        (r) => r.therapist === m.therapist && r.date === date,
                      );
                      return !stat(m) ? (
                        category(m, date)
                      ) : !shifts ? (
                        '受限'
                      ) : shifts.length ? (
                        shifts.map((r) => (
                          <div key={r.starts_at}>
                            {clock(r)} <small>{kinds[r.kind]}</small>
                          </div>
                        ))
                      ) : (
                        <span className={s.dim}>未排班</span>
                      );
                    },
                  },
                  {
                    title: '预约 / 待执行',
                    width: 112,
                    render: (_, m) =>
                      !stat(m)
                        ? '—'
                        : data.can_load
                          ? stat(m)?.booked + ' / ' + stat(m)?.pending
                          : '受限',
                  },
                  {
                    title: '已占 / 有效工时',
                    width: 162,
                    render: (_, m) => {
                      const v = stat(m);
                      if (!v) return '—';
                      if (v.available === null || v.used === null)
                        return '受限';
                      return v.available ? (
                        <>
                          <small>
                            {times(v.used)} / {times(v.available)}
                          </small>
                          <Progress
                            size="small"
                            strokeColor="#258578"
                            percent={Math.round((v.used / v.available) * 100)}
                          />
                        </>
                      ) : (
                        '—'
                      );
                    },
                  },
                  {
                    title: '在组期限',
                    width: 125,
                    render: (_, m) => (
                      <>
                        <div>{m.valid_from}</div>
                        <span className={s.sub}>至 {m.valid_to || '长期'}</span>
                      </>
                    ),
                  },
                  {
                    title: '操作',
                    width: 114,
                    render: (_, m) => (
                      <Space size={0}>
                        <Button
                          type="link"
                          size="small"
                          onClick={() => inspect(m)}
                        >
                          详情
                        </Button>
                        {write && !m.ended && (
                          <Dropdown
                            trigger={['click']}
                            menu={{
                              items: [
                                { key: 'members', label: '调整职责与带教' },
                                ...(active(m, today)
                                  ? [
                                      ...(team.enabled
                                        ? [{ key: 'move', label: '转入其他组' }]
                                        : []),
                                      { key: 'exit', label: '办理退组' },
                                    ]
                                  : []),
                              ],
                              onClick: ({ key }) =>
                                go(key as Editor['action'], m),
                            }}
                          >
                            <Button size="small" type="link">
                              调整
                            </Button>
                          </Dropdown>
                        )}
                      </Space>
                    ),
                  },
                ]}
              />
              <small className={s.dim}>
                负荷按本科室可见的主责预约计算，重叠时段合并计时。当前未结派工不随工作日期变化。
              </small>
            </div>
          )}
        </div>
      </div>
      {detail && (
        <Drawer
          title="成员详情"
          open
          size="min(470px,100vw)"
          onClose={() => inspect(undefined)}
        >
          <div className={s.stack}>
            <h2>{personName(detail)}</h2>
            <div>
              {period(detail)} · {category(detail, date)}
            </div>
            <span>
              {roles[detail.member_role]}　
              {detail.mentor_label ? '带教老师 ' + detail.mentor_label : ''}
            </span>
            <h3>当日排班</h3>
            {!slots
              ? '受限'
              : slots
                  .filter(
                    (r) => r.date === date && r.therapist === detail.therapist,
                  )
                  .map((r) => (
                    <div key={r.starts_at}>
                      {clock(r)} · {kinds[r.kind]} · {times(r.available)}
                    </div>
                  ))}
            {!stat(detail)?.available && slots && <span>暂无有效工作时段</span>}
            <h3>当日项目初筛</h3>
            {data.projects && stat(detail)
              ? data.projects.map((p) => {
                  const who = p.people.find(
                    (r) => r.therapist === detail.therapist,
                  );
                  return (
                    <div className={s.line} key={p.value}>
                      <span>{p.label}</span>
                      <span className={who?.reason ? s.caution : s.good}>
                        {who?.reason ||
                          (who?.scheduled ? '已排班' : '符合初筛')}
                      </span>
                    </div>
                  );
                })
              : '所选日期不在组或无查看权限'}
          </div>
        </Drawer>
      )}
    </ProCard>
  );
}
