import {
  BookOutlined,
  CheckCircleOutlined,
  DollarOutlined,
  ExclamationCircleOutlined,
  FolderOpenOutlined,
  LinkOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  ProCard,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Badge,
  Button,
  DatePicker,
  Drawer,
  Dropdown,
  Empty,
  Grid,
  Input,
  Result,
  Segmented,
  Select,
  Skeleton,
  Space,
  Tag,
  Tooltip,
} from 'antd';
import type { Dayjs } from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import AttachOrder from './AttachOrder';
import CatalogGroups from './CatalogGroups';
import styles from './ChargeCatalog.module.css';
import { periodColors, periods } from './ChargeChecks';
import ChargeExchange from './ChargeExchange';
import { errorMessage } from './feedback';
import ItemEditor, { type ItemEditorState } from './ItemEditor';
import { BusinessLabel, labelFor } from './PricingBasis';
import {
  type ChargeItem,
  type ChargeOptions,
  type Group,
  getGroups,
  getItems,
  getOptions,
  type LinkOption,
  post,
  searchPriceOptions,
} from './service';

type Status = 'all' | 'enabled' | 'disabled';
const sortOptions = [
  { label: '最近更新', value: 'modified:descend' },
  { label: '编码升序', value: 'name:ascend' },
  { label: '编码降序', value: 'name:descend' },
  { label: '名称升序', value: 'item_name:ascend' },
  { label: '名称降序', value: 'item_name:descend' },
];
const priceFields = [
  'item_code',
  'price_list',
  'uom',
  'currency',
  'price_list_rate',
  'valid_from',
  'valid_upto',
];
const amountFormat = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 20,
});

function effectivePrice(price: ChargeItem['price']) {
  if (price?.status === 'ambiguous')
    return <Tag color="warning">价格有效期冲突</Tag>;
  if (price?.period && price.status === 'missing')
    return (
      <Tag color={periodColors[price.period]}>{periods[price.period]}</Tag>
    );
  if (price?.status === 'missing')
    return <span className={styles.secondary}>未定价</span>;
  if (price?.amount == null || price.status !== 'priced') return '—';
  return (
    <span className={styles.price}>
      <strong>{amountFormat.format(price.amount)}</strong> {price.currency} /{' '}
      <BusinessLabel code={price.uom} />
      {price.period === 'expiring' && (
        <Tag
          color="warning"
          title="请在价格管理中核对后续有效期，避免漏定价或日期重叠。"
        >
          {price.valid_upto ? price.valid_upto + ' 到期' : '即将到期'}
        </Tag>
      )}
    </span>
  );
}

