import {
  ApartmentOutlined,
  BankOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClusterOutlined,
  CopyOutlined,
  EnvironmentOutlined,
  ExclamationCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import { ProCard, type ProColumns, ProTable } from '@ant-design/pro-components';
import { history } from '@umijs/max';
import {
  Alert,
  Badge,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Grid,
  Input,
  Result,
  Space,
  Spin,
  Tabs,
  Tag,
  Tooltip,
  Tree,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import RoomEditor, { type Editor } from './RoomEditor';
import Schedule, { entries, UsageList } from './Schedule';
import {
  type Area,
  address,
  type Board,
  type Directory,
  days,
  errorMessage,
  fetchBoard,
  inScope,
  type Resource,
  type Scope,
  workspace,
} from './service';
import s from './workspace.module.css';

const colors = {
  使用中: 'processing',
  空闲: 'success',
  受限: 'warning',
  停用: 'default',
} as const;
const labels = {
  Room: '治疗场地',
  Equipment: '治疗设备',
  Area: '治疗区域',
  Schedule: '资源日程',
};
type Tab = keyof typeof labels;
const keyOf = (scope: Scope) =>
  JSON.stringify([scope.company, scope.department, scope.area]);
function State({ row }: { row: Resource }) {
  return (
    <Tooltip title={row.reasons.join(' ')}>
      <Badge status={colors[row.state]} text={row.state} />
    </Tooltip>
  );
}

function DirectoryTree({
  options,
  rows,
  scope,
  select,
}: {
  options: Directory;
  rows: Resource[];
  scope: Scope;
  select: (s: Scope) => void;
}) {
  const [text, setText] = useState('');
  const query = text.trim().toLowerCase();
  const scopes = new Map<string, Scope>();
  const node = (name: string, value: Scope, icon: React.ReactNode) => {
    const key = keyOf(value);
    scopes.set(key, value);
    return {
      title: (
        <span title={name}>
          {name} <small>{rows.filter((r) => inScope(value, r)).length}</small>
        </span>
      ),
      key,
      icon,
    };
  };
  const tree = options.companies.flatMap((company) => {
    const match = company.toLowerCase().includes(query);
    const depts = [
      ...new Set([
        ...(options.choices[company] || []),
        ...rows.filter((r) => r.company === company).map((r) => r.department),
        ...options.areas
          .filter((r) => r.company === company)
          .map((r) => r.department),
      ]),
    ];
    const children = depts.flatMap((department) => {
      const found = match || department.toLowerCase().includes(query);
      const list = options.areas
        .filter(
          (a) =>
            a.company === company &&
            a.department === department &&
            (found || a.area_name.toLowerCase().includes(query)),
        )
        .map((a) =>
          node(
            a.area_name + (a.enabled ? '' : '（停用）'),
            { company, department, area: a.name },
            <EnvironmentOutlined />,
          ),
        );
      return found || list.length
        ? [
            {
              ...node(department, { company, department }, <ClusterOutlined />),
              children: list,
            },
          ]
        : [];
    });
    return match || children.length
      ? [{ ...node(company, { company }, <BankOutlined />), children }]
      : [];
  });
  return (
    <div className={s.tree}>
      <h3>
        <ApartmentOutlined /> 机构与区域
      </h3>
      <Input
        aria-label="搜索机构科室或区域"
        prefix={<SearchOutlined />}
        placeholder="搜索机构、科室或区域"
        allowClear
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button
        type="text"
        className={s.all}
        aria-pressed={!scope.company}
        onClick={() => select({})}
      >
        全部资源 <b>{rows.length}</b>
      </Button>
      <div className={s.treeBody}>
        {tree.length ? (
          <Tree
            key={query + options.areas.length}
            defaultExpandAll
            blockNode
            showIcon
            selectedKeys={[keyOf(scope)]}
            treeData={tree}
            onSelect={(_, info) =>
              select(scopes.get(String(info.node.key)) || {})
            }
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="没有匹配项"
          />
        )}
      </div>
    </div>
  );
}
function ProjectChecks({ row }: { row: Resource }) {
  const [data, setData] = useState<{ label: string; rule: string }[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    workspace<{ label: string; rule: string }[]>('applicable', {
      name: row.name,
    })
      .then((rows) => {
        if (live) setData(rows);
      })
      .catch((e) => {
        if (live) setError(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [row.name]);
  return (
    <ProCard
      title="适用项目与设备核对"
      size="small"
      variant="outlined"
      extra={data && <Tag color="cyan">{data.length} 项</Tag>}
    >
      {error ? (
        <Alert showIcon type="warning" title={error} />
      ) : !data ? (
        <Spin />
      ) : data.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="没有可见的适用项目"
        />
      ) : (
        <div className={s.checks}>
          {data.map(({ label, rule }) => (
            <div key={label}>
              <span>{label}</span>
              <Tag
                color={
                  rule.startsWith('请核对')
                    ? 'orange'
                    : rule === '设备配置满足'
                      ? 'green'
                      : 'default'
                }
              >
                {rule}
              </Tag>
            </div>
          ))}
        </div>
      )}
      <p className={s.note}>
        按本科室项目和当前设备状态核对，具体时段还需查询预约。
      </p>
    </ProCard>
  );
}
function Details({
  row,
  date,
  board,
  close,
  edit,
  ledger,
  schedule,
}: {
  row: Resource;
  date?: string;
  board: Board;
  close: () => void;
  edit: () => void;
  ledger?: () => void;
  schedule: () => void;
}) {
  const room = row.resource_type === 'Room',
    p = row.profile;
  const area = board.options.areas.find((a) => a.name === row.area);
  const day = date || board.date;
  const slots = date ? entries(row, date) : row.events;
  return (
    <Drawer
      open
      onClose={close}
      size="min(640px,100%)"
      title={room ? '治疗场地详情' : '治疗设备详情'}
      extra={
        <Space>
          <Button onClick={schedule} icon={<CalendarOutlined />}>
            查看日程
          </Button>
          {row.can_edit && (
            <Button type="primary" onClick={edit}>
              编辑场地
            </Button>
          )}
          {!room && ledger && (
            <Button type="primary" onClick={ledger}>
              进入设备台账
            </Button>
          )}
        </Space>
      }
    >
      <div className={s.stack}>
        <div>
          <h2>{row.resource_name}</h2>
          {row.company} · {row.department}　<State row={row} />
        </div>
        <ProCard title="可用性核对" size="small" variant="outlined">
          <Alert
            showIcon
            type={
              row.reasons.length
                ? 'warning'
                : row.remaining
                  ? 'success'
                  : 'info'
            }
            title={
              row.reasons.join(' ') ||
              (row.remaining ? '当前有剩余容量' : '当前容量已满')
            }
            description={`当前剩余 ${row.remaining} / ${row.capacity}，最终可约时段以医嘱、排班及资源核验为准。`}
          />
          <Descriptions
            column={{ xs: 1, sm: 2 }}
            size="small"
            className={s.info}
            items={[
              {
                label: '资源状态',
                children: row.enabled ? '已启用' : '已停用',
              },
              {
                label: '治疗区域',
                children:
                  area?.area_name ||
                  (board.options.can_read_area ? '未分区' : '无区域查看权限'),
              },
              ...(room
                ? [
                    { label: '场地编码', children: p.code || '—' },
                    { label: '场地类型', children: p.kind || '—' },
                    { label: '位置', children: address(p) || '—' },
                    {
                      label: '预约设置',
                      children: p.bookable === 0 ? '暂停预约' : '允许预约',
                    },
                    {
                      label: '医疗服务单元',
                      children:
                        row.native_service_unit ||
                        (board.options.link_fields.includes(
                          'native_service_unit',
                        )
                          ? '未关联'
                          : '无权查看'),
                    },
                    { label: '大屏代号', children: row.display_label || '—' },
                  ]
                : [
                    { label: '设备型号', children: row.equipment_model || '—' },
                    {
                      label: '设备编号',
                      children: row.equipment_identifier || '—',
                    },
                    {
                      label: '跨区移动',
                      children: row.portable ? '允许' : '固定设备',
                    },
                  ]),
            ]}
          />
          {room && (
            <>
              <h4>每周开放时间</h4>
              {p.hours?.length
                ? p.hours.map((x) => (
                    <div key={x.start + x.days.join()}>
                      {'周' + x.days.map((d) => days[d - 1]).join('、')}　
                      {x.start} – {x.end}
                    </div>
                  ))
                : '全天开放'}
              <h4>适用项目范围</h4>
              {p.hidden
                ? '部分项目仅授权可见'
                : p.projects?.length
                  ? '仅限指定项目'
                  : '不限本科室可执行项目'}
            </>
          )}
        </ProCard>
        <ProCard
          title={
            date || slots.every((e) => e.start.startsWith(day))
              ? day + ' 占用明细'
              : '所选日期占用明细'
          }
          size="small"
          variant="outlined"
        >
          <UsageList items={slots} />
        </ProCard>
        {board.options.can_projects && <ProjectChecks row={row} />}
      </div>
    </Drawer>
  );
}
function useTableHeight(version: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(340);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resize = new ResizeObserver(() =>
      setHeight(Math.max(190, el.clientHeight - 100)),
    );
    resize.observe(el);
    return () => resize.disconnect();
  }, [version]);
  return { ref, height };
}
export default function TreatmentResources({
  equipmentRoute,
}: {
  equipmentRoute?: string;
} = {}) {
  const screens = Grid.useBreakpoint();
  const [board, setBoard] = useState<Board>();
  const [scope, setScope] = useState<Scope>({});
  const [error, setError] = useState('');
  const [treeOpen, setTreeOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('Room');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [editor, setEditor] = useState<Editor>();
  const [opened, open] = useState<{ row: Resource; date?: string }>();
  const [filter, setFilter] = useState<{ date?: string; days: number }>({
    days: 1,
  });
  const [busy, setBusy] = useState(true);
  const [tick, bump] = useState(0);
  const refresh = () => bump((t) => t + 1);
  const { ref, height } = useTableHeight(tab + !!board + !!screens.lg);
  useEffect(() => {
    let live = true;
    setBusy(true);
    setError('');
    fetchBoard(filter.date, filter.days)
      .then((r) => {
        if (live) setBoard(r);
      })
      .catch((e) => {
        if (live) {
          setError(errorMessage(e));
          setBoard(undefined);
        }
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [tick, filter]);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden && !editor && !opened) bump((t) => t + 1);
    }, 60000);
    return () => window.clearInterval(id);
  }, [editor, opened]);
  if (!board)
    return error ? (
      <Result
        status="warning"
        title="无法加载治疗资源"
        subTitle={error}
        extra={
          <Space>
            <Button onClick={refresh}>重试</Button>
            <Button onClick={() => setFilter({ days: 1 })}>回到今天</Button>
          </Space>
        }
      />
    ) : (
      <Spin className={s.loading} tip="正在核对资源" spinning>
        <div style={{ height: 240 }} />
      </Spin>
    );
  const o = board.options;
  const room = tab === 'Room';
  const area = tab === 'Area';
  const schedule = tab === 'Schedule';
  const keyword = q.trim().toLowerCase();
  const scoped = board.rows.filter((r) => inScope(scope, r));
  const areaName = (r: Resource) =>
    o.areas.find((a) => a.name === r.area)?.area_name;
  const places = o.areas.filter(
    (a) =>
      inScope(scope, { ...a, area: a.name }) &&
      [a.area_name, a.display_label, a.company, a.department]
        .join(' ')
        .toLowerCase()
        .includes(keyword),
  );
  const matched = scoped.filter(
    (r) =>
      (schedule || r.resource_type === tab) &&
      [
        r.resource_name,
        r.profile.code,
        r.display_label,
        r.department,
        r.equipment_identifier,
        areaName(r),
        address(r.profile),
      ]
        .join(' ')
        .toLowerCase()
        .includes(keyword),
  );
  const visible = matched.filter((r) => !status || r.state === status);
  const goDevice = (r: Resource) => {
    if (equipmentRoute)
      history.push(
        equipmentRoute +
          (equipmentRoute.includes('?') ? '&' : '?') +
          'device=' +
          encodeURIComponent(r.name),
      );
  };
  const select = (next: Scope) => {
    setTreeOpen(false);
    setScope(next);
    setStatus('');
    setQ('');
  };
  const tree = (
    <DirectoryTree
      options={o}
      rows={board.rows}
      scope={scope}
      select={select}
    />
  );
  const switchTab = (value: Tab) => {
    setTab(value);
    setQ('');
    setStatus('');
    if (value !== 'Schedule' && (filter.days !== 1 || filter.date))
      setFilter({ days: 1 });
  };
  const jump = (r: Resource, d?: string) => {
    open(undefined);
    select({ company: r.company, department: r.department, area: r.area });
    setTab('Schedule');
    setQ(r.resource_name);
    setFilter({ date: d, days: 1 });
  };
  const columns: ProColumns<Resource>[] = [
    {
      title: room ? '场地名称 / 编码' : '设备名称 / 编号',
      dataIndex: 'resource_name',
      render: (_, r) => (
        <div className={s.identity}>
          <span>{room ? <EnvironmentOutlined /> : <ToolOutlined />}</span>
          <div>
            <button type="button" onClick={() => open({ row: r })}>
              {r.resource_name}
            </button>
            <small>
              {[
                r.profile.code || r.equipment_identifier,
                r.profile.kind || r.equipment_model,
              ]
                .filter(Boolean)
                .join(' · ') ||
                (o.read_fields.includes('display_label')
                  ? r.display_label
                  : null) ||
                '—'}
            </small>
            {!screens.md && (
              <small>
                {r.department} ·{' '}
                {room
                  ? '剩余 ' + r.remaining + '/' + r.capacity + ' 人'
                  : '今日 ' + r.today_count + ' 次'}
              </small>
            )}
          </div>
        </div>
      ),
    },
    {
      title: '所属科室 / 区域',
      hideInTable: !screens.md,
      render: (_, r) => (
        <div>
          {r.department}
          <small>{[r.company, areaName(r)].filter(Boolean).join(' · ')}</small>
        </div>
      ),
    },
    {
      title: '当前状态',
      width: screens.md ? 132 : 85,
      render: (_, r) => (
        <div>
          <State row={r} />
          {r.reasons[0] && (
            <small title={r.reasons.join(' ')} className={s.reason}>
              {r.reasons[0]}
            </small>
          )}
        </div>
      ),
    },
    {
      title: '剩余 / 容量',
      width: 106,
      hideInTable: !room || !screens.md,
      render: (_, r) => (
        <span className={s.capacity}>
          <b>{r.remaining}</b> / {r.capacity} 人
        </span>
      ),
    },
    {
      title: '今日占用',
      hideInTable: !screens.md,
      width: 88,
      render: (_, r) => (
        <Button size="small" type="link" onClick={() => jump(r)}>
          {r.today_count} 次
        </Button>
      ),
    },
    {
      title: '操作',
      valueType: 'option',
      fixed: 'right',
      width: screens.md ? (room ? 150 : 128) : 78,
      render: (_, r) => (
        <Space size={2} direction={screens.md ? 'horizontal' : 'vertical'}>
          <Button type="link" size="small" onClick={() => open({ row: r })}>
            详情
          </Button>
          {room && r.can_edit && (
            <Button
              type="link"
              size="small"
              onClick={() => setEditor({ kind: 'room', source: r })}
            >
              编辑
            </Button>
          )}
          {room && o.can_create && !r.profile.hidden && (
            <Tooltip title="复制场地">
              <Button
                aria-label="复制场地"
                type="text"
                icon={<CopyOutlined />}
                size="small"
                onClick={() =>
                  setEditor({ kind: 'room', source: r, copy: true })
                }
              />
            </Tooltip>
          )}
          {!room && equipmentRoute && (
            <Button type="link" size="small" onClick={() => goDevice(r)}>
              台账
            </Button>
          )}
        </Space>
      ),
    },
  ];
  const areaCols: ProColumns<Area>[] = [
    { title: '区域名称', dataIndex: 'area_name' },
    { title: '大屏名称', dataIndex: 'display_label' },
    {
      title: '所属科室',
      render: (_, r) => (
        <div>
          {r.department}
          <small>{r.company}</small>
        </div>
      ),
    },
    {
      title: '资源数量',
      render: (_, a) => board.rows.filter((r) => r.area === a.name).length,
      width: 94,
    },
    {
      title: '状态',
      width: 86,
      render: (_, a) => (
        <Badge
          status={a.enabled ? 'success' : 'default'}
          text={a.enabled ? '启用' : '停用'}
        />
      ),
    },
    {
      title: '操作',
      width: 156,
      fixed: 'right',
      render: (_, a) => (
        <Space size={0}>
          <Button
            type="link"
            size="small"
            onClick={() => {
              select({
                company: a.company,
                department: a.department,
                area: a.name,
              });
              switchTab('Schedule');
            }}
          >
            查看资源
          </Button>
          {o.can_area && (
            <Button
              type="link"
              size="small"
              onClick={() => setEditor({ kind: 'area', source: a })}
            >
              编辑
            </Button>
          )}
        </Space>
      ),
    },
  ];
  const table = {
    size: 'small' as const,
    search: false as const,
    cardProps: false as const,
    toolBarRender: false as const,
    rowKey: 'name',
    pagination: {
      defaultPageSize: 20,
      showSizeChanger: true,
      showTotal: (n: number) => '共 ' + n + ' 条',
    },
    scroll: {
      x: area ? 730 : screens.md ? 858 : 310,
      y: screens.md ? height : 420,
    },
    locale: {
      emptyText: (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            area
              ? '当前范围暂无治疗区域'
              : room
                ? '暂无符合条件的场地'
                : '当前范围暂无治疗设备'
          }
        >
          {!!(keyword || status) && (
            <Button
              onClick={() => {
                setStatus('');
                setQ('');
              }}
            >
              清除筛选
            </Button>
          )}
        </Empty>
      ),
    },
  };
  const heading = scope.area
    ? o.areas.find((a) => a.name === scope.area)?.area_name
    : scope.department || scope.company;
  return (
    <section aria-label="治疗资源管理" className={s.workspace}>
      {screens.xl && (
        <ProCard className={s.aside} styles={{ body: { padding: 0 } }}>
          {tree}
        </ProCard>
      )}
      <div className={s.body}>
        <div className={s.top}>
          {!screens.xl && (
            <Button
              icon={<ApartmentOutlined />}
              aria-label="选择组织与区域"
              onClick={() => setTreeOpen(true)}
            />
          )}
          <Tabs
            size="small"
            activeKey={tab}
            items={(Object.keys(labels) as Tab[])
              .filter((k) => k !== 'Area' || o.can_read_area)
              .map((k) => ({ key: k, label: labels[k] }))}
            onChange={(k) => switchTab(k as Tab)}
          />
          <Space size={6}>
            <Button
              aria-label="刷新资源"
              icon={<ReloadOutlined spin={busy} />}
              onClick={refresh}
            />
            {room && o.can_create && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => setEditor({ kind: 'room' })}
              >
                新增治疗场地
              </Button>
            )}
            {area && o.can_area && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => setEditor({ kind: 'area' })}
              >
                新增治疗区域
              </Button>
            )}
            {tab === 'Equipment' && equipmentRoute && (
              <Button onClick={() => history.push(equipmentRoute)}>
                前往设备台账
              </Button>
            )}
          </Space>
        </div>
        {o.scope_notice && (
          <Alert type="warning" showIcon title={o.scope_notice} />
        )}
        {!area && !schedule && (
          <div className={s.metrics}>
            {['', '空闲', '使用中', '受限', '停用'].map((k, i) => (
              <button
                type="button"
                key={k}
                aria-pressed={status === k}
                onClick={() => setStatus(k === status ? '' : k)}
              >
                <span className={s.icon} data-tone={i}>
                  {
                    [
                      room ? (
                        <EnvironmentOutlined key="r" />
                      ) : (
                        <ToolOutlined key="e" />
                      ),
                      <CheckCircleOutlined key="a" />,
                      <CalendarOutlined key="b" />,
                      <ExclamationCircleOutlined key="c" />,
                      <ClusterOutlined key="d" />,
                    ][i]
                  }
                </span>
                <span>
                  {k || (room ? '场地总数' : '设备总数')}
                  <b>
                    {k
                      ? matched.filter((r) => r.state === k).length
                      : matched.length}
                  </b>
                </span>
              </button>
            ))}
          </div>
        )}
        <div className={s.panel}>
          <div className={s.tools}>
            <div>
              <h3>
                {area
                  ? '区域目录'
                  : schedule
                    ? '资源占用'
                    : room
                      ? '场地目录'
                      : '临床设备'}
              </h3>
              {heading && (
                <Tag closable onClose={() => select({})}>
                  {heading}
                </Tag>
              )}
            </div>
            <Space wrap>
              <small>
                {board.now.slice(11, 16)} 更新 · {board.timezone}
              </small>
              <Input
                aria-label="查找治疗资源"
                allowClear
                prefix={<SearchOutlined />}
                placeholder={
                  area
                    ? '搜索区域名称'
                    : room
                      ? '场地名称、编码或位置'
                      : '资源名称、科室或编号'
                }
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </Space>
          </div>
          {schedule ? (
            <Schedule
              board={board}
              span={filter.days}
              rows={matched}
              onDate={(date, days) => setFilter({ date, days })}
              onOpen={(row, date) => open({ row, date })}
            />
          ) : (
            <div ref={ref} className={s.table}>
              {area ? (
                <ProTable<Area>
                  key={'area' + keyOf(scope) + keyword}
                  {...table}
                  columns={areaCols}
                  dataSource={places}
                />
              ) : (
                <ProTable<Resource>
                  key={tab + keyOf(scope) + status + keyword}
                  {...table}
                  columns={columns}
                  dataSource={visible}
                />
              )}
            </div>
          )}
        </div>
      </div>
      <Drawer
        title="选择组织与区域"
        size="min(335px, 100%)"
        open={treeOpen && !screens.xl}
        onClose={() => setTreeOpen(false)}
      >
        {tree}
      </Drawer>
      {editor && (
        <RoomEditor
          editor={editor}
          options={o}
          scope={scope}
          onClose={() => setEditor(undefined)}
          onSaved={() => {
            setEditor(undefined);
            refresh();
          }}
        />
      )}
      {opened && (
        <Details
          row={opened.row}
          date={opened.date}
          board={board}
          close={() => open(undefined)}
          edit={() => {
            setEditor({ kind: 'room', source: opened.row });
            open(undefined);
          }}
          ledger={equipmentRoute ? () => goDevice(opened.row) : undefined}
          schedule={() => jump(opened.row, opened.date)}
        />
      )}
    </section>
  );
}
