import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Input,
  Modal,
  Pagination,
  Radio,
  Select,
  Skeleton,
  Space,
  Tag,
} from 'antd';
import { useState } from 'react';
import {
  type PermissionPreview,
  permissionDelta,
} from '../RolePermissions/service';
import s from './Jobs.module.css';
import type { Limit } from './workspace';
import { call, issue, type Job, useData } from './workspace';

type DataScope = {
  version: string;
  summary: string;
  rule: Limit;
  companies: string[];
  departments: string[];
  can_edit: boolean;
  modes: string[];
};
type Configuration = {
  role: string;
  event: '岗位模板' | '数据权限';
  version: string;
  restore?: string;
  rule?: Limit;
};
type Preview = {
  token: string;
  before?: Limit;
  after?: Limit;
  configured?: number;
  count?: number;
  visible_users: number;
  visible_profiles: number;
  restricted: boolean;
};
export const scopeText = (v: Limit) =>
  v.restricted
    ? '原范围含不可见或已停用科室'
    : [v.mode, v.company, ...v.departments].filter(Boolean).join(' · ');
const choices = (values: string[]) =>
  values.map((value) => ({ label: value, value }));
const explanations: Record<string, string> = {
  沿用原授权: '使用现有业务、机构及个人授权，不附加范围限制。',
  仅本人:
    '按接诊医师、医嘱责任人、任务分配人或相关记录责任人匹配。没有业务责任字段时按创建者匹配。',
  本部门: '本人有效医疗科室，以及本人在职部门已启用的医疗科室映射。',
  本部门及下级:
    '包含当前医疗科室和本机构内本部门及下级部门的有效医疗科室映射。',
  指定部门:
    '仅限选定机构及指定医疗科室，在其他机构不生效且不能查看对应业务记录。',
  本机构: '仅限本人在职员工或在用医务人员档案对应的唯一机构。',
};

