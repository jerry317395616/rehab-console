import {
  ApartmentOutlined,
  BankOutlined,
  BranchesOutlined,
  MedicineBoxOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  TeamOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  ProCard,
  type ProColumns,
  ProTable,
  StatisticCard,
} from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Empty,
  Grid,
  Input,
  Result,
  Segmented,
  Select,
  Tag,
  Tooltip,
  Tree,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import CompanyEditorDrawer, { type CompanyEditor } from './CompanyEditorDrawer';
import styles from './Organization.module.css';
import {
  type Catalog,
  type CompanyOptions,
  type CompanyRow,
  getCompanies,
  getCompanyOptions,
  type Tab,
} from './service';

export default function CompanyList() {
  const actionRef = useRef<ActionType>(undefined);
  const compact = !Grid.useBreakpoint().md;
  const [options, setOptions] = useState<CompanyOptions>();
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [failure, setFailure] = useState<'403' | '500'>();
  const [editor, setEditor] = useState<CompanyEditor>();
  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [type, setType] = useState('');
  const [catalog, setCatalog] = useState<Catalog>();
  const [enabled, state] = useState('');
  const [selected, choose] = useState('');
  const requestId = useRef(0);
  const totals = catalog?.totals;
  const branches = catalog?.organizations || [];
  const multi = branches.length > 1;
  function open(row: CompanyRow, tab: Tab) {
    setEditor({ kind: 'view', company: row.name, tab });
  }
  useEffect(() => {
    let active = true;
    getCompanyOptions()
      .then((next) => {
        if (active) {
          setOptions(next);
          setOptionsFailed(false);
        }
      })
      .catch((error) => {
        if (!active) return;
        setOptions(undefined);
        setOptionsFailed(true);
        if (statusOf(error) === 401)
          window.dispatchEvent(new Event('rehab:session-expired'));
      });
    return () => {
      active = false;
    };
  }, [version]);
  useEffect(() => {
    const timer = window.setTimeout(() => setKeyword(input.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [input]);
  function refresh() {
    setFailure(undefined);
    setVersion((v) => v + 1);
    void actionRef.current?.reload();
  }
  function reset() {
    setInput('');
    setKeyword('');
    setType('');
    state('');
    choose('');
  }
  const readable = new Set(options?.read_fields || []);
  const hasType = readable.has('is_group');
  const filtered = Boolean(keyword || enabled || selected || (hasType && type));
  const columns: ProColumns<CompanyRow>[] = [
    {
      title: '机构名称',
      dataIndex: 'name',
      sorter: true,
      render: (_, row) => (
        <div className={styles.identity}>
          <span
            className={styles.avatar}
            data-group={hasType && Boolean(row.is_group)}
            aria-hidden="true"
          >
            {hasType && row.is_group ? <ApartmentOutlined /> : <BankOutlined />}
          </span>
          <div>
            <button
              type="button"
              className={styles.name}
              onClick={() => setEditor({ kind: 'view', company: row.name })}
            >
              {row.company_name || row.name}
            </button>
            {row.summary ? (
              <small>
                {row.summary.code || row.abbr || '—'} ·{' '}
                {row.summary.category || '未分类'}
              </small>
            ) : (
              readable.has('abbr') &&
              row.abbr && <small>简称 · {row.abbr}</small>
            )}
            {row.company_name && row.company_name !== row.name && (
              <small>{row.name}</small>
            )}
          </div>
        </div>
      ),
    },
    {
      title: '机构类型',
      dataIndex: 'is_group',
      hideInTable: !hasType || compact || Boolean(totals && !multi),
      width: compact ? 78 : 115,
      render: (_, row) => (
        <span className={styles.type} data-group={Boolean(row.is_group)}>
          {row.is_group ? '集团机构' : '普通机构'}
        </span>
      ),
    },
    {
      title: '上级机构',
      dataIndex: 'parent_company',
      hideInTable:
        compact || !readable.has('parent_company') || Boolean(totals && !multi),
      ellipsis: true,
    },
    {
      title: '国家/地区',
      dataIndex: 'country',
      hideInTable: compact || !!totals || !readable.has('country'),
      ellipsis: true,
    },
    {
      title: '默认币种',
      dataIndex: 'default_currency',
      hideInTable: compact || !!totals || !readable.has('default_currency'),
      width: 95,
    },
    {
      title: '机构负责人',
      hideInTable: !totals || compact,
      width: 120,
      render: (_, r) => r.summary?.director || '未填写',
    },
    {
      title: '部门 / 在职',
      hideInTable: !totals || compact,
      width: 128,
      render: (_, r) => (
        <span className={styles.numbers}>
          <button
            type="button"
            disabled={r.summary?.departments == null}
            aria-label="查看所属部门"
            onClick={() => open(r, 'departments')}
          >
            {r.summary?.departments ?? '—'}
          </button>
          <span>/</span>
          <button
            type="button"
            disabled={r.summary?.staff == null}
            aria-label="查看机构人员"
            onClick={() => open(r, 'people')}
          >
            {r.summary?.staff ?? '—'}
          </button>
        </span>
      ),
    },
    {
      title: '关联科室',
      hideInTable: !totals || compact,
      width: 133,
      render: (_, r) =>
        r.summary?.medical ? (
          <Tooltip title={r.summary.medical.join('、')}>
            <span>{r.summary.medical.length} 个科室</span>
          </Tooltip>
        ) : (
          '—'
        ),
    },
    {
      title: '业务状态',
      hideInTable: !totals,
      width: compact ? 85 : 145,
      render: (_, r) =>
        r.summary ? (
          <div className={styles.state}>
            <Tag color={r.summary.enabled ? 'success' : 'default'}>
              {r.summary.enabled ? '启用' : '已暂停'}
            </Tag>
            {r.summary.checks.length ? (
              <button type="button" onClick={() => open(r, 'overview')}>
                待完善 {r.summary.checks.length}
              </button>
            ) : (
              <small>已核对</small>
            )}
          </div>
        ) : (
          '—'
        ),
    },
    {
      title: '更新时间',
      dataIndex: 'modified',
      sorter: true,
      defaultSortOrder: 'descend',
      hideInTable: compact || !!totals,
      width: 140,
      render: (_, row) => (
        <time className={styles.time} title={row.modified}>
          {row.modified.replace('T', ' ').slice(0, 16)}
        </time>
      ),
    },
    {
      title: '操作',
      valueType: 'option',
      width: compact ? 62 : 82,
      fixed: compact ? undefined : 'right',
      render: (_, row) => (
        <Button
          size="small"
          type="link"
          onClick={() =>
            setEditor({
              kind: row.can_edit ? 'edit' : 'view',
              company: row.name,
            })
          }
        >
          {row.can_edit ? '编辑' : '查看'}
        </Button>
      ),
    },
  ];
  if (failure)
    return (
      <Result
        status={failure}
        title={
          failure === '403'
            ? '当前账号没有查看机构的权限'
            : '暂时无法读取机构目录'
        }
        extra={<Button onClick={refresh}>重新加载</Button>}
      />
    );
  return (
    <section aria-label="机构目录" className={styles.workspace}>
      {totals && (
        <div className={styles.metrics}>
          {[
            { title: '可见机构', value: totals.count, icon: <BankOutlined /> },
            {
              title: '启用部门',
              value: totals.departments,
              icon: <BranchesOutlined />,
            },
            { title: '在职人员', value: totals.staff, icon: <TeamOutlined /> },
            {
              title: '医疗科室',
              value: totals.medical,
              icon: <MedicineBoxOutlined />,
            },
          ].map((m) => (
            <StatisticCard
              key={m.title}
              className={styles.metric}
              statistic={{
                title: m.title,
                value: m.value ?? '—',
                icon: <span className={styles.metricIcon}>{m.icon}</span>,
              }}
            />
          ))}
        </div>
      )}
      <div className={styles.workGrid} data-multi={multi && !compact}>
        {multi && !compact && (
          <ProCard className={styles.tree} title="机构架构" size="small">
            <Button type="text" onClick={() => choose('')}>
              全部机构 · {branches.length}
            </Button>
            <Tree
              blockNode
              defaultExpandAll
              selectedKeys={selected ? [selected] : []}
              onSelect={(keys) => choose(String(keys[0] || ''))}
              treeData={institutionTree(branches)}
            />
          </ProCard>
        )}
        <ProCard className={styles.directory}>
          <header className={styles.header}>
            <div className={styles.heading}>
              <span className={styles.brand}>
                <BankOutlined aria-hidden="true" />
              </span>
              <h2>机构目录</h2>
              {!!totals?.issues && (
                <Button
                  className={styles.issueFilter}
                  type="text"
                  size="small"
                  icon={<WarningOutlined />}
                  onClick={() => {
                    reset();
                    state(enabled === 'issues' ? '' : 'issues');
                  }}
                >
                  {totals.issues} 家待完善
                </Button>
              )}
            </div>
            <div className={styles.tools}>
              <Button
                aria-label="刷新机构目录"
                title="刷新机构目录"
                icon={<ReloadOutlined />}
                onClick={refresh}
              />
              {options?.can_create && (
                <Button
                  type="primary"
                  icon={<PlusOutlined aria-hidden="true" />}
                  onClick={() => setEditor({ kind: 'create' })}
                >
                  新增机构
                </Button>
              )}
            </div>
          </header>
          {optionsFailed && (
            <Alert
              type="warning"
              showIcon
              title="机构操作权限暂未加载"
              action={
                <Button size="small" onClick={refresh}>
                  重试
                </Button>
              }
            />
          )}
          <div className={styles.filters}>
            <Input
              className={styles.search}
              aria-label="搜索机构"
              placeholder={
                totals
                  ? '搜索机构名称、编码、简称或负责人'
                  : '搜索机构名称或简称'
              }
              prefix={<SearchOutlined aria-hidden="true" />}
              value={input}
              maxLength={120}
              allowClear
              onChange={(e) => setInput(e.target.value)}
              onPressEnter={() => setKeyword(input.trim())}
            />
            {compact && multi && (
              <Select
                placeholder="全部机构"
                aria-label="机构范围"
                allowClear
                options={branches.map((b) => ({
                  value: b.name,
                  label: b.name,
                }))}
                value={selected || undefined}
                onChange={(v) => choose(v || '')}
              />
            )}
            {totals && (
              <Select
                aria-label="机构状态"
                value={enabled}
                style={{ minWidth: 112 }}
                onChange={state}
                options={[
                  { label: '全部状态', value: '' },
                  { label: '启用', value: '1' },
                  { label: '已暂停', value: '0' },
                  { label: '待完善', value: 'issues' },
                ]}
              />
            )}
            {hasType && (
              <Segmented
                aria-label="筛选机构类型"
                value={type}
                onChange={setType}
                options={[
                  { value: '', label: '全部类型' },
                  { value: '0', label: '普通机构' },
                  { value: '1', label: '集团机构' },
                ]}
              />
            )}
          </div>
          <ProTable<CompanyRow>
            actionRef={actionRef}
            rowKey="name"
            className={styles.table}
            columns={columns}
            request={async (p, sort) => {
              const id = ++requestId.current;
              const result = await getCompanies(p, sort);
              if (id === requestId.current)
                setCatalog({
                  totals: result.totals,
                  organizations: result.organizations,
                });
              return result;
            }}
            params={{
              keyword,
              is_group: hasType ? type : undefined,
              enabled,
              selected,
            }}
            size="middle"
            search={false}
            cardProps={false}
            toolBarRender={false}
            scroll={
              compact ? { y: '55dvh' } : { x: multi ? 1010 : 835, y: '100%' }
            }
            pagination={{
              defaultPageSize: 20,
              showSizeChanger: !compact,
              pageSizeOptions: [10, 20, 50, 100],
              simple: compact,
              showTotal: (total) => `共 ${total} 家机构`,
            }}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    filtered ? '未找到符合条件的机构' : '暂无可见机构'
                  }
                >
                  {filtered && <Button onClick={reset}>清除筛选</Button>}
                </Empty>
              ),
            }}
            onRequestError={(error) => {
              const status = statusOf(error);
              setCatalog(undefined);
              setFailure(status === 401 || status === 403 ? '403' : '500');
              if (status === 401)
                window.dispatchEvent(new Event('rehab:session-expired'));
            }}
          />
        </ProCard>
      </div>
      <CompanyEditorDrawer
        editor={editor}
        onClose={() => setEditor(undefined)}
        onSaved={() => {
          void actionRef.current?.reload();
        }}
      />
    </section>
  );
}
type Branch = { title: string; key: string; children: Branch[] };
function institutionTree(rows: NonNullable<Catalog['organizations']>) {
  const nodes = new Map(
    rows.map((r) => [
      r.name,
      { title: r.name, key: r.name, children: [] } as Branch,
    ]),
  );
  const roots: Branch[] = [];
  for (const row of rows) {
    const node = nodes.get(row.name);
    if (!node) continue;
    const parent = row.parent && nodes.get(row.parent);
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}
