import {
  AuditOutlined,
  CalendarOutlined,
  CheckCircleFilled,
  ClusterOutlined,
  EditOutlined,
  HistoryOutlined,
  IdcardOutlined,
  MedicineBoxOutlined,
  MoreOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SolutionOutlined,
  TeamOutlined,
  TransactionOutlined,
  UserSwitchOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { ProCard, StatisticCard } from '@ant-design/pro-components';
import {
  Avatar,
  Badge,
  Button,
  Dropdown,
  Empty,
  Modal,
  Result,
  Segmented,
  Select,
  Skeleton,
  Space,
  Tag,
  Tooltip,
} from 'antd';
import { useState } from 'react';
import { permissionLabels } from '../RolePermissions/service';
import { Grants, ScopeEditor } from './Governance';
import s from './Jobs.module.css';
import { Check, JobHistory, MemberDrawer } from './Members';
import RoleDetailsDrawer from './RoleDetailsDrawer';
import RoleEditorDrawer from './RoleEditorDrawer';
import { type Job, type Overview, useData } from './workspace';

const iconMap: Record<string, typeof TeamOutlined> = {
  康复系统管理员: SafetyCertificateOutlined,
  康复科负责人: ClusterOutlined,
  'Rehab Physician': MedicineBoxOutlined,
  'Rehab Therapist': SolutionOutlined,
  登记与预约员: CalendarOutlined,
  'Rehab Billing Clerk': TransactionOutlined,
};
const missing = (job: Job) => job.features.filter((f) => f.missing?.length);
const summary = (job: Job) =>
  job.disabled
    ? '已停用'
    : missing(job).length
      ? `${missing(job).length} 项待核对`
      : job.features.some((f) => f.missing == null)
        ? '检查范围受限'
        : job.features.some((f) => f.owner?.length)
          ? '有创建者限制'
          : '基础权限齐全';

function Compare({ jobs, onClose }: { jobs: Job[]; onClose: () => void }) {
  const [left, a] = useState(jobs[0].name);
  const [right, b] = useState(jobs[1].name);
  const pair = [left, right].map((k) => jobs.find((j) => j.name === k) as Job);
  const targets = Array.from(
    new Set(pair.flatMap((j) => j.features.map((f) => f.doctype))),
  );
  return (
    <Modal
      open
      width={810}
      title="对比岗位"
      onCancel={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      <div className={s.compare}>
        <b>业务依赖</b>
        {pair.map((j, i) => (
          <Select
            key={i ? 'right' : 'left'}
            aria-label={i ? '对比岗位' : '基准岗位'}
            value={j.name}
            options={jobs.map((o) => ({
              label: o.label,
              value: o.name,
              disabled: pair[1 - i].name === o.name,
            }))}
            onChange={i ? b : a}
          />
        ))}
        <b>数据范围</b>
        {pair.map((j) => (
          <span key={j.name}>{j.scope}</span>
        ))}
        {targets.flatMap((dt) => [
          <b key={dt}>
            {
              pair.flatMap((j) => j.features).find((f) => f.doctype === dt)
                ?.feature
            }
          </b>,
          ...pair.map((j) => {
            const f = j.features.find((obj) => obj.doctype === dt);
            return (
              <span key={j.name + dt}>
                {f
                  ? f.missing == null
                    ? '未核验'
                    : f.required.map((r) => (
                        <Tag
                          key={r}
                          color={f.missing?.includes(r) ? 'warning' : 'cyan'}
                        >
                          {f.missing?.includes(r) ? '缺' : ''}
                          {permissionLabels[r]}
                          {f.owner?.includes(r) ? '（本人）' : ''}
                        </Tag>
                      ))
                  : '—'}
              </span>
            );
          }),
        ])}
      </div>
      <p className={s.hint}>
        对比各岗位模板所需的基础权限。横线表示该岗位模板未要求此项。
      </p>
    </Modal>
  );
}

export default function JobBoard({
  showPermissions,
  onNative,
}: {
  showPermissions: (name: string) => void;
  onNative?: () => void;
}) {
  const [tab, switchTab] = useState('岗位概览');
  const [person, inspect] = useState('');
  const [version, refresh] = useState(0);
  const [panel, setPanel] = useState<{
    kind:
      | 'detail'
      | 'edit'
      | 'members'
      | 'allAudit'
      | 'audit'
      | 'diagnose'
      | 'compare'
      | 'scope';
    job?: Job;
  }>();
  const { value, error, retry } = useData<Overview>('overview', {}, version);
  const close = () => setPanel(undefined);
  if (error)
    return (
      <Result
        status="warning"
        title="无法读取岗位概览"
        subTitle={error}
        extra={<Button onClick={retry}>重新加载</Button>}
      />
    );
  if (!value)
    return (
      <ProCard>
        <Skeleton active paragraph={{ rows: 6 }} />
      </ProCard>
    );
  const { jobs, people, can_permissions: configure } = value;
  if (!jobs.length) return <Empty description="没有可见的康复岗位" />;
  const warnings = jobs.filter((j) => !j.disabled && missing(j).length);
  const restricted = jobs.some(
    (j) => !j.disabled && j.features.some((f) => f.missing == null),
  );
  const role = panel?.job;
  const tools = [
    { title: '标准岗位', value: jobs.length, icon: <IdcardOutlined /> },
    {
      title: '已启用',
      value: jobs.filter((j) => !j.disabled).length,
      icon: <CheckCircleFilled />,
    },
    { title: '已授权人员', value: people ?? '—', icon: <TeamOutlined /> },
    {
      title: '待核对岗位',
      value: restricted && !warnings.length ? '—' : warnings.length,
      icon: <WarningOutlined />,
    },
  ];
  return (
    <section className={s.board} aria-label="康复岗位管理">
      <div className={s.toolbar}>
        <div>
          <Segmented
            className={s.tabs}
            aria-label="岗位管理功能"
            value={tab}
            onChange={switchTab}
            options={[
              '岗位概览',
              '岗位成员',
              '业务权限',
              '数据权限',
              '专项授权',
              '变更记录',
            ]}
          />
        </div>
        <Space wrap size={8}>
          {onNative && (
            <Button type="text" onClick={onNative}>
              全部角色
            </Button>
          )}
          <Button
            icon={<ReloadOutlined />}
            aria-label="刷新岗位"
            onClick={() => refresh((v) => v + 1)}
          />
          <Button
            icon={<UserSwitchOutlined />}
            disabled={jobs.length < 2}
            onClick={() => setPanel({ kind: 'compare' })}
          >
            岗位对比
          </Button>
          <Button
            type="primary"
            icon={<AuditOutlined />}
            disabled={people == null}
            onClick={() => setPanel({ kind: 'diagnose' })}
          >
            {value.can_special ? '权限检查与专项授权' : '权限检查'}
          </Button>
        </Space>
      </div>
      {tab === '岗位概览' ? (
        <>
          <div className={s.metrics}>
            {tools.map((t) => (
              <StatisticCard
                key={t.title}
                className={s.stat}
                statistic={{
                  title: t.title,
                  value: t.value,
                  icon: <span className={s.icon}>{t.icon}</span>,
                }}
              />
            ))}
          </div>
          <div className={s.grid}>
            {jobs.map((job) => {
              const Icon = iconMap[job.name] || TeamOutlined;
              const count = job.members;
              const pending = missing(job);
              return (
                <ProCard
                  key={job.name}
                  className={s.card}
                  variant="outlined"
                  styles={{ body: { padding: 0 } }}
                >
                  <div className={s.main}>
                    <div className={s.top}>
                      <span className={s.icon}>
                        <Icon />
                      </span>
                      <h3>{job.label}</h3>
                      <Badge
                        status={job.disabled ? 'default' : 'success'}
                        text={job.disabled ? '停用' : '启用'}
                      />
                      <Dropdown
                        trigger={['click']}
                        menu={{
                          items: [
                            {
                              key: 'detail',
                              label: '岗位详情',
                              icon: <IdcardOutlined />,
                            },
                            {
                              key: 'scope',
                              label: '数据权限',
                              icon: <SafetyCertificateOutlined />,
                            },
                            ...(job.editable
                              ? [
                                  {
                                    key: 'edit',
                                    label: '高级设置',
                                    icon: <EditOutlined />,
                                  },
                                ]
                              : []),
                            ...(job.editable && people != null
                              ? [
                                  {
                                    key: 'audit',
                                    label: '变更记录',
                                    icon: <HistoryOutlined />,
                                  },
                                ]
                              : []),
                          ],
                          onClick: ({ key }) =>
                            setPanel({
                              kind: key as
                                | 'detail'
                                | 'edit'
                                | 'audit'
                                | 'scope',
                              job,
                            }),
                        }}
                      >
                        <Button
                          type="text"
                          className={s.more}
                          icon={<MoreOutlined />}
                          aria-label={`${job.label}更多操作`}
                        />
                      </Dropdown>
                    </div>
                    <p className={s.description}>{job.description}</p>
                    <div className={s.features}>
                      {job.features.slice(0, 3).map((f) => (
                        <span key={f.doctype}>{f.feature}</span>
                      ))}
                      {job.features.length > 3 && (
                        <Tooltip
                          title={job.features
                            .slice(3)
                            .map((f) => f.feature)
                            .join('、')}
                        >
                          <span>+{job.features.length - 3}</span>
                        </Tooltip>
                      )}
                    </div>
                    <div className={s.line}>
                      <button
                        type="button"
                        className={s.members}
                        disabled={count == null}
                        onClick={() => setPanel({ kind: 'members', job })}
                      >
                        {job.names.length > 0 && (
                          <Avatar.Group size={24}>
                            {Array.from(new Set(job.names))
                              .slice(0, 3)
                              .map((n) => (
                                <Avatar key={n} className={s.avatar}>
                                  {n.slice(0, 1)}
                                </Avatar>
                              ))}
                          </Avatar.Group>
                        )}
                        {count == null ? '成员不可见' : `${count} 位成员`}
                      </button>
                      <Tooltip
                        title={
                          pending.length
                            ? pending
                                .map(
                                  (f) =>
                                    f.feature +
                                    '缺少' +
                                    f.missing
                                      ?.map((k) => permissionLabels[k])
                                      .join('、'),
                                )
                                .join('，')
                            : job.scope
                        }
                      >
                        <span className={pending.length ? s.warning : s.hint}>
                          {pending.length ? <WarningOutlined /> : null}{' '}
                          {summary(job)}
                        </span>
                      </Tooltip>
                    </div>
                  </div>
                  <div className={s.foot}>
                    <Button
                      type="text"
                      icon={<TeamOutlined />}
                      disabled={count == null}
                      onClick={() => setPanel({ kind: 'members', job })}
                    >
                      管理成员
                    </Button>
                    <Button
                      type="text"
                      disabled={!configure}
                      icon={<SafetyCertificateOutlined />}
                      onClick={() => showPermissions(job.name)}
                    >
                      业务权限
                    </Button>
                  </div>
                </ProCard>
              );
            })}
          </div>
          <div className={s.hint}>
            人数按可见人员去重，含停用账号。检查仅覆盖岗位模板要求，实际可办理范围还受机构、科室和本人任务等限制。
            {restricted ? ' 部分业务对象未获检查权限。' : ''}
          </div>
        </>
      ) : tab === '专项授权' ? (
        value.can_special ? (
          <Grants inspect={inspect} />
        ) : (
          <Result
            status="info"
            title="专项授权由系统权限管理员办理"
            subTitle="医嘱复核、病历审核和退款审批按人授权。当前账号无法读取专项授权明细。"
          />
        )
      ) : (
        <ProCard variant="outlined">
          <div className={s.stack}>
            {tab === '变更记录' && (
              <div className={s.spread}>
                <b>岗位审计</b>
                <Button
                  disabled={people == null}
                  icon={<HistoryOutlined />}
                  onClick={() => setPanel({ kind: 'allAudit' })}
                >
                  查看全部记录
                </Button>
              </div>
            )}
            <div className={s.hint}>
              {
                (
                  {
                    岗位成员:
                      '按岗位管理授权人员，兼任岗位分别保留。人员资料和账号在人员管理中维护。',
                    业务权限:
                      '从业务功能核对必要权限，或对照不同模板版本检查额外授权和缺失项。',
                    数据权限:
                      '按岗位限制可见业务记录。在原有业务授权内，多岗位的附加范围取交集。',
                    变更记录:
                      '按岗位查看变更，或在全部记录中按时间、操作人和账号筛选。导出需要独立授权。',
                  } as Record<string, string>
                )[tab]
              }
            </div>
            {jobs.map((job) => (
              <div key={job.name} className={s.rule}>
                <div>
                  <b>{job.label}</b>
                  <div className={s.hint}>{job.description}</div>
                </div>
                <div>
                  {tab === '岗位成员' ? (
                    job.members == null ? (
                      '不可见'
                    ) : (
                      <>
                        {job.members} 位成员　
                        <span className={s.hint}>{job.names.join('、')}</span>
                      </>
                    )
                  ) : tab === '业务权限' ? (
                    summary(job)
                  ) : tab === '数据权限' ? (
                    <>
                      <Tag color="cyan">{job.data_limit || '沿用原授权'}</Tag>
                      <div className={s.hint}>{job.scope}</div>
                    </>
                  ) : (
                    <span className={s.hint}>{job.scope}</span>
                  )}
                </div>
                <div className={s.actions}>
                  {tab === '岗位成员' ? (
                    <Button
                      disabled={job.members == null}
                      onClick={() => setPanel({ kind: 'members', job })}
                    >
                      管理成员
                    </Button>
                  ) : tab === '业务权限' ? (
                    <Button
                      disabled={!configure}
                      onClick={() => showPermissions(job.name)}
                    >
                      查看与配置
                    </Button>
                  ) : tab === '数据权限' ? (
                    <Button onClick={() => setPanel({ kind: 'scope', job })}>
                      查看范围
                    </Button>
                  ) : (
                    <Button
                      disabled={!job.editable || people == null}
                      onClick={() => setPanel({ kind: 'audit', job })}
                    >
                      查看记录
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </ProCard>
      )}
      {person && (
        <Check
          user={person}
          overview={value}
          showPermissions={showPermissions}
          onChanged={() => {}}
          onClose={() => {
            inspect('');
            refresh((n) => n + 1);
          }}
        />
      )}
      {panel?.kind === 'scope' && role && (
        <ScopeEditor
          job={role}
          close={close}
          updated={() => {
            close();
            refresh((n) => n + 1);
          }}
        />
      )}
      {panel?.kind === 'compare' && <Compare jobs={jobs} onClose={close} />}
      {(panel?.kind === 'allAudit' || (panel?.kind === 'audit' && role)) && (
        <JobHistory
          role={role?.name}
          title={role?.label ?? '全部岗位'}
          overview={value}
          onClose={() => {
            close();
            refresh((n) => n + 1);
          }}
        />
      )}
      {(panel?.kind === 'members' || panel?.kind === 'diagnose') && (
        <MemberDrawer
          key={role?.name || 'check'}
          overview={value}
          job={role}
          onClose={() => {
            close();
            refresh((v) => v + 1);
          }}
          showPermissions={showPermissions}
        />
      )}
      <RoleDetailsDrawer
        role={panel?.kind === 'detail' ? role?.name : undefined}
        onClose={close}
      />
      <RoleEditorDrawer
        editor={
          panel?.kind === 'edit' && role
            ? { kind: 'edit', role: role.name }
            : undefined
        }
        onClose={close}
        onSaved={() => refresh((v) => v + 1)}
      />
    </section>
  );
}
