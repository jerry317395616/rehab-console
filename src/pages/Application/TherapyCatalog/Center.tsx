import {
  AppstoreOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  DeploymentUnitOutlined,
  DollarOutlined,
  FilterOutlined,
  FolderOpenOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  ProCard,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  Button,
  DatePicker,
  Dropdown,
  Empty,
  Input,
  Select,
  Space,
  Tag,
  Tooltip,
  Tree,
} from 'antd';
import dayjs from 'dayjs';
import { type RefObject, useEffect, useRef, useState } from 'react';
import s from './Center.module.css';
import { Exchange, Lookup } from './Checks';
import { Details } from './Details';
import {
  careSettings,
  center,
  errorMessage,
  type Rights,
  type Routes,
  scenes,
  type Treatment,
} from './service';

type Filters = {
  keyword?: string;
  care_setting?: string;
  disabled?: number;
  department?: string;
  order_item?: string;
  price_list?: string;
  on_date?: string;
};
type Directory = {
  data: Treatment[];
  total: number;
  success: boolean;
  metrics: Record<string, number>;
  branches: { key: string; label: string; count: number }[];
  can_see_shifts: boolean;
};
const cards = [
  ['all', '全部项目', <AppstoreOutlined key="all" />],
  ['enabled', '启用中', <CheckCircleOutlined key="on" />],
  ['config', '配置待完善', <ToolOutlined key="config" />],
  ['fees', '收费异常', <DollarOutlined key="fee" />],
  ['empty', '7 天无排班', <CalendarOutlined key="calendar" />],
] as const;
const groups = [
  ['Treatment', '治疗项目'],
  ['Assessment', '评估项目'],
  ['Other', '其他'],
];
export default function Center({
  rights,
  actionRef,
  onCategories,
  onEditor,
  initialOrderItem,
  routes,
}: {
  rights: Rights;
  actionRef: RefObject<ActionType | undefined>;
  onCategories: () => void;
  onEditor: (v: { name?: string; copy?: string }) => void;
  initialOrderItem?: string;
  routes: Routes;
}) {
  const [filters, setFilters] = useState<Filters>({
    order_item: initialOrderItem,
  });
  const [text, search] = useState(''),
    [q, find] = useState(''),
    [branch, setBranch] = useState(''),
    [focus, setFocus] = useState('all'),
    [more, expand] = useState(!!initialOrderItem);
  const [data, setData] = useState<Directory>(),
    [error, setError] = useState(''),
    [detail, show] = useState<{ name: string; tab: string }>();
  const ref = useRef<HTMLDivElement>(null),
    [height, setTableHeight] = useState(420),
    [width, resize] = useState(1200),
    [small, toggle] = useState(false);
  const [page, setPage] = useState(1),
    [size, setSize] = useState(20);
  const [expanded, setExpanded] = useState<string[]>(
    groups.map(([key]) => key),
  );
  const version = useRef(0);
  const update = (patch: Filters) => {
    setFilters((old) => ({ ...old, ...patch }));
    setPage(1);
  };
  useEffect(() => {
    const id = setTimeout(() => {
      if ((filters.keyword || '') !== text.trim())
        update({ keyword: text.trim() });
    }, 320);
    return () => clearTimeout(id);
  }, [text, filters.keyword]);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const table =
        root.querySelector('.ant-table-body') ||
        root.querySelector('.ant-table-tbody');
      const top =
        table?.getBoundingClientRect().top ||
        root.getBoundingClientRect().top + 46;
      setTableHeight(Math.max(235, Math.floor(window.innerHeight - top - 79)));
      resize(root.clientWidth);
      toggle(window.innerWidth <= 1150);
    };
    measure();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(measure)
        : undefined;
    observer?.observe(root);
    if (root.parentElement) observer?.observe(root.parentElement);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [more, error, data]);
  const params = { ...filters, branch, focus };
  const open = (r: Treatment, tab = 'overview') => show({ name: r.name, tab });
  const reload = () => {
    void actionRef.current?.reload();
  };
  const compact = width < 865,
    mobile = width < 640;
  const choose = (k: string) => {
    setBranch(k);
    setPage(1);
  };
  const filter = (key: string) => {
    setFocus(key);
    setPage(1);
  };
  const reset = () => {
    setFilters({});
    search('');
    find('');
    choose('');
    filter('all');
    expand(false);
  };
  const tree = groups.flatMap(([key, title]) => {
    const children = (data?.branches || [])
      .filter(
        (v) =>
          v.key.startsWith(`${key}|`) &&
          (!q || v.label.includes(q) || title.includes(q)),
      )
      .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
    if (!children.length) return [];
    return [
      {
        key,
        title: (
          <div className={s.between}>
            {title}
            <strong>{children.reduce((sum, v) => sum + v.count, 0)}</strong>
          </div>
        ),
        children: children.map((v) => ({
          key: v.key,
          title: (
            <div className={s.between}>
              {v.label}
              <strong>{v.count}</strong>
            </div>
          ),
        })),
      },
    ];
  });
  const check = (r: Treatment) => {
    const issues = [...(r.config || []), ...(r.fees || [])];
    const noShift =
      r.shift_count === 0 && !!r.rehab_requires_therapist && r.enabled;
    return (
      <div>
        {issues.length ? (
          <Tooltip title={issues.join('、')}>
            <button
              type="button"
              className={s.name}
              style={{ color: '#965609' }}
              onClick={() => open(r, r.config?.length ? 'overview' : 'charges')}
            >
              {issues[0]}
              {issues.length > 1 ? ` +${issues.length - 1}` : ''}
            </button>
          </Tooltip>
        ) : (
          <span className={s.muted}>
            {r.limited ? '部分信息待核对' : '未见配置异常'}
          </span>
        )}
        {noShift ? (
          <span className={s.meta}>7 天内未见已核验班次</span>
        ) : r.shift_count != null && r.rehab_requires_therapist ? (
          <span className={s.meta}>7 天内 {r.shift_count} 个班段</span>
        ) : null}
      </div>
    );
  };
  const cols: ProColumns<Treatment>[] = [
    {
      title: '治疗项目 / 编码',
      render: (_, r) => (
        <>
          <button className={s.name} type="button" onClick={() => open(r)}>
            {r.rehab_display_label || r.name}
          </button>
          <span className={s.meta}>
            {[r.rehab_treatment_code, r.category_label]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {compact && (
            <span className={s.meta}>
              {r.default_duration} 分钟 · {scenes(r)}
            </span>
          )}
          {mobile && check(r)}
        </>
      ),
    },
    {
      title: '时长与场景',
      hideInTable: compact,
      width: '18%',
      render: (_, r) => (
        <>
          <b>{r.default_duration || '—'} 分钟</b>
          {r.rehab_requires_equipment ? (
            <Tag style={{ marginLeft: 5 }}>设备</Tag>
          ) : null}
          <span className={s.meta}>{scenes(r)}</span>
        </>
      ),
    },
    {
      title: '执行科室',
      hideInTable: width < 1070,
      width: '16%',
      render: (_, r) => (
        <>
          {r.rehab_departments?.map((d) => d.department).join('、') ||
            (r.hidden_links || !r.rehab_departments ? '受限' : '沿用就诊科室')}
          <span className={s.meta}>
            {r.rehab_booking_required ? '需预约' : '允许非预约执行'}
          </span>
        </>
      ),
    },
    {
      title: '医嘱与收费',
      hideInTable: mobile,
      width: 110,
      render: (_, r) => (
        <button
          type="button"
          className={s.name}
          onClick={() => open(r, 'charges')}
        >
          {r.rehab_order_items?.length ?? '—'} 条医嘱
          <span className={s.meta}>
            {r.limited ? '部分受限' : `${r.charge_count ?? '—'} 个收费行`}
          </span>
        </button>
      ),
    },
    {
      title: '配置检查',
      hideInTable: mobile,
      width: compact ? 149 : 168,
      render: (_, r) => check(r),
    },
    {
      title: '状态',
      hideInTable: !rights.can_read_state,
      width: 67,
      render: (_, r) => (
        <Tag color={r.enabled ? 'cyan' : 'default'}>
          {r.enabled ? '启用' : '停用'}
        </Tag>
      ),
    },
    {
      title: '操作',
      width: mobile ? 80 : compact ? 108 : 146,
      render: (_, r) => {
        const menu = [
          { key: 'details', label: '项目详情' },
          ...(compact ? [{ key: 'check', label: '预约预检' }] : []),
          ...(rights.can_create && !r.hidden_links
            ? [{ key: 'copy', label: '复制新增' }]
            : []),
        ];
        return (
          <Space size={0}>
            {!compact && (
              <Button
                size="small"
                type="link"
                onClick={() => open(r, 'shifts')}
              >
                预检
              </Button>
            )}
            {(!mobile || r.can_edit) && (
              <Button
                type="link"
                size="small"
                onClick={() =>
                  r.can_edit ? onEditor({ name: r.name }) : open(r)
                }
              >
                {r.can_edit ? '编辑' : '详情'}
              </Button>
            )}
            <Dropdown
              trigger={['click']}
              menu={{
                items: menu,
                onClick: ({ key }) =>
                  key === 'copy'
                    ? onEditor({ copy: r.name })
                    : open(r, key === 'check' ? 'shifts' : 'overview'),
              }}
            >
              <Button
                size="small"
                type="text"
                icon={<MoreOutlined />}
                aria-label="更多操作"
              />
            </Dropdown>
          </Space>
        );
      },
    },
  ];
  return (
    <div className={s.shell}>
      <div className={s.metrics}>
        {cards.map(([k, v, icon]) => {
          const limited =
            (k === 'empty' && data?.can_see_shifts === false) ||
            (k === 'enabled' && !rights.can_read_state);
          return (
            <button
              className={s.metric}
              type="button"
              key={k}
              disabled={limited}
              aria-pressed={focus === k}
              onClick={() => filter(k)}
              title={
                k === 'empty'
                  ? '站点今天起 7 天内，已启用且需要治疗师但未见核验班次的项目'
                  : k === 'fees'
                    ? '核对必选收费项目，未选价目表时仅检查有无价格记录'
                    : v
              }
            >
              <span className={s.icon}>{icon}</span>
              {v}
              <strong>{limited || !data ? '—' : data.metrics[k] || 0}</strong>
            </button>
          );
        })}
      </div>
      <div className={s.workspace}>
        <ProCard
          className={s.nav}
          variant="outlined"
          styles={{ body: { padding: 13 } }}
        >
          <div className={s.stack}>
            <div className={s.header}>
              <h3>
                <FolderOpenOutlined /> 项目分类
              </h3>
              {rights.can_read_categories && (
                <Button type="link" size="small" onClick={onCategories}>
                  管理
                </Button>
              )}
            </div>
            <Input
              placeholder="搜索分类"
              prefix={<SearchOutlined />}
              allowClear
              value={q}
              onChange={(e) => find(e.target.value)}
            />
            <Button
              type={!branch ? 'primary' : 'text'}
              ghost={!branch}
              onClick={() => choose('')}
            >
              全部分类
            </Button>
            {tree.length ? (
              <Tree
                blockNode
                showIcon={false}
                expandedKeys={q ? tree.map((r) => r.key) : expanded}
                onExpand={(keys) => setExpanded(keys.map(String))}
                treeData={tree}
                selectedKeys={branch ? [branch] : []}
                onSelect={(keys) => choose(String(keys[0] || ''))}
              />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="暂无匹配分类"
              />
            )}
          </div>
        </ProCard>
        <div className={s.panel}>
          <div className={s.header} style={{ padding: '12px 14px 0' }}>
            <h3>
              <DeploymentUnitOutlined /> 治疗项目目录　
              <span className={s.muted}>{data?.total ?? '—'} 项</span>
            </h3>
            <div className={s.actions}>
              <Button
                type="text"
                aria-label="刷新目录"
                icon={<ReloadOutlined />}
                onClick={reload}
              />
              {small && rights.can_read_categories && (
                <Button onClick={onCategories}>分类管理</Button>
              )}
              <Exchange rights={rights} filters={params} reload={reload} />
              {rights.can_create && (
                <Button
                  type="primary"
                  aria-label="新增治疗项目"
                  icon={<PlusOutlined aria-hidden />}
                  onClick={() => onEditor({})}
                >
                  新增治疗项目
                </Button>
              )}
            </div>
          </div>
          <div className={s.filters}>
            <Input
              aria-label="项目检索"
              placeholder="名称、编码、简称或拼音码"
              prefix={<SearchOutlined />}
              allowClear
              value={text}
              onChange={(e) => search(e.target.value)}
              onPressEnter={() => update({ keyword: text.trim() })}
              style={{ width: 235 }}
            />
            {small && (
              <Select
                value={branch || undefined}
                placeholder="全部分类"
                style={{ width: 133 }}
                options={data?.branches.map((r) => ({
                  value: r.key,
                  label: r.label,
                }))}
                allowClear
                onChange={(k) => choose(k || '')}
              />
            )}
            <Select
              style={{ width: 118 }}
              aria-label="适用场景"
              placeholder="适用场景"
              allowClear
              value={filters.care_setting}
              onChange={(v) => update({ care_setting: v })}
              options={[...careSettings]}
            />
            {rights.can_select_departments && (
              <Lookup
                field="department"
                value={filters.department}
                onChange={(v) => update({ department: v })}
                placeholder="执行科室"
              />
            )}
            <Button
              icon={<FilterOutlined />}
              type={more ? 'primary' : 'default'}
              ghost={more}
              onClick={() => expand(!more)}
            >
              {more ? '收起' : '更多筛选'}
            </Button>
            <Button type="text" onClick={reset}>
              重置
            </Button>
            {more && (
              <div className={s.tools} style={{ width: '100%' }}>
                {rights.can_read_state && (
                  <Select
                    placeholder="启用状态"
                    allowClear
                    options={[
                      { value: 0, label: '启用' },
                      { value: 1, label: '停用' },
                    ]}
                    value={filters.disabled}
                    onChange={(v) => {
                      filter('all');
                      update({ disabled: v });
                    }}
                  />
                )}
                {rights.can_select_orders && (
                  <Lookup
                    field="order_item"
                    value={filters.order_item}
                    onChange={(v) => update({ order_item: v })}
                    placeholder="关联医嘱"
                  />
                )}
                {rights.can_preview_prices && (
                  <>
                    <Lookup
                      field="price_list"
                      value={filters.price_list}
                      placeholder="销售价目表"
                      onChange={(v) => update({ price_list: v })}
                    />
                    <DatePicker
                      aria-label="价目生效日"
                      disabled={!filters.price_list}
                      allowClear={false}
                      value={dayjs(filters.on_date || rights.site_date)}
                      onChange={(v) =>
                        update({ on_date: v?.format('YYYY-MM-DD') })
                      }
                    />
                  </>
                )}
              </div>
            )}
            {!more &&
              [
                filters.price_list,
                filters.order_item,
                filters.disabled != null
                  ? filters.disabled
                    ? '停用'
                    : '启用'
                  : undefined,
              ]
                .filter(Boolean)
                .map((k) => <Tag key={k}>{k}</Tag>)}
          </div>
          {error && (
            <Alert
              title={error}
              type="error"
              action={<Button onClick={reload}>重试</Button>}
            />
          )}
          <div ref={ref}>
            <ProTable<Treatment>
              actionRef={actionRef}
              cardProps={false}
              size="middle"
              search={false}
              options={false}
              toolBarRender={false}
              rowKey="name"
              params={params}
              columns={cols}
              scroll={{ y: height }}
              tableLayout="fixed"
              pagination={{
                current: page,
                pageSize: size,
                showSizeChanger: true,
                showTotal: (n) => `共 ${n} 项`,
                pageSizeOptions: [10, 20, 50, 100],
                onChange: (p, n) => {
                  setPage(p);
                  setSize(n);
                },
              }}
              request={async (p) => {
                const id = ++version.current;
                try {
                  const r = await center<Directory>('listing', {
                    ...params,
                    current: p.current,
                    page_size: p.pageSize,
                  });
                  if (id === version.current) {
                    setData(r);
                    setError('');
                  }
                  return r;
                } catch (e) {
                  if (id === version.current) {
                    setError(errorMessage(e));
                    setData(undefined);
                  }
                  return { data: [], total: 0, success: false };
                }
              }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="没有符合条件的治疗项目"
                  >
                    <Button onClick={reset}>清除筛选</Button>
                  </Empty>
                ),
              }}
            />
          </div>
        </div>
      </div>
      {detail && (
        <Details
          name={detail.name}
          first={detail.tab}
          key={detail.name}
          routes={routes}
          rights={rights}
          day={filters.on_date || rights.site_date}
          book={filters.price_list}
          close={() => show(undefined)}
          edit={() => {
            show(undefined);
            onEditor({ name: detail.name });
          }}
          copy={() => {
            show(undefined);
            onEditor({ copy: detail.name });
          }}
        />
      )}
    </div>
  );
}
