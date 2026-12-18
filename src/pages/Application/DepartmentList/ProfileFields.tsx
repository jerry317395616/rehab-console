import {
  ProCard,
  ProFormCheckbox,
  ProFormDatePicker,
  ProFormDigit,
  ProFormRadio,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, Descriptions, Form, Tag } from 'antd';
import { useEffect, useState } from 'react';
import styles from './DepartmentDirectory.module.css';
import {
  categories,
  clinicalCategories,
  type DirectoryCaps,
  type Impact,
  impactLabels,
  medicalChoices,
  type Profile,
  scopeOptions,
  staffOptions,
} from './directory';
import type { DepartmentNode } from './service';

export function ImpactSummary({ impact }: { impact: Impact }) {
  const items = Object.entries(impact).map(([key, value]) => ({
    key,
    label: impactLabels[key as keyof Impact],
    children:
      value == null
        ? '未授权'
        : typeof value === 'boolean'
          ? value
            ? '已设置'
            : '未设置'
          : value,
  }));
  return (
    <>
      <Descriptions size="small" column={{ xs: 1, sm: 2 }} items={items} />
      <small>
        班次和任务按本机构可见的关联医疗科室统计。共享科室的数据可能涉及多个部门，未获授权的指标不计入。
      </small>
    </>
  );
}
export default function ProfileFields({
  caps,
  creating,
  readOnly,
  profile,
  nodes,
  workload,
}: {
  caps: Partial<DirectoryCaps>;
  creating: boolean;
  readOnly: boolean;
  profile?: Profile;
  nodes: DepartmentNode[];
  workload?: Impact;
}) {
  const form = Form.useFormInstance();
  const company = Form.useWatch('company', form);
  const scope = Form.useWatch(['profile', 'scope'], form);
  const manager = Form.useWatch(['profile', 'manager'], form);
  const medical = Form.useWatch('medical', form);
  const disabled = Form.useWatch('disabled', form);
  const category = Form.useWatch(['profile', 'category'], form);
  const name = Form.useWatch('department_name', form);
  const mode = Form.useWatch('clinical_mode', { form, preserve: true });
  const chooseMode = caps.can_create_medical !== undefined && creating;
  const createNew = chooseMode && mode === 'create';
  const [first, setFirst] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const available: string[] = creating ? medical || [] : profile?.medical || [];
  const canMap = creating && caps.can_map && !!company && !disabled;
  useEffect(() => {
    let active = true;
    setFirst(false);
    setFailed(false);
    if (canMap)
      medicalChoices(company)
        .then((r) => {
          if (active) setFirst(r.first);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    return () => {
      active = false;
    };
  }, [company, canMap, retry]);
  const clinical = clinicalCategories.includes(category);
  const managed = nodes.filter((n) => n.company === company && !n.disabled);
  const fields = [
    { label: '部门编码', children: profile?.code || '创建后自动生成' },
    { label: '部门分类', children: profile?.category || '未分类' },
    { label: '部门简称', children: profile?.short_name || '—' },
    {
      label: '负责人',
      children: !caps.staff
        ? '未授权'
        : profile?.manager_name ||
          (profile?.manager_hidden ? '暂不可见或已离职' : '未设置'),
    },
    { label: '联系电话', children: profile?.phone || '—' },
    { label: '办公地点', children: profile?.office || '—' },
    { label: '成立日期', children: profile?.established || '—' },
    { label: '显示顺序', children: profile?.sort_order ?? 0 },
    {
      label: '默认医疗科室',
      children: caps.can_read_map
        ? profile?.default_medical || '未设置'
        : '未授权',
    },
  ];
  if (caps.can_manage_scope)
    fields.push(
      {
        label: '人员查看范围',
        children:
          profile?.scope === '指定部门'
            ? (profile.managed || []).join('、')
            : profile?.scope || '本部门',
      },
      { label: '内部说明', children: profile?.notes || '—' },
    );
  if (readOnly)
    return (
      <div className={styles.drawerStack}>
        <ProCard variant="outlined" size="small" title="管理资料">
          <Descriptions column={{ xs: 1, sm: 2 }} size="small" items={fields} />
        </ProCard>
        {workload && Object.keys(workload).length > 0 && (
          <ProCard variant="outlined" size="small" title="关联科室工作量">
            <ImpactSummary impact={workload} />
          </ProCard>
        )}
      </div>
    );
  return (
    <div className={styles.drawerStack}>
      <ProCard
        variant="outlined"
        size="small"
        title="管理资料"
        extra={<Tag>{profile?.code || '自动编码'}</Tag>}
      >
        <div className={styles.editorFields}>
          <ProFormText
            name={['profile', 'short_name']}
            label="部门简称"
            fieldProps={{ maxLength: 40 }}
            placeholder="便于查找和识别"
          />
          <ProFormSelect
            name={['profile', 'category']}
            label="部门分类"
            options={categories.map((value) => ({ value, label: value }))}
          />
          {caps.staff && caps.can_manage_scope && (
            <ProFormSelect
              key={company || 'none'}
              name={['profile', 'manager']}
              label="部门负责人"
              disabled={!company}
              placeholder={
                profile?.manager_hidden
                  ? '原负责人不可见，选择后替换'
                  : '搜索本机构在职员工'
              }
              showSearch
              params={{ company }}
              debounceTime={280}
              fieldProps={{ filterOption: false }}
              request={async ({ keyWords }) => {
                const rows = company
                  ? await staffOptions(company, keyWords)
                  : [];
                if (
                  profile?.manager &&
                  !keyWords &&
                  !rows.some((r) => r.value === profile.manager)
                )
                  rows.unshift({
                    label: profile.manager_name || profile.manager,
                    value: profile.manager,
                    department: '',
                    modified: '',
                  });
                return rows;
              }}
            />
          )}
          <ProFormText
            name={['profile', 'phone']}
            label="联系电话"
            fieldProps={{ maxLength: 40 }}
          />
          <ProFormText
            name={['profile', 'office']}
            label="办公地点"
            fieldProps={{ maxLength: 140 }}
          />
          <ProFormDatePicker
            name={['profile', 'established']}
            label="成立日期"
          />
          <ProFormDigit
            name={['profile', 'sort_order']}
            label="显示顺序"
            min={0}
            max={99999}
            fieldProps={{ precision: 0 }}
            placeholder="数值越小越靠前"
          />
          {caps.can_manage_scope && (
            <div className={styles.wide}>
              <ProFormTextArea
                name={['profile', 'notes']}
                label="内部说明"
                fieldProps={{ rows: 2, maxLength: 500, showCount: true }}
              />
            </div>
          )}
        </div>
      </ProCard>
      {caps.can_manage_scope && caps.staff && manager && (
        <ProCard size="small" variant="outlined" title="负责人可查看的人员">
          <ProFormSelect
            name={['profile', 'scope']}
            label="组织范围"
            placeholder="本部门"
            allowClear={false}
            options={scopeOptions.map((value) => ({ value, label: value }))}
          />
          {scope === '指定部门' && (
            <ProFormSelect
              name={['profile', 'managed']}
              label="指定部门"
              mode="multiple"
              rules={[{ required: true, message: '请选择范围' }]}
              options={managed.map((n) => ({
                label: n.department_name || n.name,
                value: n.name,
              }))}
            />
          )}
          <Alert
            showIcon
            type="info"
            title="仅限制拥有负责人岗位和人员目录权限的账号在此处可查看的人员。不会授予岗位、诊疗或财务权限。"
          />
        </ProCard>
      )}
      {caps.can_read_map && (!creating || canMap) && (
        <ProCard
          size="small"
          variant="outlined"
          title={creating ? '医疗业务' : '医疗科室关联'}
        >
          {canMap && chooseMode && (
            <ProFormRadio.Group
              name="clinical_mode"
              label="开展医疗业务"
              initialValue="off"
              options={[
                { value: 'off', label: '暂不开通' },
                ...(caps.can_create_medical
                  ? [{ value: 'create', label: '新建同名医疗科室' }]
                  : []),
                { value: 'existing', label: '关联已有科室' },
              ]}
            />
          )}
          {canMap && createNew && (
            <Alert
              showIcon
              type="info"
              title={`将同步创建「${name?.trim() || '与部门同名'}」并设为默认医疗科室`}
              description="已有同名医疗科室时，请改选「关联已有科室」。系统不会自动合并同名档案。"
            />
          )}
          {canMap && (!chooseMode || mode === 'existing') && (
            <ProFormSelect
              name="medical"
              mode="multiple"
              label="同时关联科室"
              rules={
                chooseMode
                  ? [{ required: true, message: '请选择已有医疗科室' }]
                  : undefined
              }
              placeholder={
                chooseMode ? '输入科室名称，可多选' : '可多选，也可稍后维护'
              }
              showSearch
              params={{ company, retry }}
              fieldProps={{ filterOption: false, maxCount: 50 }}
              request={async ({ keyWords }) =>
                (await medicalChoices(company, keyWords)).options
              }
            />
          )}
          {failed && (
            <Alert
              type="warning"
              title="科室信息读取失败"
              action={
                <button type="button" onClick={() => setRetry((r) => r + 1)}>
                  重试
                </button>
              }
            />
          )}
          {available.length > 0 &&
            caps.can_default &&
            (!chooseMode || mode === 'existing') && (
              <ProFormSelect
                name={['profile', 'default_medical']}
                label="默认医疗科室"
                options={available.map((value) => ({ value, label: value }))}
                extra="新增医务人员时优先带出，允许改选。"
              />
            )}
          {clinical && !available.length && !createNew && (
            <Alert
              showIcon
              type="warning"
              title="尚未关联医疗科室，人员登记时无法按部门推荐科室。"
            />
          )}
          {!creating && (
            <small>需新增或停用关联时，请在「关联医疗科室」页签办理。</small>
          )}
          {canMap && first && (available.length > 0 || createNew) && (
            <>
              <Alert
                showIcon
                type="warning"
                title="这是该机构的首批关联"
                description="生效后，本机构的排班、治疗组及开单等业务只可选择启用的关联科室。停用最后一条关联也不会恢复全部科室。"
              />
              <ProFormCheckbox
                name="first_confirmed"
                rules={[
                  {
                    validator: (_, v) =>
                      v
                        ? Promise.resolve()
                        : Promise.reject(new Error('请确认关联影响')),
                  },
                ]}
              >
                已核对本机构的科室可选范围
              </ProFormCheckbox>
            </>
          )}
        </ProCard>
      )}
    </div>
  );
}