export default function ChargeCatalog({
  orderRoute,
  therapyRoute,
}: {
  orderRoute?: string;
  therapyRoute?: string;
} = {}) {
  const [focus, filter] = useState('all');
  const [totals, count] = useState<Record<string, number>>();
  const [saved, notify] = useState<{
    name: string;
    label: string;
    unit?: string;
    disabled?: boolean;
  }>();
  const [openBook, chooseBook] = useState(false);
  const sequence = useRef(0);
  const picked = useRef(false);
  const actionRef = useRef<ActionType>(undefined);
  const [options, setOptions] = useState<ChargeOptions>();
  const [groups, setGroups] = useState<Group[]>([]);
  const [group, setGroup] = useState<string>();
  const [priceList, setPriceList] = useState<string>();
  const [date, setDate] = useState<Dayjs | null>(null);
  const [priceOptions, setPriceOptions] = useState<LinkOption[]>([]);
  const [priceQuery, setPriceQuery] = useState('');
  const [priceAttempt, setPriceAttempt] = useState(0);
  const [priceLoading, setPriceLoading] = useState(false);
  const [status, setStatus] = useState<Status>('all');
  const [sort, setSort] = useState('modified:descend');
  const [sortField, sortOrder] = sort.split(':');
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const [editor, setEditor] = useState<ItemEditorState>();
  const [treeOpen, setTreeOpen] = useState(false);
  const [failure, setFailure] = useState<'403' | '500'>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string>();
  const [listError, setListError] = useState<string>();
  const { modal, message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const compact = !screens.md;
  const readable = new Set(options?.item.read_fields);
  const canGroup = options?.can_read_groups && readable.has('item_group');
  const canQuote = Boolean(
    options?.price.can_read &&
      readable.has('stock_uom') &&
      priceFields.every((f) => options.price.read_fields.includes(f)),
  );
  useEffect(() => {
    let active = true;
    const load = async () => {
      const permissions = await getOptions();
      const rows =
        permissions.item.can_read &&
        permissions.can_read_groups &&
        permissions.item.read_fields.includes('item_group')
          ? (await getGroups()).nodes
          : [];
      if (active) {
        setGroups(rows);
        setOptions(permissions);
        if (!permissions.item.can_read) setFailure('403');
      }
    };
    void load().catch((reason) => {
      if (active) {
        errorMessage(reason);
        setFailure(
          statusOf(reason) === 401 || statusOf(reason) === 403 ? '403' : '500',
        );
      }
    });
    return () => {
      active = false;
    };
  }, [attempt]);
  useEffect(() => {
    if (!canQuote) return;
    let active = true;
    const timer = window.setTimeout(
      () => {
        setPriceLoading(true);
        searchPriceOptions('price_list', priceQuery)
          .then((rows) => {
            if (active) {
              setPriceOptions(rows);
              if (
                !picked.current &&
                !priceQuery &&
                rows.length === 1 &&
                options?.workspace
              ) {
                picked.current = true;
                setPriceList(rows[0].value);
              }
            }
          })
          .catch((reason) => {
            if (active) {
              setPriceOptions([]);
              setError(errorMessage(reason));
            }
          })
          .finally(() => {
            if (active) setPriceLoading(false);
          });
      },
      priceQuery ? 200 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [canQuote, priceQuery, priceAttempt, options?.workspace]);
  useEffect(() => {
    const timer = window.setTimeout(() => setKeyword(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);
  function selectGroup(value?: string) {
    setGroup(value);
    setTreeOpen(false);
  }
  function resetFilters() {
    setKeyword('');
    setSearch('');
    setStatus('all');
    filter('all');
    setGroup(undefined);
  }
  function remove(row: ChargeItem) {
    let typed = '';
    const dialog = modal.confirm({
      title: '删除收费项目',
      content: (
        <>
          <p>
            请输入完整收费编码 <strong>{row.name}</strong>{' '}
            确认删除。已有关联记录的项目可在编辑中停用。
          </p>
          <Input
            aria-label="确认删除收费编码"
            autoComplete="off"
            onChange={(event) => {
              typed = event.target.value;
              dialog.update({
                okButtonProps: { danger: true, disabled: typed !== row.name },
              });
            }}
          />
        </>
      ),
      okText: '删除收费项目',
      cancelText: '取消',
      okButtonProps: { danger: true, disabled: true },
      onOk: async () => {
        try {
          await post('charge_catalog_api', 'delete_item', {
            item_code: row.name,
            modified: row.modified,
            confirm_name: typed,
          });
          void message.success('收费项目已删除。');
          void actionRef.current?.reload();
        } catch (reason) {
          setError(errorMessage(reason));
          throw reason;
        }
      },
    });
  }
  const filtered = Boolean(
    keyword || group || status !== 'all' || focus !== 'all',
  );
  const dataFilters = {
    item_group: group,
    keyword,
    sort_field: sortField,
    sort_order: sortOrder,
    disabled: status === 'all' ? undefined : Number(status === 'disabled'),
    price_list: canQuote ? priceList : undefined,
    on_date: canQuote && priceList ? date?.format('YYYY-MM-DD') : undefined,
    focus,
  };
  const metrics = [
    { key: 'all', label: '全部项目', Icon: BookOutlined },
    ...(readable.has('disabled')
      ? [{ key: 'enabled', label: '已启用', Icon: CheckCircleOutlined }]
      : []),
    ...(canQuote
      ? [
          {
            key: 'unpriced',
            label: priceList ? '无有效价' : '未建价格',
            Icon: DollarOutlined,
          },
        ]
      : []),
    ...(options?.can_read_order_items
      ? [{ key: 'unlinked', label: '未关联医嘱', Icon: LinkOutlined }]
      : []),
    { key: 'review', label: '待核对', Icon: ExclamationCircleOutlined },
  ];
  const columns: ProColumns<ChargeItem>[] = [
    {
      title: '收费项目',
      dataIndex: readable.has('item_name') ? 'item_name' : 'name',
      render: (_, row) => (
        <div className={styles.identity}>
          <button
            type="button"
            className={styles.itemName}
            onClick={() => setEditor({ kind: 'view', itemCode: row.name })}
          >
            {row.item_name || row.name}
          </button>
          {row.item_name && (
            <small className={styles.itemCode} title={row.item_group}>
              {row.name}
              {options?.workspace &&
              !screens.xxl &&
              readable.has('stock_uom') &&
              row.stock_uom
                ? ` · ${labelFor(row.stock_uom)}`
                : ''}
            </small>
          )}
          {options?.workspace && compact && row.order_count != null && (
            <small>关联医嘱 {row.order_count} 项</small>
          )}
          {!options?.workspace && compact && row.item_group && (
            <small>{row.item_group}</small>
          )}
          {compact && readable.has('disabled') && (
            <Badge
              status={row.disabled ? 'default' : 'success'}
              text={row.disabled ? '停用' : '启用'}
            />
          )}
        </div>
      ),
    },
    ...(readable.has('item_group') &&
    !compact &&
    (!options?.workspace || screens.xxl)
      ? [
          {
            title: '项目分组',
            dataIndex: 'item_group',
            width: 140,
            ellipsis: true,
          },
        ]
      : []),
    ...(readable.has('stock_uom') &&
    !compact &&
    (!options?.workspace || screens.xxl)
      ? [
          {
            title: '计价单位',
            dataIndex: 'stock_uom',
            width: 90,
            render: (_: unknown, row: ChargeItem) => (
              <BusinessLabel code={row.stock_uom} />
            ),
          },
        ]
      : []),
    ...(canQuote && priceList
      ? [
          {
            title: '有效价格',
            dataIndex: 'price',
            width: compact ? 125 : 175,
            render: (_: unknown, row: ChargeItem) => effectivePrice(row.price),
          },
        ]
      : []),
    ...(options?.workspace && !compact && options?.can_read_order_items
      ? [
          {
            title: '有效关联',
            width: 123,
            render: (_: unknown, r: ChargeItem) => (
              <div className={styles.identity}>
                {r.order_count == null ? (
                  '—'
                ) : (
                  <>
                    <span>医嘱 {r.order_count} 项</span>
                    {r.therapy_count != null && (
                      <small>治疗 {r.therapy_count} 项</small>
                    )}
                  </>
                )}
              </div>
            ),
          },
        ]
      : []),
    ...(options?.workspace && !compact
      ? [
          {
            title: '业务检查',
            width: 140,
            render: (_: unknown, r: ChargeItem) => {
              const list = [...(r.issues || []), ...(r.tips || [])];
              return list.length ? (
                <Tooltip title={list.join(' · ')}>
                  <button
                    type="button"
                    className={
                      r.issues?.length ? styles.problem : styles.advisory
                    }
                    onClick={() =>
                      setEditor({
                        kind:
                          r.no_record ||
                          (r.issues?.length &&
                            r.price &&
                            r.price.status !== 'priced')
                            ? 'prices'
                            : 'view',
                        itemCode: r.name,
                      })
                    }
                  >
                    {r.no_record
                      ? '未建价格 ›'
                      : r.price?.period === 'missing'
                        ? options?.price.can_create
                          ? '立即定价 ›'
                          : '查看价格 ›'
                        : r.price && r.price.status !== 'priced'
                          ? '核对价格 ›'
                          : list[0]}
                    {list.length > 1 ? ` +${list.length - 1}` : ''}
                  </button>
                </Tooltip>
              ) : (
                <span className={styles.secondary}>
                  {canQuote && !priceList ? '待选择价目表' : '未见异常'}
                </span>
              );
            },
          },
        ]
      : []),
    ...(readable.has('disabled') && !compact
      ? [
          {
            title: '状态',
            dataIndex: 'disabled',
            width: 85,
            render: (_: unknown, row: ChargeItem) => (
              <Badge
                status={row.disabled ? 'default' : 'success'}
                text={row.disabled ? '停用' : '启用'}
              />
            ),
          },
        ]
      : []),
    {
      title: '操作',
      valueType: 'option',
      width: compact ? 55 : 139,
      fixed: compact ? undefined : 'right',
      render: (_, row) => {
        const more = [
          ...(compact && row.can_edit
            ? [{ key: 'edit', label: '编辑项目' }]
            : []),
          ...(compact && options?.price.can_read
            ? [{ key: 'prices', label: '价格记录' }]
            : []),
          ...(row.can_delete
            ? [{ key: 'delete', label: '删除项目', danger: true }]
            : []),
        ];
        return (
          <div className={styles.rowActions}>
            {!compact && row.can_edit && (
              <Button
                size="small"
                type="link"
                onClick={() => setEditor({ kind: 'edit', itemCode: row.name })}
              >
                编辑
              </Button>
            )}
            {!compact && options?.price.can_read && (
              <Button
                size="small"
                type="link"
                onClick={() =>
                  setEditor({ kind: 'prices', itemCode: row.name })
                }
              >
                价格
              </Button>
            )}
            {more.length > 0 && (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: more,
                  onClick: ({ key }) => {
                    if (key === 'delete') remove(row);
                    else if (key === 'edit' || key === 'prices')
                      setEditor({ kind: key, itemCode: row.name });
                  },
                }}
              >
                <Button
                  size="small"
                  type="text"
                  icon={<MoreOutlined />}
                  aria-label={`更多操作 ${row.name}`}
                />
              </Dropdown>
            )}
            {!more.length &&
              (compact || (!row.can_edit && !options?.price.can_read)) && (
                <Button
                  size="small"
                  type="link"
                  onClick={() =>
                    setEditor({ kind: 'view', itemCode: row.name })
                  }
                >
                  查看
                </Button>
              )}
          </div>
        );
      },
    },
  ];
  if (failure)
    return (
      <Result
        status={failure}
        title={
          failure === '403'
            ? '当前账号没有收费项目查看权限'
            : '暂时无法读取收费项目'
        }
        extra={
          <Button
            onClick={() => {
              setFailure(undefined);
              setOptions(undefined);
              setAttempt((a) => a + 1);
            }}
          >
            重新加载
          </Button>
        }
      />
    );
  if (!options)
    return (
      <ProCard>
        <Skeleton active />
      </ProCard>
    );
  const navigation = (
    <CatalogGroups rows={groups} selected={group} onSelect={selectGroup} />
  );
  return (
    <section
      aria-label="收费项目目录"
      className={options.workspace ? styles.center : undefined}
    >
      {options.workspace && (
        <div className={styles.metrics}>
          {metrics.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={focus === key}
              onClick={() => {
                setStatus('all');
                filter(key);
              }}
            >
              <Icon />
              <span>{label}</span>
              <b>{totals ? totals[key] || 0 : '—'}</b>
            </button>
          ))}
        </div>
      )}
      {saved && (
        <Alert
          type="success"
          showIcon
          closable={{ onClose: () => notify(undefined) }}
          title={`已创建 ${saved.label} · ${saved.name}`}
          action={
            <Space wrap>
              <Button
                size="small"
                onClick={() => {
                  setEditor({
                    kind: 'create',
                    group: groups.some((r) => r.name === group && !r.is_group)
                      ? group
                      : undefined,
                  });
                  notify(undefined);
                }}
              >
                继续新增
              </Button>
              {options.can_bind && !saved.disabled && (
                <AttachOrder
                  label={saved.label}
                  code={saved.name}
                  unit={saved.unit}
                  onSaved={() => actionRef.current?.reload()}
                />
              )}
              <Button
                size="small"
                onClick={() =>
                  setEditor({ kind: 'view', itemCode: saved.name })
                }
              >
                查看详情
              </Button>
            </Space>
          }
        />
      )}

      {(error || listError) && (
        <Alert
          type="error"
          showIcon
          title={error || listError}
          closable={{
            onClose: () => {
              setError(undefined);
              setListError(undefined);
            },
          }}
          className={styles.notice}
        />
      )}
      <ProCard className={styles.catalog}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <span className={styles.brand}>
              <BookOutlined />
            </span>
            <h2>收费项目目录</h2>
          </div>
          <Space size={8} wrap>
            {options.workspace && (
              <ChargeExchange
                options={options}
                filters={dataFilters}
                onDone={() => actionRef.current?.reload()}
              />
            )}
            {options.item.can_create && (
              <Button
                type="primary"
                aria-label="新增收费项目"
                icon={<PlusOutlined />}
                onClick={() =>
                  setEditor({
                    kind: 'create',
                    group: groups.some(
                      (row) => row.name === group && !row.is_group,
                    )
                      ? group
                      : undefined,
                  })
                }
              >
                新增收费项目
              </Button>
            )}
          </Space>
        </header>
        <div
          className={styles.workspace}
          data-sidebar={Boolean(screens.lg && canGroup)}
        >
          {screens.lg && canGroup && (
            <aside className={styles.sidebar}>{navigation}</aside>
          )}
          <div className={styles.main}>
            <div className={styles.controls}>
              <div className={styles.filters}>
                <Input
                  className={styles.search}
                  aria-label="搜索收费项目"
                  prefix={<SearchOutlined />}
                  placeholder="搜索名称、收费编码或对照码"
                  maxLength={140}
                  value={search}
                  allowClear
                  onChange={(e) => setSearch(e.target.value)}
                  onPressEnter={() => setKeyword(search.trim())}
                />
                {readable.has('disabled') && (
                  <Segmented
                    aria-label="按项目状态筛选"
                    value={status}
                    onChange={(v) => {
                      setStatus(v as Status);
                      filter('all');
                    }}
                    options={[
                      { label: '全部', value: 'all' },
                      { label: '启用', value: 'enabled' },
                      { label: '停用', value: 'disabled' },
                    ]}
                  />
                )}
                {!screens.lg && canGroup && (
                  <Button
                    icon={<FolderOpenOutlined />}
                    aria-label={group ? `项目分组，当前为${group}` : '项目分组'}
                    onClick={() => setTreeOpen(true)}
                  >
                    {group || '项目分组'}
                  </Button>
                )}
              </div>
              {canQuote && (
                <section aria-label="核价条件" className={styles.pricing}>
                  <span className={styles.priceHeading}>
                    <DollarOutlined /> 价格查询
                  </span>
                  <Select
                    className={styles.priceSelect}
                    aria-label="收费价目表"
                    placeholder="按价目表核价"
                    allowClear
                    loading={priceLoading}
                    options={priceOptions}
                    value={priceList}
                    showSearch={{
                      filterOption: false,
                      onSearch: setPriceQuery,
                    }}
                    open={openBook}
                    onOpenChange={(open) => {
                      chooseBook(open);
                      if (open) {
                        setPriceQuery('');
                        if (!priceOptions.length && !priceLoading)
                          setPriceAttempt((value) => value + 1);
                      }
                    }}
                    onChange={(value) => {
                      picked.current = true;
                      setPriceList(value);
                      filter('all');
                      chooseBook(false);
                      setPriceQuery('');
                      if (!value) setDate(null);
                    }}
                  />
                  {priceList ? (
                    <label className={styles.date} htmlFor="charge-quote-date">
                      核价日期
                      <DatePicker
                        id="charge-quote-date"
                        aria-label="核价日期"
                        value={date}
                        onChange={setDate}
                        placeholder="当天"
                        allowClear
                      />
                    </label>
                  ) : (
                    <span className={styles.priceHint}>
                      选择价目表可查看有效价格
                    </span>
                  )}
                </section>
              )}
              {options.workspace && (
                <Select
                  style={{ minWidth: 125 }}
                  aria-label="核对项目"
                  value={focus}
                  onChange={(v) => {
                    setStatus('all');
                    filter(v);
                  }}
                  options={[
                    ...metrics.map((m) => ({ label: m.label, value: m.key })),
                    ...(priceList
                      ? Object.entries(periods).map(([value, label]) => ({
                          label,
                          value,
                        }))
                      : []),
                  ]}
                />
              )}
            </div>
            <ProTable<ChargeItem>
              key={JSON.stringify([priceList, date?.format('YYYY-MM-DD')])}
              className={styles.table}
              actionRef={actionRef}
              rowKey="name"
              columns={columns}
              request={async (params, order) => {
                const n = ++sequence.current;
                const response = await getItems(params, order);
                if (n === sequence.current) count(response.totals);
                return response;
              }}
              params={{
                ...(options.workspace ? { workspace: 1, focus } : {}),
                item_group: group,
                keyword,
                sort_field: sortField,
                sort_order: sortOrder,
                disabled:
                  status === 'all' ? undefined : Number(status === 'disabled'),
                price_list: canQuote ? priceList : undefined,
                on_date:
                  canQuote && priceList
                    ? date?.format('YYYY-MM-DD')
                    : undefined,
              }}
              headerTitle={group || '全部收费项目'}
              search={false}
              size="middle"
              cardProps={false}
              cardBordered={false}
              options={
                compact
                  ? false
                  : { density: true, setting: true, reload: false }
              }
              toolBarRender={() => [
                <Select
                  key="sort"
                  aria-label="项目排序"
                  variant="borderless"
                  value={sort}
                  options={sortOptions.filter(
                    (option) =>
                      readable.has('item_name') ||
                      !option.value.startsWith('item_name'),
                  )}
                  onChange={setSort}
                />,
                <Button
                  key="refresh"
                  type="text"
                  aria-label="刷新项目"
                  title="刷新项目"
                  icon={<ReloadOutlined />}
                  onClick={() => void actionRef.current?.reload()}
                />,
              ]}
              scroll={
                compact
                  ? { y: '55dvh' }
                  : {
                      x: options.workspace
                        ? screens.xxl
                          ? 1000
                          : 770
                        : priceList
                          ? 815
                          : 660,
                      y: options.workspace ? '100%' : undefined,
                    }
              }
              pagination={{
                defaultPageSize: 20,
                showSizeChanger: !compact,
                pageSizeOptions: [10, 20, 50, 100],
                showTotal: (total) => `共 ${total} 项`,
              }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      listError ||
                      (filtered
                        ? '未找到符合条件的收费项目'
                        : '暂无可见收费项目')
                    }
                  >
                    {listError && (
                      <Button onClick={() => void actionRef.current?.reload()}>
                        重新查询
                      </Button>
                    )}
                    {!listError && filtered && (
                      <Button onClick={resetFilters}>清除筛选</Button>
                    )}
                  </Empty>
                ),
              }}
              onRequestError={(reason) => {
                setListError(errorMessage(reason));
              }}
              onLoad={() => setListError(undefined)}
            />
          </div>
        </div>
      </ProCard>
      {canGroup && !screens.lg && (
        <Drawer
          open={treeOpen}
          title="选择项目分组"
          size="min(350px, 100%)"
          onClose={() => setTreeOpen(false)}
        >
          {navigation}
        </Drawer>
      )}
      <ItemEditor
        editor={editor}
        scope={{
          priceList,
          onDate: date?.format('YYYY-MM-DD') || options.site_date,
          orderRoute,
          therapyRoute,
        }}
        options={options}
        onClose={() => setEditor(undefined)}
        onSaved={(v) => {
          if (v) notify(v);
          void actionRef.current?.reload();
        }}
      />
    </section>
  );
}