export function Confirm({
  data,
  title,
  close,
  saved,
}: {
  data: Configuration;
  title: string;
  close: () => void;
  saved: () => void;
}) {
  const [reason, setReason] = useState('');
  const [preview, set] = useState<Preview>();
  const [error, fail] = useState('');
  const [busy, working] = useState(false);
  const { message } = App.useApp();
  async function submit() {
    if (busy) return;
    working(true);
    fail('');
    const payload = { ...data, reason: reason.trim() };
    try {
      if (!preview) set(await call<Preview>('policy.preview', payload, true));
      else {
        await call('policy.save', { ...payload, token: preview.token }, true);
        void message.success(
          data.rule ? '数据范围已更新' : '已保存新的模板版本',
        );
        saved();
      }
    } catch (e) {
      fail(issue(e));
      set(undefined);
    } finally {
      working(false);
    }
  }
  return (
    <Modal
      title={title}
      open
      width={580}
      mask={{ closable: false }}
      closable={!busy}
      keyboard={!busy}
      confirmLoading={busy}
      okText={preview ? '确认保存' : '预览影响'}
      okButtonProps={{ disabled: !reason.trim() }}
      onOk={submit}
      cancelButtonProps={{ disabled: busy }}
      onCancel={close}
    >
      <div className={s.stack}>
        {error && <Alert title={error} type="error" showIcon />}
        {preview ? (
          <>
            <Alert
              title={
                preview.before && preview.after
                  ? `${scopeText(preview.before)} → ${scopeText(preview.after)}`
                  : '保存当前可管理的康复和医疗管理权限'
              }
              showIcon
              type={data.rule ? 'warning' : 'info'}
              description={
                data.rule
                  ? `高风险变更，可能扩大或缩小成员可见范围。可见成员 ${preview.visible_users} 人，角色配置 ${preview.visible_profiles} 个。${preview.restricted ? '另有不可见的关联，请核对影响。' : ''}`
                  : `共 ${preview.count} 个业务对象，已配置 ${preview.configured} 个。保存模板不会修改现有授权。`
              }
            />
            <div>依据　{reason}</div>
            <Button onClick={() => set(undefined)} disabled={busy}>
              返回修改
            </Button>
          </>
        ) : (
          <Input
            maxLength={300}
            showCount
            aria-label="变更依据"
            placeholder={
              data.rule
                ? '填写范围变更的原因或审批依据'
                : '版本说明，例如 2026 年科室岗位调整'
            }
            value={reason}
            disabled={busy}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
      </div>
    </Modal>
  );
}

export function ScopeEditor({
  job,
  close,
  updated,
}: {
  job: Job;
  close: () => void;
  updated: () => void;
}) {
  const { value, error, retry } = useData<DataScope>('policy.scope', {
    role: job.name,
  });
  const [edit, set] = useState<Limit>();
  const [confirm, ask] = useState(false);
  const rule = edit || value?.rule;
  const invalid =
    rule?.mode === '指定部门' && (!rule.company || !rule.departments.length);
  return (
    <Drawer
      open
      size={680}
      title={`${job.label} · 数据权限`}
      onClose={close}
      footer={
        <div className={s.actions}>
          <Button onClick={close}>关闭</Button>
          <Button
            disabled={!value?.can_edit || !edit || invalid}
            type="primary"
            onClick={() => ask(true)}
          >
            核对变更
          </Button>
        </div>
      }
    >
      {error ? (
        <Alert
          showIcon
          type="error"
          title={error}
          action={<Button onClick={retry}>重试</Button>}
        />
      ) : !value || !rule ? (
        <Skeleton active />
      ) : (
        <div className={s.stack}>
          <div className={s.box}>
            <h4>当前范围　{scopeText(value.rule)}</h4>
            <p className={s.hint}>{value.summary}</p>
          </div>
          <Alert
            showIcon
            type="info"
            title="只在原有授权范围内生效"
            description="兼任岗位取各项限制的交集。康复入口按就诊或任务核对患者档案和病历，按治疗来源核对收费与收款。排班、分派、评估和执行同步受限。仅本人或科室范围无法导出整院数据。"
          />
          {!value.can_edit && (
            <Alert
              type="warning"
              showIcon
              title="当前范围只读，请由有权管理该岗位的其他管理员配置。"
            />
          )}
          <Radio.Group
            value={rule.mode}
            disabled={!value.can_edit}
            onChange={(e) =>
              set({ mode: e.target.value, departments: [], company: '' })
            }
          >
            <div className={s.stack}>
              {value.modes.map((v) => (
                <Radio value={v} key={v}>
                  <b>{v}</b>
                  <div className={s.hint}>{explanations[v]}</div>
                </Radio>
              ))}
            </div>
          </Radio.Group>
          {rule.mode === '指定部门' && !rule.restricted && (
            <>
              <Select
                disabled={!value.can_edit}
                showSearch
                value={rule.company || undefined}
                aria-label="指定机构"
                placeholder="选择所属机构"
                options={choices(value.companies)}
                onChange={(company) =>
                  set({ ...rule, company, departments: [] })
                }
              />
              <Select
                mode="multiple"
                aria-label="指定医疗科室"
                placeholder="选择医疗科室"
                disabled={!value.can_edit || !rule.company}
                value={rule.departments}
                options={choices(value.departments)}
                onChange={(departments) => set({ ...rule, departments })}
              />
            </>
          )}
          <div className={s.warning}>
            启用附加范围后，人员档案无法确定唯一机构或没有匹配科室时，相关记录将不可见。
          </div>
          {confirm && (
            <Confirm
              title={`${job.label} · ${scopeText(rule)}`}
              data={{
                event: '数据权限',
                version: value.version,
                role: job.name,
                rule,
              }}
              close={() => ask(false)}
              saved={updated}
            />
          )}
        </div>
      )}
    </Drawer>
  );
}

type VersionList = {
  data: { name: string; reason: string; creation: string; owner: string }[];
  builtin: string;
  version: string;
  can_edit: boolean;
  more: boolean;
};
type Diff = PermissionPreview['changes'][number] & {
  label: string;
  editable: boolean;
};
export function Templates({
  role,
  title,
  close,
  stage,
}: {
  role: string;
  title: string;
  close: () => void;
  stage?: (changes: Diff[]) => void;
}) {
  const [current, page] = useState(1);
  const [version, select] = useState('');
  const [confirm, save] = useState(false);
  const [selection, choose] = useState<string[]>([]);
  const [pageNo, setPage] = useState(1);
  const [kind, filter] = useState('全部差异');
  const list = useData<VersionList>('policy.versions', { role, current });
  const compare = useData<{ changes: Diff[]; partial: boolean }>(
    'policy.compare',
    { role, version },
  );
  const data = compare.value?.changes || [];
  const rows = data.filter(
    (r) =>
      kind === '全部差异' ||
      permissionDelta(r.before, r.after).some((line) =>
        line.includes(kind === '存在额外授权' ? '授予' : '撤销'),
      ),
  );
  const switchTo = (v: string) => {
    select(v);
    choose([]);
    setPage(1);
    filter('全部差异');
  };
  const available = rows.filter((r) => r.editable).map((r) => r.doctype);
  const error = list.error || compare.error;
  return (
    <Drawer
      open
      title={`${title} · 权限模板`}
      size={900}
      onClose={close}
      footer={
        <div className={s.spread}>
          <span>已选 {selection.length} 项</span>
          <div className={s.actions}>
            <Button onClick={close}>关闭</Button>
            <Button
              type="primary"
              disabled={
                !stage || !selection.length || selection.length > 100 || !!error
              }
              onClick={() =>
                stage?.(data.filter((d) => selection.includes(d.doctype)))
              }
            >
              按所选模板加入待保存
            </Button>
          </div>
        </div>
      }
    >
      <div className={s.stack}>
        <div className={s.spread}>
          <b>选择对比版本</b>
          {list.value?.can_edit && (
            <Button onClick={() => save(true)}>保存当前权限为新版本</Button>
          )}
        </div>
        <Select
          aria-label="模板版本"
          value={version}
          onChange={switchTo}
          options={[
            { label: `标准模板 · ${list.value?.builtin || ''}`, value: '' },
            ...(list.value?.data.map((v) => ({
              label: `${v.creation.slice(0, 16)} · ${v.reason} · ${v.owner}`,
              value: v.name,
            })) || []),
          ]}
        />
        {list.value && (list.value.more || current > 1) && (
          <div className={s.actions}>
            <Button
              disabled={current === 1}
              onClick={() => {
                switchTo('');
                page(current - 1);
              }}
            >
              较新版本
            </Button>
            <Button
              disabled={!list.value.more}
              onClick={() => {
                switchTo('');
                page(current + 1);
              }}
            >
              较早版本
            </Button>
          </div>
        )}
        <Alert
          title="下方列出当前权限相对所选模板的差异"
          showIcon
          type="warning"
          description="标准模板取自应用默认规则及岗位业务依赖。额外授权可能来自医院的独立配置，恢复会覆盖所选对象的当前规则，包括字段级别和仅创建者限制。只选需要恢复的项目，再核对并保存。"
        />
        {error ? (
          <Alert
            type="error"
            title={error}
            action={
              <Button
                onClick={() => {
                  list.retry();
                  compare.retry();
                }}
              >
                重试
              </Button>
            }
          />
        ) : !compare.value ? (
          <Skeleton active />
        ) : (
          <>
            {compare.value.partial && (
              <div className={s.warning}>
                部分历史业务对象不在可见范围，已排除。
              </div>
            )}
            <div className={s.spread}>
              <Radio.Group
                size="small"
                value={kind}
                onChange={(e) => {
                  filter(e.target.value);
                  setPage(1);
                  choose([]);
                }}
                optionType="button"
                options={['全部差异', '缺少授权', '存在额外授权']}
              />
              <span>共 {rows.length} 项差异</span>
            </div>
            {!!stage && available.length > 0 && available.length <= 100 && (
              <Checkbox
                checked={selection.length === available.length}
                onChange={(e) => choose(e.target.checked ? available : [])}
              >
                选择当前筛选下可编辑的全部对象
              </Checkbox>
            )}
            {!rows.length && <Empty description="可见范围内没有匹配的差异" />}
            {rows.slice((pageNo - 1) * 10, pageNo * 10).map((r) => (
              <div key={r.doctype} className={s.box}>
                <Checkbox
                  checked={selection.includes(r.doctype)}
                  disabled={!stage || !r.editable}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...selection, r.doctype]
                        : selection.filter((k) => k !== r.doctype),
                    )
                  }
                >
                  <b>{r.label}</b>　{r.doctype}
                </Checkbox>
                {permissionDelta(r.before, r.after).map((line) => (
                  <p key={line} className={s.hint}>
                    {line.replaceAll('授予', '多出').replaceAll('撤销', '缺少')}
                  </p>
                ))}
              </div>
            ))}
            <Pagination
              current={pageNo}
              total={rows.length}
              pageSize={10}
              hideOnSinglePage
              showSizeChanger={false}
              onChange={setPage}
            />
            {selection.length > 100 && (
              <span className={s.warning}>每次最多处理 100 项。</span>
            )}
          </>
        )}
        {confirm && list.value && (
          <Confirm
            title="保存岗位权限模板"
            data={{ role, event: '岗位模板', version: list.value.version }}
            close={() => save(false)}
            saved={() => {
              save(false);
              page(1);
              switchTo('');
              list.retry();
              compare.retry();
            }}
          />
        )}
      </div>
    </Drawer>
  );
}

