import {
  ApartmentOutlined,
  DollarOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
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
  Badge,
  Button,
  DatePicker,
  Drawer,
  Dropdown,
  Empty,
  Grid,
  Input,
  Popover,
  Segmented,
  Select,
  Space,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { errorMessage } from './feedback';
import { ChargeCell, Configuration, type PriceScope } from './OrderChecks';
import type {
  ClassificationOptions,
  DictionaryKind,
} from './OrderDictionaries';
import styles from './OrderDirectory.module.css';
import OrderNavigation, {
  type Selection,
  selectedBranch,
} from './OrderNavigation';
import {
  getOrderItems,
  type LinkOption,
  type OrderBranch,
  type OrderDirectoryResult,
  type OrderItem,
  searchPriceOptions,
} from './service';

export type OrderEditorState =
  | { kind: 'create'; order_type?: string; order_category?: string }
  | {
      kind: 'edit' | 'view' | 'schemes' | 'legacy' | 'therapies' | 'history';
      name: string;
    };
export type OrderOptions = {
  can_create: boolean;
  read_fields: string[];
  write_fields: string[];
  charge_read_fields: string[];
  charge_write_fields: string[];
  can_select_items: boolean;
  can_read_prices: boolean;
};

function PriceFilter({
  value,
  onChange,
}: {
  value: PriceScope;
  onChange: (scope: PriceScope) => void;
}) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState<string>();
  const [date, setDate] = useState('');
  const [lists, setLists] = useState<LinkOption[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    setError('');
    const t = window.setTimeout(
      () =>
        searchPriceOptions('price_list', query.trim())
          .then((rows) => {
            if (live) setLists(rows);
          })
          .catch((reason) => {
            if (live) {
              setError(errorMessage(reason));
              setLists([]);
            }
          })
          .finally(() => {
            if (live) setLoading(false);
          }),
      query ? 220 : 0,
    );
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [open, query]);
  return (
    <Popover
      title="价格检查"
      trigger="click"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setPrice(value.price_list);
          setDate(value.on_date || '');
          setQuery('');
        }
      }}
      content={
        <div className={styles.price}>
          <span>销售价目表</span>
          <Select
            aria-label="检查使用的价目表"
            placeholder="选择价目表"
            allowClear
            options={lists}
            loading={loading}
            value={price}
            onChange={setPrice}
            showSearch={{ filterOption: false, onSearch: setQuery }}
          />
          <span>价格有效日期</span>
          <DatePicker
            aria-label="检查价格有效日期"
            value={date ? dayjs(date) : null}
            placeholder="按医院当日价格检查"
            onChange={(v) => setDate(v ? v.format('YYYY-MM-DD') : '')}
          />
          {error ? (
            <Alert type="error" title={error} />
          ) : (
            <small>
              选择价目表后，缺少有效价格或价格冲突的项目会列入待完善。
            </small>
          )}
          <Space>
            <Button
              onClick={() => {
                onChange({});
                setOpen(false);
              }}
            >
              不检查价格
            </Button>
            <Button
              type="primary"
              disabled={!price || !!error}
              onClick={() => {
                onChange({ price_list: price, on_date: date || undefined });
                setOpen(false);
              }}
            >
              应用
            </Button>
          </Space>
        </div>
      }
    >
      <Button
        icon={<DollarOutlined />}
        type={value.price_list ? 'primary' : 'default'}
        ghost={!!value.price_list}
        aria-label="价格检查"
      >
        价格检查
      </Button>
    </Popover>
  );
}

