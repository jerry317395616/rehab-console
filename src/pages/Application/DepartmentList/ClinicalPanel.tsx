import {
  ApartmentOutlined,
  CalendarOutlined,
  EditOutlined,
  LeftOutlined,
  MedicineBoxOutlined,
  RightOutlined,
  ScheduleOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { ProCard, type ProColumns, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Badge,
  Button,
  DatePicker,
  Descriptions,
  Empty,
  Space,
  Spin,
  Tabs,
  Tag,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import { kinds } from '../RosterPlans/service';
import styles from './ClinicalPanel.module.css';
import DepartmentPeople from './DepartmentPeople';
import { type Change, changes, type DirectoryCaps } from './directory';
import {
  type DepartmentContext,
  type DepartmentNode,
  getDepartment,
} from './service';

type Row = {
  name: string;
  department?: string;
  units?: string[];
  starts_at?: string;
  ends_at?: string;
};
const views = {
  teams: '治疗组',
  projects: '治疗项目',
  roster: '排班日程',
  resources: '治疗资源',
};
type View = keyof typeof views;
const unit: ProColumns<Row> = { title: '医疗科室', dataIndex: 'department' };
const columns: Record<View, ProColumns<Row>[]> = {
  teams: [{ title: '治疗组名称', dataIndex: 'team_name' }, unit],
  projects: [
    { title: '可执行项目', dataIndex: 'project' },
    { title: '适用医疗科室', render: (_, r) => r.units?.join('、') },
  ],
  resources: [
    { title: '资源名称', dataIndex: 'resource_name' },
    {
      title: '类别',
      dataIndex: 'resource_type',
      valueEnum: { Room: '治疗场地', Equipment: '设备' },
    },
    unit,
  ],
  roster: [
    {
      title: '班次时间',
      render: (_, row) =>
        dayjs(row.starts_at).format('MM-DD HH:mm') +
        ' – ' +
        dayjs(row.ends_at).format(
          dayjs(row.ends_at).isSame(row.starts_at, 'day')
            ? 'HH:mm'
            : 'MM-DD HH:mm',
        ),
    },
    { title: '人员', dataIndex: 'staff_name' },
    { title: '班次', dataIndex: 'work_kind', valueEnum: kinds },
    unit,
  ],
};

function Activity({
  department,
  section,
  today,
}: {
  department: string;
  section: View;
  today?: string;
}) {
  const [date, setDate] = useState(() => dayjs(today).format('YYYY-MM-DD'));
  const [rows, setRows] = useState<Row[]>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    setRows(undefined);
    setError('');
    get<{ rows: Row[] }>('department_clinical', 'workspace', {
      department,
      section,
      ...(section === 'roster' ? { date } : {}),
    })
      .then((result) => {
        if (live) setRows(result.rows);
      })
      .catch((e) => {
        if (live) setError(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [department, section, date, attempt]);
  const roster = section === 'roster';
  const shift = (n: number) =>
    setDate(dayjs(date).add(n, 'day').format('YYYY-MM-DD'));
  return (
    <>
      {roster && (
        <Space wrap className={styles.dates}>
          <Button
            aria-label="前七天"
            icon={<LeftOutlined />}
            onClick={() => shift(-7)}
          />
          <DatePicker
            aria-label="排班起始日"
            allowClear={false}
            value={dayjs(date)}
            onChange={(day) => {
              if (day) setDate(day.format('YYYY-MM-DD'));
            }}
          />
          <span>至 {dayjs(date).add(6, 'day').format('YYYY-MM-DD')}</span>
          <Button
            aria-label="后七天"
            icon={<RightOutlined />}
            onClick={() => shift(7)}
          />
          <Button onClick={() => setDate(dayjs(today).format('YYYY-MM-DD'))}>
            回到今天
          </Button>
        </Space>
      )}
      {error ? (
        <Alert
          showIcon
          type="warning"
          title={error}
          action={
            <Button size="small" onClick={() => retry((n) => n + 1)}>
              重试
            </Button>
          }
        />
      ) : (
        <ProTable<Row>
          key={date}
          loading={!rows}
          rowKey="name"
          cardProps={false}
          search={false}
          toolBarRender={false}
          size="small"
          pagination={{
            pageSize: 12,
            showSizeChanger: false,
            hideOnSinglePage: true,
          }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  roster
                    ? '这七天内没有可见的启用班次'
                    : '暂无可见的' + views[section]
                }
              />
            ),
          }}
          dataSource={rows || []}
          scroll={{ x: roster ? 570 : 350 }}
          columns={columns[section]}
        />
      )}
    </>
  );
}

function Overview({
  context,
  node,
  onEdit,
  onLinks,
}: {
  context: DepartmentContext;
  node: DepartmentNode;
  onEdit: () => void;
  onLinks: () => void;
}) {
  const profile = context.profile || {};
  const medical = profile.medical || [];
  const fallback =
    profile.default_medical || (medical.length === 1 ? medical[0] : undefined);
  const work = context.workload;
  const brief = [
    { label: '直属在职', value: profile.direct, icon: <TeamOutlined /> },
    {
      label: '在用医务人员',
      value: work?.practitioners,
      icon: <MedicineBoxOutlined />,
    },
    { label: '有效排班计划', value: work?.plans, icon: <CalendarOutlined /> },
    { label: '未完成治疗任务', value: work?.tasks, icon: <ScheduleOutlined /> },
  ];
  return (
    <div className={styles.content}>
      <div className={styles.metrics}>
        {brief.map(({ label, value, icon }) => (
          <div key={label}>
            <span aria-hidden="true">{icon}</span>
            <div>
              {label}
              <b>{value ?? '—'}</b>
            </div>
          </div>
        ))}
      </div>
      <ProCard
        title="科室资料"
        size="small"
        variant="outlined"
        extra={
          context.can_edit && (
            <Button
              icon={<EditOutlined />}
              type="link"
              size="small"
              onClick={onEdit}
            >
              编辑科室
            </Button>
          )
        }
      >
        <Descriptions
          size="small"
          column={{ xs: 1, md: 2, xxl: 3 }}
          items={[
            { label: '科室编码', children: profile.code || '—' },
            { label: '科室分类', children: profile.category || '未分类' },
            {
              label: '组织状态',
              children: context.read_fields.includes('disabled') ? (
                <Badge
                  status={node.disabled ? 'default' : 'success'}
                  text={node.disabled ? '停用' : '启用'}
                />
              ) : (
                '—'
              ),
            },
            {
              label: '上级部门',
              children: context.department.parent_department || '—',
            },
            {
              label: '负责人',
              children:
                profile.manager_name ||
                (profile.manager_hidden ? '待核实' : '—'),
            },
            { label: '联系电话', children: profile.phone || '—' },
            { label: '办公地点', children: profile.office || '—' },
            { label: '成立日期', children: profile.established || '—' },
            { label: '科室简称', children: profile.short_name || '—' },
          ]}
        />
      </ProCard>
      {context.can_read_map && (
        <ProCard
          variant="outlined"
          size="small"
          title="医疗业务"
          extra={
            <Button
              type="link"
              size="small"
              icon={<ApartmentOutlined />}
              onClick={onLinks}
            >
              管理关联
            </Button>
          }
        >
          <Space wrap>
            {medical.length
              ? medical.map((m) => (
                  <Tag key={m} color={fallback === m ? 'cyan' : 'default'}>
                    {m}
                    {profile.default_medical === m
                      ? ' · 默认'
                      : fallback === m
                        ? ' · 自动带出'
                        : ''}
                  </Tag>
                ))
              : '暂无启用的医疗科室关联'}
          </Space>
          {medical.length > 0 && (
            <>
              <div className={styles.activity}>
                {[
                  ['启用治疗组', work?.teams],
                  ['治疗资源', work?.resources],
                  ['未结束班次', work?.slots],
                  ['未来预约', work?.bookings],
                  ['待审或有效医嘱', work?.orders],
                  ['近 30 天治疗记录', work?.sessions],
                ].map(([label, n]) => (
                  <span key={String(label)}>
                    {label}
                    <b>{n ?? '—'}</b>
                  </span>
                ))}
              </div>
              <div className={styles.note}>
                按本机构关联的医疗科室统计，包含共享业务。仅展示已获授权的数据。
              </div>
            </>
          )}
        </ProCard>
      )}
      {profile.issues?.length ? (
        <Alert showIcon type="info" title={profile.issues.join(' · ')} />
      ) : null}
    </div>
  );
}

export default function ClinicalPanel({
  node,
  nodes,
  caps,
  version,
  onSaved,
  onEdit,
  onLinks,
}: {
  node: DepartmentNode;
  nodes: DepartmentNode[];
  caps: DirectoryCaps;
  version: number;
  onSaved: () => void;
  onEdit: () => void;
  onLinks: () => void;
}) {
  const [context, setContext] = useState<DepartmentContext>();
  const [error, setError] = useState('');
  const [tab, setTab] = useState('basic');
  useEffect(() => {
    let live = true;
    setError('');
    setContext(undefined);
    getDepartment(node.name)
      .then((value) => {
        if (live) setContext(value);
      })
      .catch((reason) => {
        if (live) setError(errorMessage(reason));
      });
    return () => {
      live = false;
    };
  }, [node.name, version]);
  if (error)
    return (
      <Alert
        showIcon
        type="warning"
        title={error}
        action={<Button onClick={onSaved}>重试</Button>}
      />
    );
  if (!context) return <Spin className={styles.loading} />;
  const linked = Boolean(context.profile?.medical?.length);
  const items = [
    {
      key: 'basic',
      label: '基本信息',
      children: (
        <Overview
          context={context}
          node={node}
          onEdit={onEdit}
          onLinks={onLinks}
        />
      ),
    },
    ...(context.staff
      ? [
          {
            key: 'people',
            label: '科室人员',
            children: (
              <DepartmentPeople
                department={context.department}
                nodes={nodes}
                onSaved={onSaved}
              />
            ),
          },
        ]
      : []),
    ...(context.can_read_map
      ? (Object.keys(views) as View[]).map((section) => ({
          key: section,
          label: views[section],
          children: linked ? (
            <Activity
              department={node.name}
              section={section}
              today={caps.today}
            />
          ) : (
            <Empty description="当前部门尚未关联启用的医疗科室">
              <Button onClick={onLinks}>查看科室关联</Button>
            </Empty>
          ),
        }))
      : []),
    {
      key: 'history',
      label: '操作记录',
      children: (
        <ProTable<Change>
          size="small"
          rowKey="name"
          toolBarRender={false}
          cardProps={false}
          search={false}
          pagination={{
            pageSize: 10,
            showSizeChanger: false,
            hideOnSinglePage: true,
          }}
          request={({ current }) => changes(node.name, current)}
          columns={[
            { title: '时间', dataIndex: 'creation', valueType: 'dateTime' },
            { title: '操作', dataIndex: 'action_label' },
            { title: '变更内容', dataIndex: 'summary' },
            {
              title: '操作人',
              dataIndex: 'owner',
              hideInTable: !context.can_manage_scope,
            },
          ]}
          scroll={{ x: 540 }}
        />
      ),
    },
  ];
  return (
    <Tabs
      className={styles.tabs}
      destroyOnHidden
      activeKey={items.some((i) => i.key === tab) ? tab : 'basic'}
      onChange={setTab}
      items={items}
    />
  );
}