type Grant = {
  account: string;
  full_name?: string;
  label: string;
  grant_company?: string;
  function_key: string;
  state: string;
  until: string;
};
export function Grants({ inspect }: { inspect: (user: string) => void }) {
  const [keyword, search] = useState('');
  const [current, page] = useState(1);
  const [state, filter] = useState('all');
  const { value, error, retry } = useData<{
    data: Grant[];
    soon: number;
    total: number;
  }>('specials', { keyword, current, state });
  return (
    <ProCard variant="outlined" className={s.stack}>
      <div className={s.spread}>
        <Space wrap>
          <Input.Search
            placeholder="人员、账号或专项功能"
            maxLength={120}
            allowClear
            onSearch={(v) => {
              search(v.trim());
              page(1);
            }}
          />
          <Select
            aria-label="授权状态"
            value={state}
            options={[
              '全部状态',
              '有效',
              '14 天内到期',
              '已过期',
              '已撤销',
            ].map((label, i) => ({
              label,
              value: ['all', 'active', 'soon', 'expired', 'off'][i],
            }))}
            onChange={(v) => {
              filter(v);
              page(1);
            }}
          />
        </Space>
        <Tag color={value?.soon ? 'warning' : 'default'}>
          14 天内到期　{value?.soon ?? '—'}
        </Tag>
      </div>
      {error ? (
        <Alert
          title={error}
          type="error"
          action={<Button onClick={retry}>重试</Button>}
        />
      ) : (
        <ProTable<Grant>
          cardProps={false}
          rowKey={(r) => r.account + r.function_key}
          loading={!value}
          search={false}
          options={false}
          toolBarRender={false}
          dataSource={value?.data || []}
          pagination={{
            current,
            total: value?.total,
            pageSize: 20,
            onChange: page,
            showSizeChanger: false,
          }}
          scroll={{ x: 720 }}
          columns={[
            {
              title: '人员 / 账号',
              render: (_, r) => (
                <div>
                  {r.full_name}
                  <div className={s.hint}>{r.account}</div>
                </div>
              ),
            },
            { title: '专项授权', dataIndex: 'label' },
            {
              title: '机构',
              render: (_, r) => r.grant_company || '原业务范围',
            },
            { title: '截止日期', render: (_, r) => r.until || '长期' },
            {
              title: '期限状态',
              render: (_, r) => (
                <Tag
                  color={
                    r.state === 'soon'
                      ? 'warning'
                      : r.state === 'active'
                        ? 'success'
                        : 'default'
                  }
                >
                  {
                    (
                      {
                        active: '有效',
                        soon: '即将到期',
                        off: '已撤销',
                        expired: '已过期',
                      } as Record<string, string>
                    )[r.state]
                  }
                </Tag>
              ),
            },
            {
              title: '操作',
              render: (_, r) => (
                <Button type="link" onClick={() => inspect(r.account)}>
                  核对与维护
                </Button>
              ),
            },
          ]}
        />
      )}
    </ProCard>
  );
}
