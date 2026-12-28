import {
  AuditOutlined,
  HistoryOutlined,
  PlusOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { type ProColumns, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Badge,
  Button,
  DatePicker,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Modal,
  Pagination,
  Segmented,
  Select,
  Skeleton,
  Space,
  Tag,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import { permissionDelta, permissionLabels } from '../RolePermissions/service';
import { AuditFilters, type Filters } from './Audit';
import { Confirm, scopeText } from './Governance';
import s from './Jobs.module.css';
import { SpecialNotice } from './SpecialNotice';
import {
  type Change,
  call,
  type Diagnosis,
  issue,
  type Job,
  label,
  type Overview,
  type Person,
  type Preview,
  type RecordRow,
  stateText,
  useData,
} from './workspace';

function Failed({ error, retry }: { error: string; retry: () => void }) {
  return (
    <Alert
      type="error"
      showIcon
      title={error}
      action={<Button onClick={retry}>重试</Button>}
    />
  );
}
const settings: Record<string, string> = {
  desk_access: '桌面访问',
  home_page: '主页',
  two_factor_auth: '两步验证',
  disabled: '停用',
  restrict_to_domain: '限制领域',
};
export function JobHistory({
  role,
  user,
  onClose,
  title,
  restore,
  overview,
  onChanged,
}: {
  role?: string;
  user?: string;
  onClose: () => void;
  title: string;
  restore?: (r: RecordRow) => void;
  overview?: Overview;
  onChanged?: () => void;
}) {
  const [operation, undo] = useState<{ data: Change; title?: string }>();
  const [current, page] = useState(1);
  const [filters, filter] = useState<Filters>({
    role: role || '',
    user: user || '',
  });
  const [restoreRow, select] = useState<RecordRow>();
  const { value, error, retry } = useData<{
    data: RecordRow[];
    more: boolean;
    can_export?: boolean;
  }>('history', { ...filters, current });
  return (
    <Drawer open title={`${title} · 变更记录`} onClose={onClose} size={760}>
      <div className={s.stack}>
        <div className={s.hint}>
          仅展示当前账号有权查看的记录。岗位设置、权限或数据范围变更、管理员岗位调整、专项授权及审计导出标记为高风险。
        </div>
        <AuditFilters
          role={role}
          user={user}
          overview={overview}
          filters={filters}
          apply={(next) => {
            filter(next);
            page(1);
            retry();
          }}
          canExport={!!value?.can_export && !!value?.data.length}
          refresh={() => {
            page(1);
            retry();
          }}
        />
        {error ? (
          <Failed error={error} retry={retry} />
        ) : !value ? (
          <Skeleton active />
        ) : value.data.length === 0 ? (
          <Empty description="本页暂无可见记录" />
        ) : (
          value.data.map((r) => (
            <article key={r.name} className={s.box}>
              <div className={s.spread}>
                <b>
                  {r.high && <Tag color="warning">高风险</Tag>}
                  {!role && r.job && overview
                    ? `${label(overview.jobs, r.job)} · `
                    : ''}
                  {r.event} {r.account}
                </b>
                <span className={s.hint}>{r.creation.slice(0, 19)}</span>
              </div>
              <p className={s.hint}>操作人　{r.owner}</p>
              {r.before && (
                <p>
                  {r.before.join('、') || '无岗位'} →{' '}
                  {r.after?.join('、') || '无岗位'}
                </p>
              )}
              {r.special && (
                <p>
                  {r.special.label} · {stateText(r.special.before)} →{' '}
                  {stateText(r.special.after)}
                </p>
              )}
              {r.settings &&
                Object.entries(r.settings.after).map(([k, v]) => (
                  <p key={k}>
                    {settings[k] || k}　{String(r.settings?.before[k] ?? '—')} →{' '}
                    {String(v ?? '—')}
                  </p>
                ))}
              {r.changes?.map((c) => (
                <div key={c.doctype}>
                  <b>{c.doctype}</b>
                  {permissionDelta(c.before, c.after).map((d) => (
                    <p key={d}>{d}</p>
                  ))}
                </div>
              ))}
              {restore && r.changes && (
                <Button onClick={() => restore(r)}>
                  将变更前的规则加入待保存
                </Button>
              )}
              {r.limits ? (
                <div className={s.auditChange}>
                  <p>变更前　{scopeText(r.limits.before)}</p>
                  <p>变更后　{scopeText(r.limits.after)}</p>
                  {r.can_restore && (
                    <Button size="small" onClick={() => select(r)}>
                      恢复此前范围
                    </Button>
                  )}
                </div>
              ) : (
                r.scope && (
                  <p>
                    {r.scope.before} → {r.scope.after}
                  </p>
                )
              )}
              {r.individual_rule && (
                <p>
                  {r.individual_rule.doctype}　
                  {permissionDelta(
                    r.individual_rule.before ? [r.individual_rule.before] : [],
                    r.individual_rule.after ? [r.individual_rule.after] : [],
                  ).join('，')}
                </p>
              )}
              {r.digest ? (
                <div className={s.auditChange}>
                  已导出 {r.count} 条 · 凭证摘要 {r.digest.slice(0, 16)}
                </div>
              ) : (
                r.count != null && (
                  <p>保存了 {r.count} 个可见业务对象的权限配置</p>
                )
              )}
              {r.restore && <Tag>按历史记录恢复</Tag>}
              {r.account &&
                r.before &&
                overview?.jobs.some(
                  (job) => job.name === r.job && job.can_assign,
                ) && (
                  <Button
                    onClick={() =>
                      undo({
                        data: {
                          action: r.event === '添加成员' ? 'remove' : 'add',
                          users: [r.account as string],
                          role: r.job,
                          restore: r.name,
                        },
                      })
                    }
                  >
                    恢复这次岗位变更
                  </Button>
                )}
              {r.account && r.special?.key && overview?.can_special && (
                <Button
                  onClick={() => {
                    if (!r.special?.key || !r.account) return;
                    const previous = r.special.before;
                    undo({
                      title: r.special.label,
                      data: {
                        action: previous.enabled ? 'grant' : 'revoke',
                        key: r.special.key,
                        user: r.account,
                        restore: r.name,
                        until: previous.until,
                        company: previous.company,
                      },
                    });
                  }}
                >
                  恢复此前专项授权
                </Button>
              )}
              {r.reason && <p>原因　{r.reason}</p>}
            </article>
          ))
        )}
        <div className={s.actions}>
          <Button disabled={current === 1} onClick={() => page(current - 1)}>
            上一页
          </Button>
          第 {current} 页
          <Button disabled={!value?.more} onClick={() => page(current + 1)}>
            下一页
          </Button>
        </div>
      </div>
      {restoreRow?.limits && (
        <Confirm
          title="恢复此前数据范围"
          data={{
            role: restoreRow.job,
            event: '数据权限',
            version: restoreRow.name,
            restore: restoreRow.name,
            rule: restoreRow.limits.before,
          }}
          close={() => select(undefined)}
          saved={() => {
            select(undefined);
            page(1);
            retry();
            onChanged?.();
          }}
        />
      )}
      {operation && overview && (
        <Review
          change={operation.data}
          specialLabel={operation.title}
          jobs={overview.jobs}
          onClose={() => undo(undefined)}
          onSaved={() => {
            undo(undefined);
            retry();
            onChanged?.();
          }}
        />
      )}
    </Drawer>
  );
}

function Review({
  change,
  specialLabel,
  companies,
  jobs,
  onClose,
  onSaved,
}: {
  change: Change;
  specialLabel?: string;
  companies?: string[];
  jobs: Job[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [until, date] = useState('until' in change ? change.until || '' : '');
  const [company, selectCompany] = useState(
    'company' in change ? change.company || '' : '',
  );
  const scoped =
    change.action === 'grant' &&
    [
      'Rehab Chart Reviewer',
      'Rehab Clinical Reviewer',
      'Rehab Refund Reviewer',
    ].includes(change.key);
  const [reason, note] = useState('');
  const [preview, set] = useState<Preview>();
  const [error, fail] = useState('');
  const [busy, loading] = useState(false);
  const pending = useRef(false);
  const { message } = App.useApp();
  const title = {
    add: '添加成员',
    remove: '移除成员',
    grant: '专项授权',
    revoke: '撤销专项授权',
  }[change.action];
  async function submit() {
    if (pending.current) return;
    pending.current = true;
    loading(true);
    fail('');
    const data = {
      ...change,
      reason: reason.trim(),
      ...(change.action === 'grant' ? { until, company } : {}),
    };
    try {
      if (!preview) set(await call<Preview>('preview', data, true));
      else {
        await call('apply_change', { ...data, token: preview.token }, true);
        void message.success(`${title}已完成`);
        window.dispatchEvent(new Event('rehab:permissions-updated'));
        onSaved();
      }
    } catch (e) {
      set(undefined);
      fail(issue(e));
    } finally {
      pending.current = false;
      loading(false);
    }
  }
  return (
    <Modal
      open
      title={`${title} · ${preview ? '确认变更' : '填写依据'}`}
      width={610}
      onCancel={() => {
        if (!busy) onClose();
      }}
      mask={{ closable: false }}
      keyboard={!busy}
      closable={!busy}
      confirmLoading={busy}
      onOk={submit}
      okButtonProps={{
        danger: change.action === 'remove' || change.action === 'revoke',
        disabled:
          !reason.trim() ||
          (change.action === 'grant' &&
            (!until || (change.key === 'Rehab Chart Reviewer' && !company))),
      }}
      okText={preview ? `确认${title}` : '预览变更'}
      cancelButtonProps={{ disabled: busy }}
      cancelText="取消"
    >
      <div className={s.stack}>
        {error && <Alert type="error" showIcon title={error} />}
        {'users' in change ? (
          <>
            <b>
              {label(jobs, change.role)} · {change.users.length} 人
            </b>
            {!preview && <div>{change.users.join('、')}</div>}
          </>
        ) : (
          <b>
            {change.user} · {preview?.label || specialLabel || change.key}
          </b>
        )}
        {preview &&
          (!('users' in change) || change.role === '康复系统管理员') && (
            <Alert
              type="warning"
              showIcon
              title="高风险权限变更"
              description={
                'users' in change
                  ? '本次操作会改变人员的康复系统管理权限，请核对账号与审批依据。'
                  : '请核对专项授权对象、机构范围和有效期，确认已取得相应审批。'
              }
            />
          )}
        {preview?.changes?.map((row) => (
          <div className={s.box} key={row.user}>
            <b>{row.user}</b>
            <p>
              {row.before.map((n) => label(jobs, n)).join('、') || '无康复岗位'}{' '}
              →{' '}
              {row.after.map((n) => label(jobs, n)).join('、') || '无康复岗位'}
            </p>
            {row.warnings.map((w) => (
              <div className={s.warning} key={w}>
                {w}
              </div>
            ))}
          </div>
        ))}
        {change.action === 'remove' && (
          <Alert
            type="warning"
            showIcon
            title="移除岗位不会转移任务。请核对可见待办及其他交接事项，完成交接后再确认。"
          />
        )}
        {preview?.before && preview.after && (
          <div>
            {stateText(preview.before)} → {stateText(preview.after)}
          </div>
        )}
        {change.restore && (
          <Alert
            title="将重新检查当前权限和该条历史记录。已过期或长期专项请按现行规则重新授权。"
            type="info"
            showIcon
          />
        )}
        {!preview && scoped && (
          <>
            <Select
              aria-label="专项授权机构"
              disabled={busy || !!change.restore}
              value={company || undefined}
              placeholder="指定授权机构"
              options={[
                ...(change.action === 'grant' &&
                change.key === 'Rehab Chart Reviewer'
                  ? []
                  : [{ label: '沿用原业务范围', value: '' }]),
                ...(companies || []).map((n) => ({ label: n, value: n })),
              ]}
              onChange={selectCompany}
            />
            <div className={s.hint}>
              {company
                ? '仅限所选机构，仍需具备该机构的业务权限。'
                : change.action === 'grant' &&
                    change.key === 'Rehab Chart Reviewer'
                  ? '病历审核必须指定机构。'
                  : '未指定机构时，按已有业务授权范围办理。'}
            </div>
          </>
        )}
        {!preview && change.action === 'grant' && (
          <DatePicker
            aria-label="授权截止日期"
            value={until ? dayjs(until) : null}
            placeholder="授权截止日期（含当天，按站点日期）"
            disabled={busy || !!change.restore}
            onChange={(d) => date(d?.format('YYYY-MM-DD') || '')}
          />
        )}
        {preview ? (
          <>
            <div>办理依据　{reason}</div>
            <Button disabled={busy} onClick={() => set(undefined)}>
              返回修改
            </Button>
          </>
        ) : (
          <Input
            aria-label="办理依据"
            disabled={busy}
            maxLength={300}
            showCount
            placeholder="填写变更原因或审批依据"
            value={reason}
            onChange={(e) => note(e.target.value)}
          />
        )}
      </div>
    </Modal>
  );
}

export function Check({
  user,
  overview,
  onClose,
  showPermissions,
  onChanged,
}: {
  user: string;
  overview: Overview;
  onClose: () => void;
  showPermissions: (name: string) => void;
  onChanged: () => void;
}) {
  const [params, changeScenario] = useState<Filters>({});
  const { value, error, retry } = useData<Diagnosis>('diagnose', {
    user,
    ...params,
  });
  const [change, set] = useState<Change>();
  const [log, history] = useState(false);
  const p = value?.person;
  return (
    <Drawer
      open
      size={740}
      title="个人权限检查"
      onClose={onClose}
      extra={
        <Button icon={<HistoryOutlined />} onClick={() => history(true)}>
          变更记录
        </Button>
      }
    >
      {error ? (
        <Space direction="vertical">
          <Failed error={error} retry={retry} />
          <Button onClick={() => changeScenario({})}>重置检查场景</Button>
        </Space>
      ) : !value || !p ? (
        <Skeleton active />
      ) : (
        <div className={s.stack}>
          <div className={s.box}>
            <div className={s.spread}>
              <h4>
                {p.display_name}　{p.username}
              </h4>
              <span className={s.hint}>{p.user}</span>
            </div>
            <Descriptions
              size="small"
              column={{ xs: 1, sm: 2 }}
              items={[
                {
                  label: '员工',
                  children: p.employee_number || p.employee || '未查到',
                },
                { label: '医务人员', children: p.practitioner || '未查到' },
                { label: '机构', children: p.company || '未查到' },
                { label: '人事部门', children: p.department || '未查到' },
                {
                  label: '医疗科室',
                  children: p.medical_department || '未查到',
                },
              ]}
            />
          </div>
          {value.issues.length > 0 && (
            <Alert
              type="warning"
              showIcon
              title="账号与人员关联待核对"
              description={value.issues.map((x) => <div key={x}>{x}</div>)}
            />
          )}
          <div className={s.hint}>
            按有效角色合并检查基础规则。创建者限制、数据范围、记录状态及临床授权仍在办理时校验。
          </div>
          {!!value.actions?.length && (
            <div className={s.box}>
              <h4>办理条件检查</h4>
              {value.scenario && (
                <Scenario
                  key={JSON.stringify(params)}
                  choices={value.scenario}
                  params={params}
                  apply={changeScenario}
                />
              )}
              {value.actions.some((r) => r.notes.length > 0) && (
                <p className={s.warning}>
                  {value.actions.filter((r) => r.notes.length).length}{' '}
                  项需要核对
                </p>
              )}
              {value.actions.map((r) => (
                <div
                  className={`${s.spread} ${s.checkRow}`}
                  key={r.role + r.title}
                >
                  <div>
                    <b>{r.title}</b>
                    <div className={s.hint}>
                      {label(overview.jobs, r.role)} · {r.doctype}
                    </div>
                  </div>
                  {r.notes.length ? (
                    <div>
                      <div className={s.warning}>{r.notes.join('，')}</div>
                      {overview.can_permissions &&
                        r.notes.some(
                          (n) => n.includes('缺少') && n.includes('权限'),
                        ) && (
                          <Button
                            type="link"
                            size="small"
                            onClick={() => showPermissions(r.role)}
                          >
                            核对岗位权限
                          </Button>
                        )}
                    </div>
                  ) : (
                    <Tag color="success">基础条件通过</Tag>
                  )}
                </div>
              ))}
            </div>
          )}
          {value.checks.map((job) => (
            <div className={s.box} key={job.name}>
              <div className={s.spread}>
                <h4>{job.label}</h4>
                {overview.can_permissions && (
                  <Button type="link" onClick={() => showPermissions(job.name)}>
                    核对业务权限
                  </Button>
                )}
              </div>
              <p className={s.hint}>{job.scope}</p>
              {job.limit && <p>附加数据范围　{job.limit}</p>}
              {job.features.map((f) => (
                <div key={f.doctype} className={`${s.spread} ${s.checkRow}`}>
                  <Tooltip
                    title={
                      f.sources
                        ? Object.entries(f.sources).map(([right, roles]) => (
                            <div key={right}>
                              {permissionLabels[right]}　
                              {roles.join('、') || '无可见岗位来源'}
                            </div>
                          ))
                        : undefined
                    }
                  >
                    <span>{f.feature}</span>
                  </Tooltip>
                  {f.missing == null ? (
                    <Tag>未获检查权限</Tag>
                  ) : f.uncovered?.length ? (
                    <Tag color="warning">
                      缺少
                      {f.uncovered.map((r) => permissionLabels[r]).join('、')}
                    </Tag>
                  ) : f.missing.length ? (
                    <Tag color="blue">由其他角色补足</Tag>
                  ) : f.owner?.length ? (
                    <Tag color="warning">有创建者限制</Tag>
                  ) : (
                    <Tag color="success">基础规则齐全</Tag>
                  )}
                </div>
              ))}
              {job.external && <p className={s.hint}>{job.external}</p>}
            </div>
          ))}
          <div className={s.box}>
            <h4>可见的用户范围限制</h4>
            {value.scopes.length ? (
              value.scopes.map((r) => (
                <p key={r.kind + r.value + r.applies}>
                  {
                    (
                      {
                        Company: '机构',
                        Directory: '部门人员范围',
                        Department: '部门',
                        'Medical Department': '医疗科室',
                      } as Record<string, string>
                    )[r.kind]
                  }
                  　{r.value} · {r.applies || '所有适用单据'}
                </p>
              ))
            ) : (
              <p className={s.hint}>
                没有可显示的机构或科室限制，实际范围仍按授权校验。
              </p>
            )}
          </div>
          <SpecialNotice value={value} />
          {value.special_visibility !== 'unavailable' &&
            !!value.special.length && (
              <div className={s.box}>
                <h4>个人专项授权</h4>
                <p className={s.hint}>
                  只在康复业务入口生效，保留原有机构、岗位和单据限制。按站点日期到期。
                </p>
                {value.special.map((item) => (
                  <div className={s.spread} key={item.key}>
                    <b>{item.label}</b>
                    <span className={s.hint}>
                      {item.expired
                        ? '已过期 · '
                        : item.enabled && !item.active
                          ? '当前未生效 · '
                          : ''}
                      {stateText(item)}
                      {item.expires_soon && (
                        <Tag color="warning">14 天内到期</Tag>
                      )}
                    </span>
                    <Space>
                      {item.can_edit && (
                        <Button
                          type="link"
                          onClick={() =>
                            set({
                              action: 'grant',
                              user,
                              key: item.key,
                              company: item.company,
                              until: item.until,
                            })
                          }
                        >
                          {item.enabled ? '调整期限' : '授权'}
                        </Button>
                      )}
                      {item.can_edit && item.enabled && (
                        <Button
                          type="link"
                          danger
                          onClick={() =>
                            set({ action: 'revoke', user, key: item.key })
                          }
                        >
                          撤销
                        </Button>
                      )}
                    </Space>
                  </div>
                ))}
              </div>
            )}
        </div>
      )}
      {log && (
        <JobHistory
          title="个人"
          user={user}
          overview={overview}
          onChanged={() => {
            retry();
            onChanged();
          }}
          onClose={() => history(false)}
        />
      )}
      {change && (
        <Review
          companies={value?.companies}
          specialLabel={
            value?.special.find((r) => 'key' in change && r.key === change.key)
              ?.label
          }
          jobs={overview.jobs}
          change={change}
          onClose={() => set(undefined)}
          onSaved={() => {
            set(undefined);
            retry();
            onChanged();
          }}
        />
      )}
    </Drawer>
  );
}

export function MemberDrawer({
  overview,
  job,
  onClose,
  showPermissions,
}: {
  overview: Overview;
  job?: Job;
  onClose: () => void;
  showPermissions: (name: string) => void;
}) {
  const [mode, view] = useState(job ? 'members' : 'all');
  const [search, type] = useState('');
  const [keyword, query] = useState('');
  const [current, page] = useState(1);
  const [selected, select] = useState<string[]>([]);
  const [checking, check] = useState<string>();
  const [change, set] = useState<Change>();
  const add = mode === 'candidates';
  const { value, error, retry } = useData<{ data: Person[]; total: number }>(
    'people',
    { mode, role: job?.name || '', current, keyword, page_size: 12 },
  );
  const cols: ProColumns<Person>[] = [
    {
      title: '姓名 / 用户名',
      render: (_, r) => (
        <div>
          <b>{r.display_name}</b>
          <div className={s.hint}>{r.username || r.user}</div>
        </div>
      ),
    },
    {
      title: '工号 / 机构',
      render: (_, r) => (
        <div>
          {r.employee_number || r.employee || '—'}
          <div className={s.hint}>{r.company || '—'}</div>
        </div>
      ),
    },
    {
      title: '科室 / 部门',
      render: (_, r) => (
        <div>
          {r.medical_department || '—'}
          <div className={s.hint}>{r.department || '—'}</div>
        </div>
      ),
    },
    {
      title: '康复岗位',
      render: (_, r) =>
        r.jobs.length
          ? r.jobs.map((k) => (
              <Tag color={job?.name === k ? 'cyan' : 'default'} key={k}>
                {label(overview.jobs, k)}
              </Tag>
            ))
          : '—',
    },
    {
      title: '账号',
      width: 82,
      render: (_, r) =>
        r.user_enabled == null ? (
          '—'
        ) : (
          <Badge
            status={r.user_enabled ? 'success' : 'default'}
            text={r.user_enabled ? '启用' : '停用'}
          />
        ),
    },
    {
      title: '操作',
      width: 84,
      render: (_, r) => (
        <Button type="link" size="small" onClick={() => check(r.user)}>
          检查权限
        </Button>
      ),
    },
  ];
  const reset = () => {
    select([]);
    page(1);
  };
  return (
    <Drawer
      open
      size={1020}
      title={job ? `${job.label} · 管理成员` : '选择要检查的人员'}
      onClose={onClose}
      footer={
        <div className={s.spread}>
          <span>
            {job?.can_assign
              ? `本页已选 ${selected.length} 人`
              : '仅显示授权范围内的人员'}
          </span>
          <div className={s.actions}>
            <Button onClick={onClose}>关闭</Button>
            {job?.can_assign && (
              <Button
                type="primary"
                danger={!add}
                disabled={!selected.length || !value}
                icon={add ? <PlusOutlined /> : <AuditOutlined />}
                onClick={() =>
                  set({
                    action: add ? 'add' : 'remove',
                    users: selected,
                    role: job.name,
                  })
                }
              >
                {add ? '添加到岗位' : '移除岗位'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className={s.stack}>
        {job && (
          <div className={s.box}>
            <h4>{job.description}</h4>
            <p className={s.hint}>{job.scope}</p>
            {!job.can_assign && (
              <span className={s.warning}>
                此岗位为只读，请核对岗位状态和授权管理权限。
              </span>
            )}
          </div>
        )}
        <div className={s.spread}>
          {job?.can_assign ? (
            <Segmented
              value={mode}
              options={[
                { value: 'members', label: '当前成员' },
                { value: 'candidates', label: '添加成员' },
              ]}
              onChange={(v) => {
                view(v);
                reset();
                query('');
                type('');
              }}
            />
          ) : (
            <span className={s.hint}>按账号去重显示</span>
          )}
          <Input.Search
            className={s.search}
            prefix={<SearchOutlined />}
            aria-label="搜索人员"
            placeholder="姓名、用户名、工号或科室"
            maxLength={120}
            value={search}
            onChange={(e) => type(e.target.value)}
            allowClear
            onSearch={(v) => {
              reset();
              query(v.trim());
            }}
          />
        </div>
        {error ? (
          <Failed error={error} retry={retry} />
        ) : (
          <>
            <ProTable<Person>
              size="small"
              rowKey="user"
              cardProps={false}
              search={false}
              toolBarRender={false}
              options={false}
              tableAlertRender={false}
              rowSelection={
                job?.can_assign
                  ? {
                      selectedRowKeys: selected,
                      onChange: (keys) => select(keys.map(String)),
                      getCheckboxProps: (r) => ({
                        disabled: add && r.user_enabled === 0,
                      }),
                    }
                  : undefined
              }
              loading={!value}
              pagination={false}
              scroll={{ x: 810 }}
              columns={cols}
              dataSource={value?.data || []}
              locale={{ emptyText: add ? '暂无可添加的人员' : '暂无匹配人员' }}
            />
            <Pagination
              align="end"
              current={current}
              pageSize={12}
              total={value?.total ?? 0}
              showTotal={(n) => `共 ${n} 人`}
              showSizeChanger={false}
              onChange={(n) => {
                select([]);
                page(n);
              }}
            />
          </>
        )}
      </div>
      {checking && (
        <Check
          user={checking}
          overview={overview}
          onClose={() => check(undefined)}
          showPermissions={showPermissions}
          onChanged={retry}
        />
      )}
      {change && (
        <Review
          change={change}
          jobs={overview.jobs}
          onClose={() => set(undefined)}
          onSaved={() => {
            set(undefined);
            reset();
            view('members');
            type('');
            query('');
            retry();
          }}
        />
      )}
    </Drawer>
  );
}

function Scenario({
  choices,
  params,
  apply,
}: {
  choices: NonNullable<Diagnosis['scenario']>;
  params: Filters;
  apply: (next: Filters) => void;
}) {
  const [draft, set] = useState(params);
  const dirty = JSON.stringify(draft) !== JSON.stringify(params);
  return (
    <div className={s.stack}>
      <div className={s.auditGrid}>
        <Select
          showSearch
          allowClear
          aria-label="场景机构"
          placeholder="选择机构"
          options={choices.companies.map((value) => ({ value, label: value }))}
          value={draft.company || undefined}
          onChange={(company) => set({ ...draft, company: company || '' })}
        />
        <Select
          showSearch
          allowClear
          aria-label="场景医疗科室"
          placeholder="选择医疗科室"
          options={choices.departments.map((value) => ({
            value,
            label: value,
          }))}
          value={draft.department || undefined}
          onChange={(department) =>
            set({ ...draft, department: department || '' })
          }
        />
      </div>
      <div className={s.spread}>
        <Segmented
          value={draft.relation || 'self'}
          options={[
            { value: 'self', label: '本人接诊或任务' },
            { value: 'other', label: '他人接诊或任务' },
          ]}
          onChange={(relation) => set({ ...draft, relation })}
        />
        <Space>
          <Button
            onClick={() => {
              set({});
              apply({});
            }}
          >
            重置
          </Button>
          <Button type="primary" disabled={!dirty} onClick={() => apply(draft)}>
            检查场景
          </Button>
        </Space>
      </div>
      <div className={s.hint}>
        {dirty
          ? '下方仍显示上一次检查结果，请点击检查场景。'
          : '仅核对所选条件，不切换账号，不读取患者记录。未指定的机构和科室不参与检查。'}
      </div>
    </div>
  );
}
