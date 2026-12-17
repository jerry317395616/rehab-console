import { ArrowRightOutlined, UserOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Link } from '@umijs/max';
import {
  Alert,
  Avatar,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Result,
  Space,
  Spin,
  Tabs,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import { useState } from 'react';
import { type Diagnosis, useData } from '../RoleList/workspace';
import ActionEditor, { type Action, actions } from './ActionEditor';
import s from './Center.module.css';
import {
  type Controls,
  canAdd,
  type Detail,
  directories,
  kindName,
  sources,
  statusName,
  useRecord,
} from './centerModel';

function Fields({ data }: { data: Record<string, string | null | undefined> }) {
  return (
    <Descriptions
      bordered
      size="small"
      column={{ xs: 1, sm: 2 }}
      items={Object.entries(data).map(([label, children]) => ({
        key: label,
        label,
        children: children || '—',
      }))}
    />
  );
}
function History({ id }: { id: string }) {
  const [page, go] = useState(1);
  const { value, error, reload } = useRecord<{
    data: {
      creation: string;
      owner: string;
      action_label: string;
      reason: string;
      summary: string;
    }[];
    more: boolean;
  }>('history', id, page);
  if (error)
    return (
      <Alert
        type="error"
        title={error}
        action={<Button onClick={reload}>重试</Button>}
      />
    );
  if (!value) return <Spin />;
  return (
    <>
      <p>展示人员中心的建档、岗位配置和人事办理记录。</p>
      {value.data.length ? (
        <Timeline
          items={value.data.map((r) => ({
            content: (
              <>
                <b>{r.action_label}</b> · {r.creation.slice(0, 16)} · {r.owner}
                <div>{r.summary}</div>
                <Typography.Text type="secondary">{r.reason}</Typography.Text>
              </>
            ),
          }))}
        />
      ) : (
        <Empty description="暂无办理记录" />
      )}
      <Space>
        <Button disabled={page === 1} onClick={() => go(page - 1)}>
          上一页
        </Button>
        <Button disabled={!value.more} onClick={() => go(page + 1)}>
          下一页
        </Button>
      </Space>
    </>
  );
}
function Permissions({ user }: { user: string }) {
  const { value, error, retry } = useData<Diagnosis>('diagnose', { user });
  if (error)
    return (
      <Alert
        type="warning"
        title={error}
        action={<Button onClick={retry}>重试</Button>}
      />
    );
  if (!value) return <Spin />;
  return (
    <div className={s.stack}>
      {value.issues.map((m) => (
        <Alert key={m} type="warning" showIcon title={m} />
      ))}
      <h4>业务权限检查</h4>
      {value.actions?.length
        ? value.actions.map((a) => (
            <div className={s.split} key={a.role + a.title + a.doctype}>
              <b>{a.title}</b>
              <span>{a.notes.join('、') || '检查通过'}</span>
            </div>
          ))
        : '暂无可检查的业务入口'}
      <h4>专项授权</h4>
      <div>
        {value.special
          .filter((k) => k.active)
          .map((k) => (
            <Tag key={k.key}>
              {k.label} · {k.until || '长期'}
            </Tag>
          ))}
        {!value.special.some((k) => k.active) && '暂无有效专项授权'}
      </div>
      <h4>数据范围</h4>
      <div>
        {value.scopes.map((k) => (
          <Tag key={k.kind + k.value + k.applies}>
            {k.kind} · {k.value}
            {k.applies ? ` / ${k.applies}` : ''}
          </Tag>
        ))}
        {!value.scopes.length && '按岗位和业务单据权限校验'}
      </div>
    </div>
  );
}
const target = (tip: string) =>
  /资质/.test(tip)
    ? 'licenses'
    : /部门|任命|工号/.test(tip)
      ? 'org'
      : /账号|岗位|身份|关联/.test(tip)
        ? 'account'
        : 'work';
type Props = Controls & {
  id: string;
  initial: string;
  labels: Record<string, string>;
  onClose: () => void;
  closeAndRefresh: () => void;
};
export default function PersonnelDetail(props: Props) {
  const { value, error, reload } = useRecord<Detail>('detail', props.id);
  return (
    <Drawer
      open
      title="人员详情"
      size="min(900px,100vw)"
      onClose={props.onClose}
    >
      {error ? (
        <Result
          status="warning"
          title={error}
          extra={<Button onClick={reload}>重新加载</Button>}
        />
      ) : value ? (
        <Profile {...props} detail={value} />
      ) : (
        <Spin />
      )}
    </Drawer>
  );
}
function Profile({
  detail,
  labels,
  initial,
  rights,
  links,
  openDirectory,
  jobs,
  onboard,
  onClose,
  closeAndRefresh,
}: Props & { detail: Detail }) {
  const [tab, go] = useState(initial);
  const [action, edit] = useState<Action>();
  const { row: r, employee, profile: p, medical } = detail;
  const hr = employee?.doc;
  const jobNames = r.jobs?.map((k) => labels[k] || k).join('、');
  const button = (key: Action, primary = false) => (
    <Button
      type={primary ? 'primary' : 'default'}
      danger={key === 'leave' || key === 'suspend'}
      onClick={() => edit(key)}
    >
      {actions[key]}
    </Button>
  );
  const notices = (items: string[], warning: boolean) =>
    items.map((t) => (
      <Alert
        key={t}
        type={warning ? 'warning' : 'info'}
        showIcon
        title={t}
        action={
          <Button type="link" size="small" onClick={() => go(target(t))}>
            查看 <ArrowRightOutlined />
          </Button>
        }
      />
    ));
  const files = (
    <Space wrap>
      {sources.map(
        (k) =>
          r[k] && (
            <Button key={k} onClick={() => openDirectory(k, r[k])}>
              {directories[k]}
            </Button>
          ),
      )}
      {canAdd(r, rights) && (
        <Button
          type="primary"
          onClick={() => {
            onClose();
            onboard(r);
          }}
        >
          补全档案
        </Button>
      )}
    </Space>
  );
  const org = (
    <Fields
      data={{
        所属机构: r.company,
        组织部门: r.department,
        医疗科室: r.medical_department,
        职务: hr?.designation,
        上级: hr?.reports_to,
        医务岗位: medical?.doc.rehab_staff_post,
        入职日期: hr?.date_of_joining,
        离职日期: hr?.relieving_date,
      }}
    />
  );
  return (
    <div className={s.stack}>
      <div className={s.card}>
        <Avatar size={50} src={p.photo} icon={<UserOutlined />} />
        <div>
          <b>{r.display_name}</b> <Tag>{kindName(r)}</Tag> {statusName(r)}
          <small>
            {[r.employee_number, r.company, r.department, r.medical_department]
              .filter(Boolean)
              .join(' · ') || '未关联机构'}
          </small>
        </div>
      </div>
      <Tabs
        activeKey={tab}
        onChange={go}
        tabBarGutter={18}
        items={[
          {
            key: 'overview',
            label: '身份概览',
            children: (
              <div className={s.stack}>
                <Fields
                  data={{
                    员工档案: r.employee,
                    医务人员: r.practitioner,
                    用户名: r.username,
                    登录账号: r.user,
                    康复岗位: jobNames,
                    医务状态: r.practitioner
                      ? r.practitioner_status === 'Active'
                        ? '启用'
                        : '停用'
                      : undefined,
                  }}
                />
                {files}
                <h4>业务检查</h4>
                {notices(r.issues, true)}
                {notices(r.notes, false)}
                {!r.issues.length && !r.notes.length && (
                  <Alert
                    showIcon
                    type="success"
                    title="当前可见档案未发现异常"
                  />
                )}
                <Typography.Text type="secondary">
                  仅核对可见资料，实际业务权限以对应功能的校验为准。
                </Typography.Text>
              </div>
            ),
          },
          {
            key: 'base',
            label: '基本资料',
            children: (
              <div className={s.stack}>
                <Fields
                  data={{
                    姓名: r.display_name,
                    工号: r.employee_number,
                    性别: hr?.gender,
                    出生日期: hr?.date_of_birth,
                    联系电话: p.phone,
                    用工类型: p.employment,
                    专业技术职称: p.title,
                  }}
                />
                <Space wrap>
                  {detail.can_profile && button('profile', true)}
                  {files}
                </Space>
              </div>
            ),
          },
          {
            key: 'org',
            label: '组织任职',
            children: (
              <div className={s.stack}>
                {org}
                <Space>
                  {detail.can_move &&
                    r.employee_status === 'Active' &&
                    button('move', true)}
                  {files}
                </Space>
              </div>
            ),
          },
          {
            key: 'licenses',
            label: '医务资质',
            children: (
              <div className={s.stack}>
                {[...r.issues, ...r.notes]
                  .filter((k) => k.includes('资质'))
                  .map((t) => (
                    <Alert key={t} type="warning" title={t} showIcon />
                  ))}
                {detail.credentials.length ? (
                  detail.credentials.map((c) => (
                    <ProCard
                      variant="outlined"
                      key={c.name + c.number}
                      title={c.name}
                    >
                      <Fields
                        data={{
                          证书编号: c.number,
                          执业范围: c.scope,
                          发证日期: c.issued,
                          有效期至: c.until,
                        }}
                      />
                    </ProCard>
                  ))
                ) : (
                  <Empty
                    description={
                      r.practitioner ? '暂无资质记录' : '请先补建医务档案'
                    }
                  />
                )}
                <Space wrap>
                  {detail.can_credential && button('credential', true)}
                  {files}
                </Space>
              </div>
            ),
          },
          {
            key: 'account',
            label: '账号与权限',
            children: (
              <div className={s.stack}>
                <Fields
                  data={{
                    用户名: r.username,
                    账号: r.user,
                    登录状态: r.user
                      ? r.user_enabled
                        ? '启用'
                        : '停用'
                      : undefined,
                    康复岗位: jobNames,
                  }}
                />
                <Space wrap>
                  {r.user && rights.can_edit_user_roles && (
                    <Button
                      type="primary"
                      onClick={() => {
                        onClose();
                        if (r.user) jobs(r.user);
                      }}
                    >
                      配置康复岗位
                    </Button>
                  )}
                  {files}
                </Space>
                {r.user && <Permissions user={r.user} />}
              </div>
            ),
          },
          {
            key: 'work',
            label: '康复业务',
            children: (
              <div className={s.stack}>
                {Object.keys(r.work).length ? (
                  <Fields
                    data={Object.fromEntries(
                      Object.entries(r.work).map(([k, n]) => [k, String(n)]),
                    )}
                  />
                ) : (
                  <Empty description="暂无可见业务数据" />
                )}
                <Typography.Text type="secondary">
                  按当前机构和授权范围统计。以下入口打开对应业务目录。
                </Typography.Text>
                <Space wrap>
                  {links.projectRoute && (
                    <Link to={links.projectRoute}>人员项目对照</Link>
                  )}
                  {links.teamRoute && (
                    <Link to={links.teamRoute}>治疗组管理</Link>
                  )}
                  {links.rosterRoute && (
                    <Link to={links.rosterRoute}>排班明细</Link>
                  )}
                </Space>
              </div>
            ),
          },
          {
            key: 'changes',
            label: '人事变动',
            children: (
              <div className={s.stack}>
                {org}
                <Alert
                  showIcon
                  type="info"
                  title="确认前会检查在办任务、任职和账号影响"
                  description="交接登记仅保留交接说明。未完成治疗、排班等仍须在原业务中办理。复职后需重新核对医务身份、账号及岗位。"
                />
                <Space wrap>
                  {detail.can_move &&
                    r.employee_status === 'Active' &&
                    button('move', true)}
                  {detail.can_move &&
                    r.employee_status !== 'Left' &&
                    button('handover')}
                  {detail.can_status &&
                    r.employee_status === 'Active' &&
                    button('suspend')}
                  {detail.can_status &&
                    ['Suspended', 'Inactive'].includes(
                      r.employee_status || '',
                    ) &&
                    button('resume')}
                  {detail.can_status &&
                    ['Active', 'Suspended'].includes(r.employee_status || '') &&
                    button('leave')}
                  {(!r.employee || (!detail.can_move && !detail.can_status)) &&
                    '暂无可办理的员工变动'}
                </Space>
              </div>
            ),
          },
          {
            key: 'history',
            label: '操作记录',
            children: <History id={r.key} />,
          },
        ]}
      />
      {action && (
        <ActionEditor
          action={action}
          detail={detail}
          onClose={() => edit(undefined)}
          onDone={closeAndRefresh}
        />
      )}
    </div>
  );
}