type Props = {
  options: OrderOptions;
  classification?: ClassificationOptions;
  revision: number;
  actionRef: RefObject<ActionType | undefined>;
  onOpen: (editor: OrderEditorState) => void;
  onManage?: (kind: DictionaryKind) => void;
};
const empty: OrderBranch[] = [];
export default function OrderDirectory({
  options,
  classification,
  revision,
  actionRef,
  onOpen,
  onManage,
}: Props) {
  const [text, setText] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selection, setSelection] = useState<Selection>({});
  const [scope, setScope] = useState<PriceScope>({});
  const [status, setStatus] = useState('all');
  const [collapsed, setCollapsed] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] =
    useState<Pick<OrderDirectoryResult, 'tree' | 'summary' | 'total'>>();
  const sequence = useRef(0);
  const screens = Grid.useBreakpoint();
  const bar = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState<number>();
  useEffect(() => {
    const target = bar.current;
    if (!target) return;
    const observer = new ResizeObserver(() => {
      if (target.offsetWidth) setAvailable(target.offsetWidth);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  const mobile = !screens.md || (available != null && available < 710);
  const narrow = !screens.xl;
  const fields = new Set(options.read_fields);
  const hasType = fields.has('order_type'),
    hasCategory = fields.has('order_category');
  const hasCharges = fields.has('charge_items');
  const canCount = options.charge_read_fields.includes('enabled');
  const hasStatus = fields.has('disabled');
  const showNav = !!(hasType && classification?.type.can_read);
  const canCheckPrices =
    hasCharges &&
    options.can_read_prices &&
    options.charge_read_fields.includes('item_code');
  const showDefaults =
    fields.has('order_term') || fields.has('default_sessions');
  const tree = result?.tree || empty;
  const { type, category } = selectedBranch(tree, selection);
  const count = result?.summary;
  const isFiltered = Boolean(
    text || keyword || selection.type || status !== 'all' || scope.price_list,
  );
  const showDetails =
    !mobile && (available == null ? !!screens.lg : available >= 858);
  const linkedWidth =
    available && available >= 990
      ? Math.min(207, Math.floor(available * 0.16))
      : 132;
  useEffect(() => {
    const timer = window.setTimeout(() => setKeyword(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);
  function reset() {
    setText('');
    setKeyword('');
    setSelection({});
    setScope({});
    setStatus('all');
  }
  function create() {
    const orderType =
      type &&
      !type.disabled &&
      type.value !== '__unset__' &&
      options.write_fields.includes('order_type')
        ? type.value
        : undefined;
    onOpen({
      kind: 'create',
      order_type: orderType,
      order_category:
        orderType &&
        category &&
        !category.disabled &&
        category.value !== '__unset__' &&
        options.write_fields.includes('order_category')
          ? category.value
          : undefined,
    });
  }
  function badge(row: OrderItem) {
    return (
      <Badge
        status={row.disabled ? 'default' : 'success'}
        text={row.disabled ? '停用' : '启用'}
      />
    );
  }
  function kind(row: OrderItem) {
    return (
      <div className={styles.stack}>
        {hasType && (
          <span>{row.order_type_label || row.order_type || '类型未设置'}</span>
        )}
        {hasCategory && (
          <small>
            {row.order_category_label || row.order_category || '分类未设置'}
          </small>
        )}
      </div>
    );
  }
  function defaults(row: OrderItem) {
    return [
      fields.has('order_term') &&
        (row.order_term === 'Long Term'
          ? '长期'
          : row.order_term === 'Temporary'
            ? '临时'
            : '未指定期限'),
      fields.has('default_sessions') &&
        row.default_sessions != null &&
        `${String(row.default_sessions)} 次`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  function charge(row: OrderItem) {
    return (
      <ChargeCell
        row={row}
        canCount={canCount}
        scope={scope}
        open={() =>
          onOpen({
            kind:
              row.use_direct_charges === false ||
              (row.charge_count === null &&
                row.use_direct_charges === undefined)
                ? 'legacy'
                : 'schemes',
            name: row.name,
          })
        }
      />
    );
  }
  function treatment(row: OrderItem) {
    const n = row.therapy_count;
    if (n == null) return <span className={styles.secondary}>—</span>;
    return (
      <button
        type="button"
        className={styles.link}
        onClick={() => onOpen({ kind: 'therapies', name: row.name })}
      >
        <span>{row.therapy_first || (n ? `${n} 项` : '未关联')}</span>
        {row.therapy_first && n > 1 && <small>+{n - 1}</small>}
      </button>
    );
  }
  function actions(row: OrderItem) {
    return (
      <div className={styles.actions}>
        <Button
          type="link"
          size="small"
          onClick={() =>
            onOpen({ kind: row.can_edit ? 'edit' : 'view', name: row.name })
          }
        >
          {row.can_edit ? '编辑' : '查看'}
        </Button>
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              ...(row.can_edit
                ? [
                    {
                      key: 'view',
                      label: '项目详情',
                      onClick: () => onOpen({ kind: 'view', name: row.name }),
                    },
                  ]
                : []),
              ...(hasCharges
                ? [
                    {
                      key: 'fees',
                      label: '收费关联',
                      onClick: () =>
                        onOpen({
                          kind:
                            row.charge_count === null &&
                            row.use_direct_charges !== true
                              ? 'legacy'
                              : 'schemes',
                          name: row.name,
                        }),
                    },
                  ]
                : []),
              ...(row.therapy_count != null
                ? [
                    {
                      key: 'projects',
                      label: '治疗项目',
                      onClick: () =>
                        onOpen({ kind: 'therapies', name: row.name }),
                    },
                  ]
                : []),
              {
                key: 'history',
                label: '操作记录',
                onClick: () => onOpen({ kind: 'history', name: row.name }),
              },
            ],
          }}
        >
          <Button
            type="text"
            size="small"
            icon={<MoreOutlined />}
            aria-label={`${row.item_name || row.name}更多操作`}
          />
        </Dropdown>
      </div>
    );
  }
  function identity(row: OrderItem) {
    return (
      <div className={styles.stack}>
        <button
          type="button"
          className={styles.name}
          onClick={() => onOpen({ kind: 'view', name: row.name })}
        >
          {row.item_name || row.name}
        </button>
        {row.item_name && <small>{row.name}</small>}
        {!mobile && !showDetails && (hasType || hasCategory) && (
          <small>
            {[
              hasType && (row.order_type_label || row.order_type),
              hasCategory && (row.order_category_label || row.order_category),
            ]
              .filter(Boolean)
              .join(' · ') || '未分类'}
          </small>
        )}
      </div>
    );
  }
  function card(row: OrderItem) {
    return (
      <div className={styles.mobileCard}>
        <div>
          {identity(row)}
          {hasStatus && badge(row)}
        </div>
        <div>
          {kind(row)}
          {showDefaults && <small>{defaults(row)}</small>}
        </div>
        {hasCharges && (
          <div>
            <small>收费项目</small>
            {charge(row)}
          </div>
        )}
        {row.therapy_count != null && (
          <div>
            <small>治疗项目</small>
            {treatment(row)}
          </div>
        )}
        <div>
          <Configuration row={row} />
          {actions(row)}
        </div>
      </div>
    );
  }
  const columns: ProColumns<OrderItem>[] = mobile
    ? [{ title: '医嘱项目', key: 'item', render: (_, r) => card(r) }]
    : [
        { title: '医嘱项目', key: 'identity', render: (_, r) => identity(r) },
        {
          title: '类型 / 分类',
          key: 'type',
          width: available && available >= 990 ? 138 : 109,
          hideInTable: !showDetails || !(hasType || hasCategory),
          render: (_, r) => kind(r),
        },
        {
          title: '开立默认值',
          key: 'defaults',
          width: 108,
          hideInTable: !showDefaults,
          render: (_, r) => defaults(r),
        },
        {
          title: '收费项目',
          key: 'charge',
          width: linkedWidth,
          hideInTable: !hasCharges,
          render: (_, r) => charge(r),
        },
        {
          title: '治疗项目',
          key: 'treatment',
          width: linkedWidth,
          render: (_, r) => treatment(r),
        },
        {
          title: (
            <Tooltip
              title={
                scope.price_list
                  ? '核对分类、治疗和收费关联，并检查所选价目表的有效价格。'
                  : '核对分类、治疗和收费关联。未选择价目表时不检查价格。'
              }
            >
              <span>配置检查</span>
            </Tooltip>
          ),
          key: 'check',
          width: 91,
          render: (_, r) => <Configuration row={r} />,
        },
        {
          title: '状态',
          key: 'state',
          width: 73,
          hideInTable: !hasStatus,
          render: (_, r) => badge(r),
        },
        {
          title: '操作',
          key: 'actions',
          width: 88,
          valueType: 'option',
          render: (_, r) => actions(r),
        },
      ];

  const navigation = (
    <OrderNavigation
      branches={tree}
      total={
        selection.type ? tree.reduce((n, t) => n + t.count, 0) : result?.total
      }
      selection={selection}
      classification={classification}
      onChange={(v) => {
        setSelection(v);
        setTreeOpen(false);
      }}
      onManage={
        onManage
          ? (kind) => {
              setTreeOpen(false);
              onManage(kind);
            }
          : undefined
      }
    />
  );
  const segments = [
    ['all', '全部', count?.total],
    ...(hasStatus
      ? ([
          ['enabled', '启用', count?.enabled],
          ['disabled', '停用', count?.disabled],
        ] as const)
      : []),
    ['attention', '待完善', count?.needs_attention],
  ] as const;
  return (
    <div className={styles.layout}>
      {showNav && !narrow && !collapsed && navigation}
      {showNav && narrow && (
        <Drawer
          title="项目分类"
          open={treeOpen}
          placement="left"
          size="min(330px,100vw)"
          onClose={() => setTreeOpen(false)}
          destroyOnHidden
        >
          {navigation}
        </Drawer>
      )}
      <ProCard className={styles.panel}>
        <div ref={bar} className={styles.bar}>
          {showNav && (
            <Tooltip
              title={narrow ? '选择分类' : collapsed ? '展开分类' : '收起分类'}
            >
              <Button
                aria-label={
                  narrow ? '选择分类' : collapsed ? '展开分类' : '收起分类'
                }
                icon={
                  narrow ? (
                    <ApartmentOutlined />
                  ) : collapsed ? (
                    <MenuUnfoldOutlined />
                  ) : (
                    <MenuFoldOutlined />
                  )
                }
                onClick={() =>
                  narrow ? setTreeOpen(true) : setCollapsed(!collapsed)
                }
              />
            </Tooltip>
          )}
          <Input
            className={styles.search}
            prefix={<SearchOutlined aria-hidden />}
            placeholder="搜索项目名称或编码"
            maxLength={120}
            aria-label="搜索医嘱项目"
            value={text}
            allowClear
            onChange={(e) => setText(e.target.value)}
            onPressEnter={() => setKeyword(text.trim())}
          />
          {!mobile && canCheckPrices && (
            <PriceFilter value={scope} onChange={setScope} />
          )}
          {!mobile && (
            <Button type="text" disabled={!isFiltered} onClick={reset}>
              重置
            </Button>
          )}
          {options.can_create && (
            <Button
              type="primary"
              aria-label="新增医嘱项目"
              icon={<PlusOutlined />}
              onClick={create}
            >
              {mobile ? '新增' : '新增医嘱项目'}
            </Button>
          )}
        </div>
        <div className={styles.statusBar}>
          <Segmented
            aria-label="医嘱项目状态"
            value={status}
            onChange={setStatus}
            options={segments.map(([value, label, n]) => ({
              value,
              label: (
                <span className={styles.tab}>
                  <span>{label}</span>
                  {n != null && <small>{n}</small>}
                </span>
              ),
            }))}
          />
          <Tooltip title="刷新目录">
            <Button
              type="text"
              icon={<ReloadOutlined />}
              aria-label="刷新目录"
              onClick={() => void actionRef.current?.reload()}
            />
          </Tooltip>
        </div>
        {((mobile && canCheckPrices) ||
          scope.price_list ||
          (selection.type &&
            (collapsed ||
              narrow ||
              !type ||
              (selection.category && !category))) ||
          (mobile && isFiltered)) && (
          <div className={styles.activeFilters}>
            {mobile && canCheckPrices && (
              <PriceFilter value={scope} onChange={setScope} />
            )}
            {selection.type &&
              (collapsed ||
                narrow ||
                !type ||
                (selection.category && !category)) && (
                <Button
                  type="link"
                  size="small"
                  onClick={() => setSelection({})}
                >
                  {category?.label ||
                    (selection.category
                      ? '已选分类'
                      : type?.label || '已选类型')}{' '}
                  ×
                </Button>
              )}
            {scope.price_list && (
              <Button type="link" size="small" onClick={() => setScope({})}>
                {scope.price_list} · {scope.on_date || '当日'} ×
              </Button>
            )}
            {mobile && isFiltered && (
              <Button type="text" size="small" onClick={reset}>
                重置
              </Button>
            )}
          </div>
        )}
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button
                size="small"
                onClick={() => void actionRef.current?.reload()}
              >
                重新查询
              </Button>
            }
          />
        )}
        <ProTable<OrderItem>
          className={styles.table}
          actionRef={actionRef}
          columns={columns}
          rowKey="name"
          search={false}
          options={false}
          toolBarRender={false}
          cardProps={false}
          size="middle"
          tableLayout="fixed"
          showHeader={!mobile}
          scroll={mobile ? undefined : { x: showDetails ? 858 : 710 }}
          params={{
            keyword,
            order_type: selection.type,
            order_category: selection.category,
            disabled:
              status === 'all' || status === 'attention'
                ? undefined
                : Number(status === 'disabled'),
            needs_attention: status === 'attention' ? 1 : undefined,
            price_list: scope.price_list,
            on_date: scope.on_date,
            revision,
          }}
          request={async ({ revision: _revision, ...params }) => {
            const seq = ++sequence.current;
            try {
              const response = await getOrderItems(params);
              if (seq === sequence.current) {
                setResult(response);
                setError(undefined);
              }
              return response;
            } catch (reason) {
              if (seq === sequence.current) {
                setError(errorMessage(reason));
                setResult(undefined);
              }
              return { data: [], total: 0, success: true };
            }
          }}
          pagination={{
            defaultPageSize: 20,
            showSizeChanger: !mobile,
            simple: mobile,
            showTotal: (n) => `共 ${n} 项`,
          }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  error
                    ? '查询失败'
                    : isFiltered
                      ? '未找到符合条件的医嘱项目'
                      : '暂无可见医嘱项目'
                }
              >
                {isFiltered && <Button onClick={reset}>清除筛选</Button>}
              </Empty>
            ),
          }}
        />
      </ProCard>
    </div>
  );
}
