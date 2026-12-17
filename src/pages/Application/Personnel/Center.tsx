import {
  ApartmentOutlined,
  DownOutlined,
  IdcardOutlined,
  MedicineBoxOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
  UserAddOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { type ActionType, ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Badge,
  Button,
  Dropdown,
  Empty,
  Grid,
  Input,
  Select,
  Space,
  Tag,
  Tooltip,
  Tree,
  TreeSelect,
  Typography,
} from 'antd';
import { type MutableRefObject, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import Batch from './Batch';
import st from './Center.module.css';
import {
  type Controls,
  canAdd,
  type Dept,
  directories,
  kindName,
  type Listing,
  type Row,
  sources,
  statusName,
} from './centerModel';
import PersonnelDetail from './PersonnelDetail';
import type { PersonnelView } from './service';

type Branch = {
  key: string;
  value: string;
  title: string;
  children?: Branch[];
};
export function tree(companies: string[], departments: Dept[]) {
  const item = (key: string, title: string, children?: Branch[]) => ({
    key,
    value: key,
    title,
    children,
  });
  return [
    item('all', '全部机构'),
    ...companies.map((c) => {
      const pool = departments.filter((d) => d.company === c);
      const nodes = new Map(
        pool.map((d) => [d.name, item(`d:${d.name}`, d.title, [])]),
      );
      const roots: Branch[] = [];
      for (const d of pool) {
        const parent = nodes.get(d.parent || '');
        const n = nodes.get(d.name);
        if (n) (parent?.children || roots).push(n);
      }
      return item(`c:${c}`, c, [...roots, item(`n:${c}`, '未分配部门')]);
    }),
    item('unassigned', '全部未分配部门'),
  ];
}
const metrics = [
  ['all', '全部人员', TeamOutlined],
  ['employee', '在职员工', IdcardOutlined],
  ['practitioner', '在用医务档案', MedicineBoxOutlined],
  ['user', '已启用账号', SafetyCertificateOutlined],
  ['issues', '待核对', WarningOutlined],
] as const;
const views = [
  ...metrics.map(([value, label]) => ({ label, value })),
  { value: 'notes', label: '有业务提醒' },
  { value: 'former', label: '非在职' },
];

function Readiness({ row }: { row: Row }) {
  const text = row.issues[0] || row.notes[0];
  return text ? (
    <Tooltip title={[...row.issues, ...row.notes].join(' · ')}>
      <span className={row.issues.length ? st.warn : st.hint}>
        {text}
        {row.issues.length + row.notes.length > 1
          ? ` +${row.issues.length + row.notes.length - 1}`
          : ''}
      </span>
    </Tooltip>
  ) : (
    <Badge status="success" text="未发现异常" />
  );
}

export default function Center({
  table,
  initialView,
  ...controls
}: Controls & {
  table: MutableRefObject<ActionType | undefined>;
  initialView: PersonnelView;
}) {
  const { rights, openDirectory, onboard, jobs } = controls;
  const [scope, select] = useState('all');
  const [view, filter] = useState<string>(initialView);
  const [input, type] = useState('');
  const [keyword, search] = useState('');
  const [job, assign] = useState<string>();
  const [info, update] = useState<Omit<Listing, 'data'>>();
  const [failure, fail] = useState('');
  const [person, show] = useState<{ key: string; tab: string }>();
  const [batch, importing] = useState(false);
  const seq = useRef(0);
  const screens = Grid.useBreakpoint();
  const full = !!screens.lg;
  const mobile = !screens.md;
  const dirs = sources.filter(
    (k) => rights[`can_read_${k}` as keyof typeof rights],
  );
  const nodes = tree(info?.companies || [], info?.departments || []);
  const region = scope.slice(2);
  const company =
    scope.startsWith('c:') || scope.startsWith('n:') ? region : undefined;
  const department = scope.startsWith('d:')
    ? region
    : scope === 'unassigned' || scope.startsWith('n:')
      ? '__none__'
      : undefined;
  const clear = () => {
    type('');
    search('');
    assign(undefined);
    filter('all');
    select('all');
  };
  const open = (r: Row, tab = 'overview') => show({ key: r.key, tab });
  const routes = (r: Row) => [
    ...(canAdd(r, rights)
      ? [{ key: 'add', label: '补全档案', onClick: () => onboard(r) }]
      : []),
    ...(r.user && rights.can_edit_user_roles
      ? [
          {
            key: 'job',
            label: '配置康复岗位',
            onClick: () => r.user && jobs(r.user),
          },
        ]
      : []),
    ...(r.employee
      ? [{ key: 'move', label: '人事变动', onClick: () => open(r, 'changes') }]
      : []),
    ...dirs
      .filter((k) => r[k])
      .map((k) => ({
        key: k,
        label: directories[k],
        onClick: () => openDirectory(k, r[k]),
      })),
  ];
  return (
    <div className={st.space}>
      <div className={st.metrics}>
        {metrics.map(([k, label, Icon]) => (
          <button
            type="button"
            key={k}
            aria-pressed={view === k}
            onClick={() => filter(k)}
          >
            <Icon />
            <span>{label}</span>
            <b>{info?.totals[k] ?? '—'}</b>
          </button>
        ))}
      </div>
      <div className={st.layout}>
        {full && (
          <ProCard className={st.tree}>
            <h3>
              <ApartmentOutlined /> 组织架构
            </h3>
            <Tree
              key={JSON.stringify(info?.companies)}
              defaultExpandedKeys={info?.companies.map((n) => `c:${n}`)}
              blockNode
              selectedKeys={[scope]}
              treeData={nodes}
              onSelect={(keys) => {
                if (keys.length) select(String(keys[0]));
              }}
            />
          </ProCard>
        )}
        <ProCard className={st.panel}>
          <div className={st.bar}>
            <h3>
              人员名册 <span>{info?.total ?? '—'}</span>
            </h3>
            <Space wrap size={6}>
              <Button
                aria-label="刷新人员"
                icon={<ReloadOutlined />}
                onClick={() => table.current?.reload()}
              />
              <Dropdown
                trigger={['click']}
                menu={{
                  items: dirs.map((k) => ({
                    key: k,
                    label: directories[k],
                    onClick: () => openDirectory(k),
                  })),
                }}
              >
                <Button>
                  专项管理 <DownOutlined />
                </Button>
              </Dropdown>
              {rights.can_create_employee && (
                <Button
                  icon={<UserAddOutlined />}
                  onClick={() => importing(true)}
                >
                  批量导入
                </Button>
              )}
              {sources.some((k) => rights[`can_create_${k}`]) && (
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => onboard()}
                >
                  新增人员
                </Button>
              )}
            </Space>
          </div>
          <div className={st.filters}>
            {!full && (
              <TreeSelect
                aria-label="所属组织"
                treeData={nodes}
                value={scope}
                onChange={select}
                treeDefaultExpandAll
              />
            )}
            <Input.Search
              allowClear
              placeholder="姓名、用户名、工号或账号"
              value={input}
              onChange={(e) => {
                type(e.target.value);
                if (!e.target.value) search('');
              }}
              onSearch={(v) => search(v.trim())}
            />
            {!!info && Object.keys(info.jobs).length > 0 && (
              <Select
                aria-label="康复岗位"
                value={job}
                allowClear
                placeholder="全部岗位"
                onChange={assign}
                options={Object.entries(info.jobs).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
            )}
            <Select
              aria-label="人员状态"
              value={view}
              options={views}
              onChange={filter}
            />
            <Button type="text" onClick={clear}>
              重置
            </Button>
          </div>
          {failure && (
            <Alert
              type="error"
              showIcon
              title={failure}
              action={
                <Button onClick={() => table.current?.reload()}>重试</Button>
              }
            />
          )}
          <ProTable<Row>
            className={st.table}
            actionRef={table}
            rowKey="key"
            size="middle"
            search={false}
            options={false}
            toolBarRender={false}
            cardBordered={false}
            cardProps={false}
            params={{ keyword, view, job, company, department }}
            scroll={
              mobile
                ? { y: '55dvh' }
                : { y: '100%', x: screens.xxl ? 990 : 800 }
            }
            pagination={{
              defaultPageSize: 20,
              showSizeChanger: !mobile,
              simple: mobile,
              showTotal: (n) => `共 ${n} 人`,
            }}
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    failure ? '人员名册未加载' : '没有符合条件的人员'
                  }
                >
                  {!failure && <Button onClick={clear}>清除筛选</Button>}
                </Empty>
              ),
            }}
            request={async ({ current, pageSize, ...params }) => {
              const id = ++seq.current;
              try {
                const { data, ...result } = await get<Listing>(
                  'personnel_center',
                  'listing',
                  { ...params, current, page_size: pageSize },
                );
                if (seq.current === id) {
                  update(result);
                  fail('');
                }
                return { data, ...result };
              } catch (e) {
                if (seq.current === id) {
                  fail(errorMessage(e));
                  update(undefined);
                }
                return { data: [], total: 0, success: true };
              }
            }}
            columns={[
              {
                title: '人员 / 工号',
                width: mobile ? undefined : screens.xxl ? 184 : 162,
                render: (_, r) => (
                  <div className={st.identity}>
                    <span className={st.initial}>
                      {r.display_name?.slice(0, 1) || '人'}
                    </span>
                    <div>
                      <Button
                        type="link"
                        className={st.name}
                        onClick={() => open(r)}
                      >
                        {r.display_name || r.user || r.employee}
                      </Button>
                      {!screens.xxl && r.employee && <Tag>{statusName(r)}</Tag>}
                      <small>
                        {kindName(r)} ·{' '}
                        {r.employee_number || r.employee || '未关联员工'}
                      </small>
                      {mobile && (
                        <>
                          <small>
                            {r.department || r.company || '未分配部门'} ·{' '}
                            {r.username || r.user || '未关联账号'}
                          </small>
                          <Readiness row={r} />
                        </>
                      )}
                    </div>
                  </div>
                ),
              },
              {
                title: '机构 / 部门',
                hideInTable: mobile,
                render: (_, r) => (
                  <>
                    {r.department || '未分配部门'}
                    <small>{r.company || '—'}</small>
                  </>
                ),
              },
              {
                title: '康复岗位 / 医疗科室',
                hideInTable: mobile,
                render: (_, r) => (
                  <>
                    {r.jobs?.map((k) => (
                      <Tag key={k}>{info?.jobs[k] || k}</Tag>
                    ))}
                    {!r.jobs?.length && (r.jobs ? '未分配' : '—')}
                    <small>{r.medical_department || '—'}</small>
                  </>
                ),
              },
              {
                title: '用户名 / 账号',
                hideInTable: mobile,
                render: (_, r) =>
                  r.user ? (
                    <>
                      <Badge
                        status={r.user_enabled ? 'success' : 'default'}
                        text={
                          r.username || (r.user_enabled ? '已启用' : '已停用')
                        }
                      />
                      <small title={r.user} className={st.email}>
                        {r.user}
                      </small>
                    </>
                  ) : (
                    <Typography.Text type="secondary">未关联</Typography.Text>
                  ),
              },
              {
                title: '档案状态',
                width: 114,
                hideInTable: !screens.xxl,
                render: (_, r) => (
                  <>
                    {statusName(r)}
                    <small>
                      {r.practitioner
                        ? r.practitioner_status === 'Active'
                          ? '医务已启用'
                          : '医务已停用'
                        : '无医务档案'}
                    </small>
                  </>
                ),
              },
              {
                title: '业务检查',
                width: screens.xxl ? 160 : 125,
                hideInTable: mobile,
                render: (_, r) => <Readiness row={r} />,
              },
              {
                title: '操作',
                valueType: 'option',
                width: mobile ? 81 : 110,
                fixed: mobile ? undefined : 'right',
                render: (_, r) => (
                  <Space size={0}>
                    <Button type="link" size="small" onClick={() => open(r)}>
                      详情
                    </Button>
                    {routes(r).length > 0 && (
                      <Dropdown trigger={['click']} menu={{ items: routes(r) }}>
                        <Button type="text" size="small" aria-label="人员操作">
                          {!mobile && '更多'}
                          <DownOutlined />
                        </Button>
                      </Dropdown>
                    )}
                  </Space>
                ),
              },
            ]}
          />
        </ProCard>
      </div>
      {person && (
        <PersonnelDetail
          {...controls}
          id={person.key}
          initial={person.tab}
          labels={info?.jobs || {}}
          onClose={() => show(undefined)}
          closeAndRefresh={() => {
            show(undefined);
            table.current?.reload();
          }}
        />
      )}
      {batch && (
        <Batch
          company={company}
          onClose={() => importing(false)}
          onDone={() => {
            importing(false);
            clear();
            table.current?.reload();
          }}
        />
      )}
    </div>
  );
}
