import {
  ArrowRightOutlined,
  BankOutlined,
  CheckCircleFilled,
  PlusOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Empty,
  Input,
  Pagination,
  Segmented,
  Skeleton,
  Space,
  Tag,
  Timeline,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import DepartmentEditorDrawer, {
  type DepartmentEditor,
} from '../DepartmentList/DepartmentEditorDrawer';
import type { Person } from '../DepartmentList/directory';
import type { DepartmentNode } from '../DepartmentList/service';
import { creationError } from '../UserList/creationErrors';
import s from './Organization.module.css';
import { Differences } from './OrganizationProfile';
import {
  type Entry,
  type Org,
  orgHistory,
  orgPeople,
  type Tab,
} from './service';

export function Overview({
  org,
  name,
  go,
}: {
  org: Org;
  name: string;
  go: (t: Tab) => void;
}) {
  return (
    <div className={s.sections}>
      <div className={s.banner}>
        {org.profile.logo ? (
          <img src={org.profile.logo} alt="机构标识" width={54} height={54} />
        ) : (
          <BankOutlined />
        )}
        <div>
          <h3>
            {name}{' '}
            <Tag color={org.enabled ? 'success' : 'default'}>
              {org.enabled ? '康复业务已启用' : '康复业务已暂停'}
            </Tag>
          </h3>
          <span>
            {[
              org.code,
              org.category,
              org.profile.grade,
              org.director && `负责人 ${org.director}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      </div>
      <div className={s.quick}>
        {(
          [
            ['启用部门', org.departments, 'departments'],
            ['在职人员', org.staff, 'people'],
            ['关联医疗科室', org.medical?.length, 'departments'],
          ] as const
        ).map(([label, value, key]) => (
          <button
            key={label}
            type="button"
            disabled={value == null}
            onClick={() => go(key)}
          >
            <span>{label}</span>
            <b>{value ?? '—'}</b>
            {value != null && <ArrowRightOutlined />}
          </button>
        ))}
      </div>
      <ProCard
        className={s.section}
        title={
          <Space>
            配置检查
            <Tag color={org.checks.length ? 'warning' : 'success'}>
              {org.checks.length ? `${org.checks.length} 项待完善` : '检查通过'}
            </Tag>
          </Space>
        }
      >
        {org.checks.length ? (
          org.checks.map((x) => (
            <button
              type="button"
              className={s.issue}
              key={x.tab + x.label}
              onClick={() => go(x.tab)}
            >
              <WarningOutlined />
              <span>{x.label}</span>
              <small>
                查看
                <ArrowRightOutlined />
              </small>
            </button>
          ))
        ) : (
          <Space>
            <CheckCircleFilled />
            可见配置中没有待完善项
          </Space>
        )}
        <div className={s.note}>
          按当前账号的可见范围检查。缺少查看权限的项目以横线显示。
        </div>
      </ProCard>
    </div>
  );
}

function usePage<T>(
  loader: () => Promise<{ data: T[]; total: number }>,
  key: string,
) {
  const [refresh, set] = useState(0);
  const [error, fail] = useState('');
  const [rows, load] = useState<{ data: T[]; total: number }>();
  // The request identity includes company, page and the applied keyword.
  useEffect(() => {
    let active = true;
    load(undefined);
    fail('');
    loader()
      .then((r) => {
        if (active) load(r);
      })
      .catch((e) => {
        if (active) fail(creationError(e, '加载失败，请重新查询。').message);
      });
    return () => {
      active = false;
    };
  }, [key, refresh]);
  return {
    rows,
    problem: error ? (
      <Alert
        showIcon
        title={error}
        type="error"
        action={<Button onClick={() => set((v) => v + 1)}>重试</Button>}
      />
    ) : null,
  };
}
export function History({ company }: { company: string }) {
  const [current, page] = useState(1);
  const { rows, problem } = usePage<Entry>(
    () => orgHistory(company, current),
    JSON.stringify([company, current]),
  );
  return (
    <ProCard title="机构变更记录" className={s.section}>
      {problem ||
        (!rows ? (
          <Skeleton active />
        ) : !rows.total ? (
          <Empty description="暂无机构变更记录" />
        ) : (
          <>
            <Timeline
              items={rows.data.map((r) => ({
                content: (
                  <div className={s.record}>
                    <b>{r.operation}</b>　{r.owner} · {r.creation.slice(0, 19)}
                    <p>{r.change_reason}</p>
                    <Differences changes={r.changes} />
                  </div>
                ),
              }))}
            />
            <Pagination
              current={current}
              pageSize={20}
              onChange={page}
              total={rows.total}
              hideOnSinglePage
              showSizeChanger={false}
            />
          </>
        ))}
    </ProCard>
  );
}

export function Related({
  org,
  company,
  people,
  refresh,
}: {
  org: Org;
  company: string;
  people: boolean;
  refresh: () => void;
}) {
  const [panel, open] = useState<DepartmentEditor>();
  const [current, page] = useState(1);
  const [term, search] = useState('');
  const [type, setType] = useState('employees');
  const clinical = type === 'clinical';
  const { rows, problem } = usePage<Person>(
    () =>
      people
        ? orgPeople(company, current, term, type)
        : Promise.resolve({ data: [], total: 0 }),
    JSON.stringify([company, people, term, current, type]),
  );
  const changed = useRef(false);
  const departments = org.nodes.filter(
    (n) =>
      !term ||
      [
        n.department_name,
        n.name,
        n.profile?.manager_name,
        n.profile?.code,
        n.profile?.medical?.join('、'),
      ].some((v) => v?.includes(term)),
  );
  return (
    <ProCard
      className={s.section}
      title={people ? '机构人员' : '所属部门'}
      extra={
        !people &&
        org.caps.can_manage_scope &&
        org.caps.can_create && (
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() => open({ kind: 'create', company })}
          >
            新增部门
          </Button>
        )
      }
    >
      {people && org.caps.can_clinical && (
        <Segmented
          style={{ marginRight: 12, marginBottom: 12 }}
          value={type}
          options={[
            { label: '在职员工', value: 'employees' },
            { label: '医务人员', value: 'clinical' },
          ]}
          onChange={(v) => {
            setType(String(v));
            search('');
            page(1);
          }}
        />
      )}
      <Input.Search
        allowClear
        key={type}
        style={{ maxWidth: 320, marginBottom: 12 }}
        placeholder={
          clinical
            ? '搜索医务人员姓名或编号'
            : people
              ? '搜索姓名或员工编号'
              : '搜索部门、负责人或关联科室'
        }
        onSearch={(v) => {
          search(v.trim());
          page(1);
        }}
      />
      {people ? (
        problem || (
          <ProTable<Person>
            rowKey="name"
            size="small"
            cardProps={false}
            search={false}
            toolBarRender={false}
            scroll={{ x: 540 }}
            loading={!rows}
            dataSource={rows?.data || []}
            pagination={{
              total: rows?.total || 0,
              current,
              pageSize: 20,
              onChange: page,
              showSizeChanger: false,
            }}
            columns={[
              {
                title: clinical ? '医务人员' : '在职员工',
                dataIndex: 'employee_name',
              },
              {
                title: clinical ? '医务人员编号' : '员工编号',
                render: (_, r) =>
                  clinical ? r.name : r.employee_number || r.name,
              },
              {
                title: clinical ? '医疗科室' : '职务',
                dataIndex: clinical ? 'medical_department' : 'designation',
              },
              {
                title: '所属部门',
                render: (_, r) =>
                  r.department &&
                  org.nodes.some((n) => n.name === r.department) ? (
                    <Button
                      size="small"
                      type="link"
                      onClick={() =>
                        open({
                          kind: 'view',
                          department: r.department,
                          tab: 'people',
                        })
                      }
                    >
                      {r.department}
                    </Button>
                  ) : (
                    r.department || '—'
                  ),
              },
            ]}
          />
        )
      ) : (
        <ProTable<DepartmentNode>
          rowKey="name"
          size="small"
          cardProps={false}
          search={false}
          toolBarRender={false}
          dataSource={departments}
          pagination={{
            pageSize: 10,
            showSizeChanger: false,
            hideOnSinglePage: true,
          }}
          scroll={{ x: 610 }}
          columns={[
            {
              title: '部门名称',
              render: (_, n) => (
                <button
                  type="button"
                  className={s.name}
                  onClick={() => open({ kind: 'view', department: n.name })}
                >
                  {n.department_name || n.name}
                  {!!n.disabled && <Tag>停用</Tag>}
                </button>
              ),
            },
            {
              title: '负责人',
              render: (_, n) => n.profile?.manager_name || '—',
            },
            { title: '直属在职', render: (_, n) => n.profile?.direct ?? '—' },
            {
              title: '医疗科室',
              render: (_, n) =>
                org.caps.can_read_map ? (
                  <Button
                    type="link"
                    size="small"
                    onClick={() =>
                      open({
                        kind: 'view',
                        department: n.name,
                        tab: 'mappings',
                      })
                    }
                  >
                    {n.profile?.medical?.join('、') || '查看关联'}
                  </Button>
                ) : (
                  '—'
                ),
            },
            {
              title: '配置检查',
              render: (_, n) => (
                <span className={s.amber}>
                  {n.profile?.issues?.join('、') || '—'}
                </span>
              ),
            },
          ]}
        />
      )}
      {panel && (
        <DepartmentEditorDrawer
          editor={panel}
          nodes={org.nodes}
          caps={org.caps}
          onSelect={open}
          onClose={() => {
            open(undefined);
            if (changed.current) refresh();
          }}
          onSaved={() => {
            changed.current = true;
          }}
        />
      )}
    </ProCard>
  );
}
