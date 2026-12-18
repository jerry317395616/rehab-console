import {
  ApartmentOutlined,
  BankOutlined,
  ClusterOutlined,
  FolderOpenOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { ProCard, type ProColumns, ProTable } from '@ant-design/pro-components';
import {
  Badge,
  Button,
  Drawer,
  Dropdown,
  Empty,
  Grid,
  Input,
  Result,
  Segmented,
  Select,
  Skeleton,
  Tooltip,
} from 'antd';
import { useEffect, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import MedicalDepartments from '../MedicalDepartments';
import queue from '../QueueWorkspace.module.css';
import ClinicalPanel from './ClinicalPanel';
import DepartmentActionModal, {
  type DepartmentAction,
} from './DepartmentActionModal';
import styles from './DepartmentDirectory.module.css';
import DepartmentEditorDrawer, {
  type DepartmentEditor,
} from './DepartmentEditorDrawer';
import DepartmentNavigation, {
  type DepartmentScope,
} from './DepartmentNavigation';
import { Chart, ImportDepartments, Indicators } from './DirectoryViews';
import {
  categories,
  type DirectoryCaps,
  matching,
  scoped,
  withCounts,
} from './directory';
import {
  type DepartmentNode,
  type DepartmentOptions,
  type DepartmentRow,
  getDepartmentOptions,
  getDepartments,
  getDepartmentTree,
} from './service';

export default function DepartmentList({
  unified = false,
}: {
  unified?: boolean;
}) {
  const screens = Grid.useBreakpoint();
  const compact = !screens.md;
  const [directory, setDirectory] = useState<{
    options: DepartmentOptions;
    nodes: DepartmentNode[];
    version: number;
    caps: DirectoryCaps;
  }>();
  const [scope, setScope] = useState<DepartmentScope>({});
  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState<string>();
  const [category, setCategory] = useState<string>();
  const [incomplete, setIncomplete] = useState(false);
  const [mode, setMode] = useState(unified ? '工作台' : '列表');
  const [archives, setArchives] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editor, setEditor] = useState<DepartmentEditor>();
  const [action, setAction] = useState<DepartmentAction>();
  const [treeOpen, setTreeOpen] = useState(false);
  const [failure, setFailure] = useState<'403' | '500'>();
  const [attempt, setAttempt] = useState(0);
  const refresh = () => setAttempt((previous) => previous + 1);

  useEffect(() => {
    let active = true;
    Promise.all([getDepartmentOptions(), getDepartmentTree()])
      .then(([options, tree]) => {
        if (!active) return;
        setScope((previous) => {
          const node = tree.nodes.find(
            (row) => row.name === previous.department,
          );
          if (node)
            return {
              department: node.name,
              company: node.company || undefined,
            };
          if (
            previous.company &&
            tree.nodes.some((row) => row.company === previous.company)
          )
            return { company: previous.company };
          if (!unified) return {};
          const first =
            tree.nodes.find(
              (r) => r.company && !r.disabled && r.profile?.medical?.length,
            ) ||
            tree.nodes.find((r) => r.company && !r.disabled) ||
            tree.nodes.find((r) => r.company);
          return first
            ? { company: first.company || undefined, department: first.name }
            : {};
        });
        setDirectory({
          options,
          nodes: withCounts(tree.nodes),
          caps: tree,
          version: attempt,
        });
        setFailure(undefined);
      })
      .catch((reason) => {
        if (!active) return;
        const code = statusOf(reason);
        setFailure(code === 401 || code === 403 ? '403' : '500');
        if (code === 401)
          window.dispatchEvent(new Event('rehab:session-expired'));
      });
    return () => {
      active = false;
    };
  }, [attempt, unified]);
  useEffect(() => {
    const timer = window.setTimeout(() => setKeyword(input.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [input]);
  function resetFilters() {
    setInput('');
    setKeyword('');
    setStatus('');
    setKind(undefined);
    setCategory(undefined);
    setIncomplete(false);
  }
  if (failure)
    return (
      <Result
        status={failure}
        title={
          failure === '403'
            ? '当前账号没有查看部门的权限'
            : '暂时无法读取部门列表'
        }
        extra={<Button onClick={refresh}>重新加载</Button>}
      />
    );
  if (!directory)
    return (
      <ProCard>
        <Skeleton active paragraph={{ rows: 5 }} />
      </ProCard>
    );

  const { options, nodes } = directory;
  const readable = new Set(options.read_fields);
  const labels = new Map(
    nodes.map((row) => [row.name, row.department_name || row.name]),
  );
  const selected = nodes.find((row) => row.name === scope.department);
  const childParent =
    selected?.company && selected.is_group && !selected.disabled
      ? selected.name
      : undefined;
  const heading =
    selected?.department_name || selected?.name || scope.company || '全部部门';
  const filtered = Boolean(keyword || status || kind || category || incomplete);
  const range = scoped(nodes, scope);
  const filters = {
    keyword,
    category,
    incomplete,
    disabled: status,
    is_group: kind,
  };
  const caps = directory.caps;
  const enhanced = typeof caps.staff === 'boolean';
  const openProfile = (department: string, tab = 'basic') =>
    setEditor({ kind: 'view', department, tab });
  const showStatus = readable.has('disabled');
  const showKind = readable.has('is_group');
  const selectScope = (next: DepartmentScope) => {
    if (unified && !next.department && mode === '工作台') setMode('列表');
    setScope(next);
    setTreeOpen(false);
  };
  const navigation = (
    <DepartmentNavigation
      nodes={nodes}
      scope={scope}
      onScope={selectScope}
      showCompany={readable.has('company')}
    />
  );
  const columns: ProColumns<DepartmentRow>[] = [
    {
      title: '部门名称',
      dataIndex: 'name',
      sorter: true,
      render: (_, row) => (
        <div className={styles.identity}>
          <span
            className={styles.rowIcon}
            data-group={Boolean(row.is_group)}
            aria-hidden="true"
          >
            {row.is_group ? <FolderOpenOutlined /> : <TeamOutlined />}
          </span>
          <div>
            <button
              className={styles.name}
              type="button"
              onClick={() => setEditor({ kind: 'view', department: row.name })}
            >
              {row.department_name || row.name}
            </button>
            {(row.profile?.code ||
              (row.department_name && row.department_name !== row.name)) && (
              <small title={row.name}>
                {row.profile?.code || row.name}
                {row.profile?.short_name ? ` · ${row.profile.short_name}` : ''}
              </small>
            )}
          </div>
        </div>
      ),
    },
    {
      title: '组织归属',
      key: 'hierarchy',
      hideInTable:
        !screens.xl ||
        (!readable.has('company') && !readable.has('parent_department')),
      render: (_, row) => (
        <div className={styles.affiliation}>
          {readable.has('company') && <span>{row.company || '公共部门'}</span>}
          {readable.has('parent_department') && row.parent_department && (
            <small title={row.parent_department}>
              上级 ·{' '}
              {labels.get(row.parent_department) || row.parent_department}
            </small>
          )}
        </div>
      ),
    },
    {
      title: '类型 / 分类',
      dataIndex: 'is_group',
      width: 94,
      hideInTable: compact || !showKind,
      render: (_, row) => (
        <div className={styles.affiliation}>
          <span className={styles.kind} data-group={Boolean(row.is_group)}>
            {row.is_group ? '分组部门' : '普通部门'}
          </span>
          <small>{row.profile?.category}</small>
        </div>
      ),
    },
    {
      title: '负责人 / 在职',
      key: 'staff',
      hideInTable: compact || !caps.staff,
      width: 129,
      render: (_, row) =>
        row.profile ? (
          <div className={styles.affiliation}>
            {row.profile.manager_name ||
              (row.profile.manager_hidden
                ? '待核实'
                : row.profile.direct === undefined
                  ? '—'
                  : '未设置')}
            <small>
              {row.profile.direct !== undefined ? (
                <button
                  type="button"
                  className={styles.name}
                  onClick={() => openProfile(row.name, 'people')}
                >
                  直属 {row.profile.direct} 人
                  {row.is_group ? ` · 共 ${row.profile.inclusive}` : ''}
                </button>
              ) : (
                '无查看权限'
              )}
            </small>
          </div>
        ) : (
          '—'
        ),
    },
    {
      title: '关联医疗科室',
      key: 'medical',
      hideInTable: compact || !caps.can_read_map,
      render: (_, row) =>
        row.profile ? (
          <div className={styles.affiliation}>
            <button
              type="button"
              className={styles.name}
              onClick={() => openProfile(row.name, 'mappings')}
            >
              {row.profile.default_medical ||
                row.profile.medical?.[0] ||
                '未关联'}
              {(row.profile.medical?.length ?? 0) > 1
                ? ` 等 ${row.profile.medical?.length} 个`
                : ''}
            </button>
            <small>{row.profile.default_medical ? '默认科室' : null}</small>
          </div>
        ) : (
          '—'
        ),
    },
    {
      title: '状态',
      dataIndex: 'disabled',
      width: compact ? 60 : 82,
      hideInTable: !showStatus,
      render: (_, row) => (
        <div className={styles.affiliation}>
          <Badge
            status={row.disabled ? 'default' : 'success'}
            text={row.disabled ? '停用' : '启用'}
          />
          {!compact && !!row.profile?.issues?.length && (
            <Tooltip title={row.profile.issues.join('、')}>
              <small className={styles.issue}>
                待完善 · {row.profile.issues.length}
              </small>
            </Tooltip>
          )}
        </div>
      ),
    },
    {
      title: '操作',
      valueType: 'option',
      fixed: compact ? undefined : 'right',
      width: compact ? 76 : 92,
      render: (_, row) => {
        const menu = [
          ...(options.can_create && row.company && row.is_group && !row.disabled
            ? [{ key: 'child', label: '新增下级部门' }]
            : []),
          ...(row.can_rename ? [{ key: 'rename', label: '重命名' }] : []),
          ...(row.can_delete
            ? [{ key: 'delete', label: '删除', danger: true }]
            : []),
        ];
        return (
          <div className={styles.actions}>
            <Button
              size="small"
              type="link"
              onClick={() =>
                setEditor({
                  kind: row.can_edit ? 'edit' : 'view',
                  department: row.name,
                })
              }
            >
              {row.can_edit ? '编辑' : '查看'}
            </Button>
            {menu.length > 0 && (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: menu,
                  onClick: ({ key }) => {
                    if (key === 'child')
                      setEditor({
                        kind: 'create',
                        company: row.company || undefined,
                        parent: row.name,
                      });
                    else
                      setAction({
                        kind: key === 'rename' ? 'rename' : 'delete',
                        department: row.name,
                      });
                  },
                }}
              >
                <Button
                  size="small"
                  type="text"
                  aria-label={`更多操作 ${row.name}`}
                  icon={<MoreOutlined />}
                />
              </Dropdown>
            )}
          </div>
        );
      },
    },
  ];
  return (
    <section
      aria-label={unified ? '科室管理' : '部门目录'}
      className={styles.workspace}
    >
      {screens.xl && <ProCard className={styles.sidebar}>{navigation}</ProCard>}
      <ProCard className={styles.panel} styles={{ body: { padding: 0 } }}>
        <header className={styles.header}>
          <div className={styles.heading}>
            <span className={styles.scopeIcon} aria-hidden="true">
              {selected ? (
                <ClusterOutlined />
              ) : scope.company ? (
                <BankOutlined />
              ) : (
                <ApartmentOutlined />
              )}
            </span>
            <div className={styles.titleBlock}>
              <div className={styles.path}>
                {unified ? '组织架构' : '部门目录'}
                {scope.company && selected && (
                  <>
                    {' '}
                    /{' '}
                    <button
                      type="button"
                      onClick={() => selectScope({ company: scope.company })}
                    >
                      {scope.company}
                    </button>
                  </>
                )}
              </div>
              <h2>
                {heading}
                {mode !== '工作台' &&
                  selected &&
                  Boolean(selected.is_group) && <small>含下级</small>}
              </h2>
            </div>
          </div>
          <div className={styles.tools}>
            {!screens.xl && (
              <Button
                icon={<ApartmentOutlined aria-hidden="true" />}
                onClick={() => setTreeOpen(true)}
              >
                组织结构
              </Button>
            )}
            <Button
              aria-label="刷新部门目录"
              title="刷新部门目录"
              icon={<ReloadOutlined />}
              onClick={refresh}
            />
            {enhanced && (
              <Segmented
                aria-label="切换部门视图"
                options={
                  unified ? ['工作台', '列表', '架构图'] : ['列表', '架构图']
                }
                value={mode}
                onChange={(next) => {
                  if (next === '工作台' && !selected?.company) {
                    const first =
                      range.find((n) => n.company && !n.disabled) ||
                      range.find((n) => n.company);
                    if (first)
                      setScope({
                        company: first.company || undefined,
                        department: first.name,
                      });
                  }
                  setMode(next);
                }}
              />
            )}
            {unified && (
              <Button onClick={() => setArchives(true)}>医疗科室档案</Button>
            )}
            {mode !== '工作台' &&
              options.can_create &&
              caps.can_manage_scope && (
                <Button onClick={() => setImporting(true)}>批量新增</Button>
              )}
            {options.can_create && (
              <Button
                type="primary"
                icon={<PlusOutlined aria-hidden="true" />}
                onClick={() =>
                  setEditor({
                    kind: 'create',
                    company: scope.company,
                    parent: childParent,
                  })
                }
              >
                {unified
                  ? childParent
                    ? '新增下级科室'
                    : '新增科室'
                  : childParent
                    ? '新增下级部门'
                    : '新增部门'}
              </Button>
            )}
          </div>
        </header>
        {mode === '工作台' ? (
          selected?.company ? (
            <ClinicalPanel
              key={selected.name}
              node={selected}
              nodes={nodes}
              caps={caps}
              version={directory.version}
              onSaved={refresh}
              onEdit={() =>
                setEditor({ kind: 'edit', department: selected.name })
              }
              onLinks={() => openProfile(selected.name, 'mappings')}
            />
          ) : (
            <Empty
              style={{ margin: '64px 12px' }}
              description={
                nodes.length ? '请选择机构下的科室' : '暂无科室，请先新增科室'
              }
            />
          )
        ) : (
          <>
            {enhanced && (
              <Indicators
                rows={range}
                enabled={showStatus}
                staff={caps.staff}
                issues={incomplete}
                onIssues={() => setIncomplete(!incomplete)}
              />
            )}
            <div className={styles.filters}>
              <Input
                className={styles.search}
                prefix={<SearchOutlined aria-hidden="true" />}
                aria-label="搜索部门"
                placeholder="名称、编码、负责人或科室"
                allowClear
                maxLength={120}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onPressEnter={() => setKeyword(input.trim())}
              />
              {enhanced && (
                <Select
                  aria-label="筛选部门分类"
                  placeholder="全部分类"
                  className={styles.typeFilter}
                  allowClear
                  value={category}
                  options={categories.map((value) => ({ value, label: value }))}
                  onChange={setCategory}
                />
              )}
              {showKind && (
                <Select
                  className={styles.typeFilter}
                  aria-label="筛选部门类型"
                  placeholder="全部类型"
                  allowClear
                  value={kind}
                  options={[
                    { value: '1', label: '分组部门' },
                    { value: '0', label: '普通部门' },
                  ]}
                  onChange={setKind}
                />
              )}
              {showStatus && (
                <Segmented
                  aria-label="筛选部门状态"
                  value={status}
                  onChange={setStatus}
                  options={[
                    { value: '', label: '全部状态' },
                    { value: '0', label: '启用' },
                    { value: '1', label: '停用' },
                  ]}
                />
              )}
            </div>
            {mode === '架构图' ? (
              <Chart rows={matching(range, filters)} onView={openProfile} />
            ) : (
              <div className={queue.workspacePanel}>
                <ProTable<DepartmentRow>
                  rowKey="name"
                  className={styles.table}
                  size="middle"
                  columns={columns}
                  request={(params, sort) =>
                    getDepartments(params, sort, nodes)
                  }
                  params={{
                    company: scope.company,
                    department: scope.department,
                    keyword,
                    category,
                    incomplete,
                    disabled: showStatus ? status : undefined,
                    is_group: showKind ? kind : undefined,
                    version: directory.version,
                  }}
                  cardProps={false}
                  search={false}
                  toolBarRender={false}
                  pagination={{
                    defaultPageSize: 20,
                    showSizeChanger: !compact,
                    pageSizeOptions: [10, 20, 50, 100],
                    showTotal: (total) => `共 ${total} 个部门`,
                    simple: compact,
                  }}
                  scroll={
                    compact
                      ? { y: '55dvh' }
                      : { x: screens.xl ? 810 : 695, y: '100%' }
                  }
                  dateFormatter="string"
                  locale={{
                    emptyText: (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={
                          filtered
                            ? '没有符合筛选条件的部门'
                            : '当前范围暂无可见部门'
                        }
                      >
                        {filtered && (
                          <Button onClick={resetFilters}>清除筛选</Button>
                        )}
                      </Empty>
                    ),
                  }}
                  onRequestError={(reason) => {
                    const code = statusOf(reason);
                    setFailure(code === 401 || code === 403 ? '403' : '500');
                    if (code === 401)
                      window.dispatchEvent(new Event('rehab:session-expired'));
                  }}
                />
              </div>
            )}
          </>
        )}
      </ProCard>
      {unified && (
        <Drawer
          title="医疗科室档案"
          open={archives}
          size="min(1020px, 100%)"
          destroyOnHidden
          onClose={() => {
            setArchives(false);
            refresh();
          }}
        >
          <MedicalDepartments />
        </Drawer>
      )}
      {importing && (
        <ImportDepartments
          nodes={nodes}
          company={scope.company || undefined}
          onClose={() => setImporting(false)}
          onSaved={refresh}
        />
      )}
      <Drawer
        title="选择组织范围"
        open={treeOpen && !screens.xl}
        size="min(360px, 100%)"
        onClose={() => setTreeOpen(false)}
      >
        {navigation}
      </Drawer>
      <DepartmentEditorDrawer
        unified={unified}
        key={editor && editor.kind !== 'create' ? editor.department : 'create'}
        editor={editor}
        nodes={nodes}
        caps={caps}
        onSelect={setEditor}
        onClose={() => setEditor(undefined)}
        onSaved={(name) => {
          if (name && unified) {
            setScope({ department: name });
            setMode('工作台');
          }
          refresh();
        }}
      />
      <DepartmentActionModal
        action={action}
        onClose={() => setAction(undefined)}
        onSaved={refresh}
      />
    </section>
  );
}
