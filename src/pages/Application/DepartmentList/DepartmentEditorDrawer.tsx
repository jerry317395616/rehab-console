import { ApartmentOutlined } from '@ant-design/icons';
import {
  DrawerForm,
  ProCard,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProTable,
} from '@ant-design/pro-components';
import { Alert, App, Button, Descriptions, Form, Grid, Tabs } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import { creationError } from '../UserList/creationErrors';
import DepartmentCreateFields from './DepartmentCreateFields';
import createStyles from './DepartmentCreateForm.module.css';
import styles from './DepartmentDirectory.module.css';
import DepartmentPeople from './DepartmentPeople';
import {
  type Change,
  changes,
  clinicalCategories,
  type DirectoryCaps,
  type Extension,
  type Profile,
} from './directory';
import MedicalMappings from './MedicalMappings';
import ProfileFields, { ImpactSummary } from './ProfileFields';
import {
  createDepartment,
  type DepartmentContext,
  type DepartmentField,
  type DepartmentNode,
  type DepartmentOptions,
  type DepartmentValues,
  departmentValues,
  getDepartment,
  getDepartmentOptions,
  previewDepartment,
  saveDepartment,
  searchDepartmentCompanies,
  searchDepartmentParents,
} from './service';

export type DepartmentEditor =
  | { kind: 'create'; company?: string; parent?: string }
  | { kind: 'view' | 'edit'; department: string; tab?: string };
export default function DepartmentEditorDrawer({
  editor,
  unified,
  nodes = [],
  caps,
  onSelect,
  onClose,
  onSaved,
}: {
  editor?: DepartmentEditor;
  unified?: boolean;
  nodes?: DepartmentNode[];
  caps?: DirectoryCaps;
  onSelect?: (editor: DepartmentEditor) => void;
  onClose: () => void;
  onSaved: (created?: string) => void;
}) {
  const [form] = Form.useForm<
    DepartmentValues &
      Extension & { clinical_mode?: 'off' | 'create' | 'existing' }
  >();
  const company = Form.useWatch('company', form);
  const parent = Form.useWatch('parent_department', form);
  const { message, modal } = App.useApp();
  const screens = Grid.useBreakpoint();
  const [options, setOptions] = useState<DepartmentOptions>();
  const [context, setContext] = useState<DepartmentContext>();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('basic');
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const working = useRef(false);
  const dirty = useRef(false);
  useEffect(() => {
    let active = true;
    setOptions(undefined);
    setContext(undefined);
    setError(undefined);
    setLoading(Boolean(editor));
    dirty.current = false;
    setTab(
      editor && editor.kind !== 'create' ? editor.tab || 'basic' : 'basic',
    );
    form.resetFields();
    if (!editor) return;
    const task =
      editor.kind === 'create'
        ? getDepartmentOptions().then((value) => {
            if (!active) return;
            setOptions(value);
            form.setFieldsValue({
              company: editor.company,
              parent_department: editor.parent,
              is_group: 0,
              disabled: 0,
            });
          })
        : getDepartment(editor.department).then((value) => {
            if (!active) return;
            setContext(value);
            form.setFieldsValue({
              ...value.department,
              profile: value.profile,
              is_group: Boolean(value.department.is_group),
              disabled: Boolean(value.department.disabled),
            });
          });
    task
      .catch((reason) => {
        if (active)
          setError(creationError(reason, '无法读取部门资料，请重试。').message);
        if (statusOf(reason) === 401)
          window.dispatchEvent(new Event('rehab:session-expired'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [editor, attempt, form]);
  const creating = editor?.kind === 'create';
  const canCreate = Boolean(
    options?.can_create &&
      options.create_fields.includes('department_name') &&
      options.create_fields.includes('company'),
  );
  const canSave = Boolean(
    creating ? canCreate : editor?.kind === 'edit' && context?.can_edit,
  );
  const fields = creating
    ? options?.create_fields || []
    : context?.write_fields || [];
  const visible = new Set<DepartmentField>([
    ...(options?.create_fields || []),
    ...(context?.read_fields || []),
  ]);
  const allowed = (field: DepartmentField) => canSave && fields.includes(field);
  function close() {
    if (working.current) return;
    if (canSave && dirty.current)
      modal.confirm({
        title: '放弃尚未保存的部门资料？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: onClose,
      });
    else onClose();
  }
  const placementFields = (
    <>
      {visible.has('company') && (
        <ProFormSelect
          name="company"
          label="所属机构"
          disabled={!creating || !allowed('company')}
          rules={[{ required: true, message: '请选择机构' }]}
          showSearch
          debounceTime={300}
          request={async ({ keyWords }) =>
            searchDepartmentCompanies(
              keyWords || (!creating && form.getFieldValue('company')) || '',
            )
          }
          fieldProps={{
            virtual: creating ? false : undefined,
            filterOption: false,
            allowClear: false,
            'aria-label': '所属机构',
          }}
          placeholder="搜索并选择机构"
          extra="创建后无法更改所属机构。"
        />
      )}
      {visible.has('parent_department') && (
        <ProFormSelect
          key={creating ? company || 'no-company' : 'edit-parent'}
          name="parent_department"
          label="上级部门"
          disabled={!allowed('parent_department') || !company}
          params={{ company }}
          showSearch
          debounceTime={300}
          request={async ({ keyWords }) =>
            company
              ? searchDepartmentParents(
                  company,
                  keyWords || '',
                  editor && editor.kind !== 'create'
                    ? editor.department
                    : undefined,
                )
              : []
          }
          fieldProps={{
            virtual: creating ? false : undefined,
            filterOption: false,
            allowClear: true,
            'aria-label': '上级部门',
          }}
          placeholder={company ? '选择上级部门（可选）' : '请先选择所属机构'}
          extra={
            creating
              ? '留空时挂在公共根节点下。'
              : '仅可选择同机构启用的分组部门；留空放在公共根节点下。'
          }
        />
      )}
    </>
  );
  return (
    <DrawerForm<DepartmentValues & Extension>
      name="department-editor"
      title={
        creating ? (
          <span className={createStyles.drawerTitle}>
            <span className={createStyles.drawerIcon} aria-hidden="true">
              <ApartmentOutlined />
            </span>
            {unified
              ? parent
                ? '新增下级科室'
                : '新增科室'
              : parent && visible.has('parent_department')
                ? '新增下级部门'
                : '新增部门'}
          </span>
        ) : editor?.kind === 'edit' ? (
          unified ? (
            '编辑科室'
          ) : (
            '编辑部门'
          )
        ) : unified ? (
          '科室详情'
        ) : (
          '部门详情'
        )
      }
      open={Boolean(editor)}
      onFinishFailed={({ errorFields }) => {
        const name = errorFields[0]?.name;
        if (!name) return;
        setTab('basic');
        requestAnimationFrame(() =>
          form.scrollToField(name, { block: 'center', focus: true }),
        );
      }}
      form={form}
      width={
        creating
          ? 'min(var(--department-drawer-width, 660px), 100vw)'
          : 'min(850px,100vw)'
      }
      disabled={saving}
      scrollToFirstError={{ block: 'center', focus: true }}
      loading={loading}
      onValuesChange={(changed) => {
        dirty.current = true;
        setError(undefined);
        if (creating && Object.hasOwn(changed, 'company')) {
          form.setFieldValue('parent_department', undefined);
          form.setFieldValue(['profile', 'manager'], undefined);
          form.setFieldValue(['profile', 'managed'], []);
          form.setFieldValue('medical', []);
        }
        if (changed.profile && Object.hasOwn(changed.profile, 'manager')) {
          form.setFieldValue(['profile', 'scope'], '本部门');
          form.setFieldValue(['profile', 'managed'], []);
        }
        const categoryChange =
          creating &&
          caps?.can_map &&
          caps.can_create_medical !== undefined &&
          changed.profile &&
          Object.hasOwn(changed.profile, 'category');
        if (categoryChange) {
          form.setFieldValue(
            'clinical_mode',
            clinicalCategories.includes(changed.profile.category)
              ? caps?.can_create_medical
                ? 'create'
                : 'existing'
              : 'off',
          );
        }
        if (
          creating &&
          (changed.disabled ||
            Object.hasOwn(changed, 'company') ||
            categoryChange ||
            changed.clinical_mode)
        ) {
          form.setFieldValue('medical', []);
          form.setFieldValue(['profile', 'default_medical'], undefined);
          form.setFieldValue('first_confirmed', false);
        }
        if (changed.medical) {
          form.setFieldValue('first_confirmed', false);
          if (
            !changed.medical.includes(
              form.getFieldValue(['profile', 'default_medical']),
            )
          )
            form.setFieldValue(
              ['profile', 'default_medical'],
              changed.medical.length === 1 ? changed.medical[0] : undefined,
            );
        }
      }}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      drawerProps={{
        destroyOnHidden: true,
        rootClassName: creating ? createStyles.createDrawer : styles.editor,
        styles: creating
          ? {
              body: {
                background: 'var(--ant-color-bg-layout, #f5f7f7)',
                padding: screens.sm ? 20 : 12,
              },
            }
          : undefined,
        closable: !saving,
        keyboard: !saving,
        mask: { closable: !saving },
      }}
      submitter={
        canSave && tab === 'basic'
          ? {
              searchConfig: {
                submitText: creating
                  ? unified
                    ? '创建科室'
                    : '创建部门'
                  : '保存',
                resetText: '取消',
              },
              render: (_, buttons) => [
                <Button key="cancel" disabled={saving} onClick={close}>
                  取消
                </Button>,
                buttons[1],
              ],
            }
          : { render: () => <Button onClick={close}>关闭</Button> }
      }
      onFinish={async (values) => {
        if (!editor || !canSave || tab !== 'basic' || working.current)
          return false;
        working.current = true;
        setSaving(true);
        setError(undefined);
        let newName: string | undefined;
        try {
          const data = departmentValues(
            editor.kind === 'create'
              ? { parent_department: null, ...values }
              : values,
            fields,
          );
          const profile: Profile = {};
          const inputs = values.profile || {};
          for (const key of [
            'short_name',
            'category',
            'phone',
            'office',
            'notes',
            'manager',
            'default_medical',
            'established',
            'sort_order',
            'scope',
            'managed',
          ] as const) {
            if (!Object.hasOwn(inputs, key)) continue;
            const v = inputs[key];
            if (creating && (v == null || v === '')) continue;
            if (
              !creating &&
              JSON.stringify(context?.profile?.[key] ?? '') ===
                JSON.stringify(v ?? '')
            )
              continue;
            Object.assign(profile, {
              [key]: v ?? (key === 'managed' ? [] : ''),
            });
          }
          if (profile.scope === '指定部门') profile.managed = inputs.managed;
          if (profile.managed && !profile.scope) profile.scope = inputs.scope;
          if (editor.kind === 'create') {
            const mode = values.disabled
              ? 'off'
              : form.getFieldValue('clinical_mode');
            const newMedical = mode === 'create';
            const medical =
              mode === 'off' || newMedical ? undefined : values.medical;
            if (!medical?.length || !caps?.can_default)
              delete profile.default_medical;
            if (mode === 'existing' && !medical?.length) {
              setError('请选择至少一个已有医疗科室。');
              return false;
            }
            const created =
              Object.keys(profile).length || medical?.length || newMedical
                ? await createDepartment(data, {
                    profile,
                    medical,
                    ...(newMedical ? { new_medical: true } : {}),
                    first_confirmed: values.first_confirmed,
                  })
                : await createDepartment(data);
            newName = created.name;
            void message.success(
              newMedical
                ? '组织部门与医疗科室已创建并关联。'
                : `部门“${created.name}”已创建。`,
            );
          } else if (context) {
            const preview = await previewDepartment(
              editor.department,
              context.department.modified,
              data,
              profile,
            );
            if (preview.blocked?.length) {
              modal.warning({
                title: '该部门暂时不能停用',
                content: (
                  <>
                    <p>请先处理{preview.blocked.join('、')}。</p>
                    {preview.impact && (
                      <ImpactSummary impact={preview.impact} />
                    )}
                  </>
                ),
                okText: '返回修改',
              });
              return false;
            }
            if (preview.reasons.length) {
              const confirmed = await new Promise<boolean>((resolve) => {
                modal.confirm({
                  title: '确认部门变更',
                  content: (
                    <div>
                      {preview.impact && (
                        <ImpactSummary impact={preview.impact} />
                      )}
                      {preview.reasons.map((reason) => (
                        <p key={reason}>{reason}</p>
                      ))}
                    </div>
                  ),
                  okText: '确认保存',
                  cancelText: '继续编辑',
                  onOk: () => {
                    resolve(true);
                  },
                  onCancel: () => {
                    resolve(false);
                  },
                });
              });
              if (!confirmed) return false;
            }
            await saveDepartment(
              editor.department,
              context.department.modified,
              data,
              preview.token,
              profile,
            );
          } else return false;
          if (!creating) void message.success('部门资料已保存。');
          dirty.current = false;
          onSaved(newName);
          onClose();
          return true;
        } catch (reason) {
          setError(
            creationError(reason, '保存失败，请检查资料后重试。').message,
          );
          if (statusOf(reason) === 401)
            window.dispatchEvent(new Event('rehab:session-expired'));
          return false;
        } finally {
          working.current = false;
          setSaving(false);
        }
      }}
    >
      <Form.Item key="feedback" hidden={!error}>
        {error && (
          <Alert
            showIcon
            type="error"
            title={error}
            action={
              <Button
                size="small"
                disabled={saving}
                onClick={() => {
                  if (canSave && dirty.current)
                    modal.confirm({
                      title: '重新加载会丢弃当前编辑，是否继续？',
                      okText: '重新加载',
                      cancelText: '继续编辑',
                      onOk: () => setAttempt((value) => value + 1),
                    });
                  else setAttempt((value) => value + 1);
                }}
              >
                重新加载
              </Button>
            }
          />
        )}
      </Form.Item>
      {creating &&
        options &&
        (canCreate ? (
          <div className={styles.drawerStack}>
            <DepartmentCreateFields fields={options.create_fields}>
              {placementFields}
            </DepartmentCreateFields>
            {caps && canCreate && (
              <ProfileFields
                creating
                readOnly={false}
                nodes={nodes}
                caps={caps}
              />
            )}
          </div>
        ) : (
          <Alert
            type="warning"
            showIcon
            title="当前账号无法创建部门"
            description={
              options.can_create
                ? '请核对部门名称和所属机构的创建权限。'
                : '请核对部门的新增权限。'
            }
          />
        ))}
      {!creating && context && (
        <>
          <div className={styles.summary}>
            <strong>
              {context.department.department_name || context.department.name}
            </strong>
            <small>
              {[
                context.profile?.code,
                context.department.company,
                context.profile?.category,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
            {context.can_edit && !canSave && (
              <Button
                size="small"
                style={{ marginInlineStart: 'auto' }}
                onClick={() =>
                  onSelect?.({
                    kind: 'edit',
                    department: context.department.name,
                  })
                }
              >
                编辑资料
              </Button>
            )}
          </div>
          <Tabs
            activeKey={tab}
            onChange={(next) => {
              if (dirty.current && canSave) {
                message.info('请先保存或取消部门资料修改，再切换页签。');
                return;
              }
              setTab(next);
            }}
            items={[
              {
                key: 'basic',
                label: '部门资料',
                forceRender: true,
                children: (
                  <div className={styles.drawerStack}>
                    <ProCard variant="outlined" size="small" title="组织归属">
                      {!canSave ? (
                        <Descriptions
                          size="small"
                          column={{ xs: 1, sm: 2 }}
                          items={[
                            {
                              label: '系统标识',
                              children: context.department.name,
                            },
                            {
                              label: '更新于',
                              children: context.department.modified?.slice(
                                0,
                                16,
                              ),
                            },
                            ...(visible.has('parent_department')
                              ? [
                                  {
                                    label: '上级部门',
                                    children:
                                      context.department.parent_department ||
                                      '—',
                                  },
                                ]
                              : []),
                            ...(visible.has('is_group')
                              ? [
                                  {
                                    label: '部门类型',
                                    children: context.department.is_group
                                      ? '分组部门'
                                      : '普通部门',
                                  },
                                ]
                              : []),
                            ...(visible.has('disabled')
                              ? [
                                  {
                                    label: '状态',
                                    children: context.department.disabled
                                      ? '停用'
                                      : '启用',
                                  },
                                ]
                              : []),
                          ]}
                        />
                      ) : (
                        <div className={styles.editorFields}>
                          {context?.is_root && (
                            <Alert
                              type="info"
                              showIcon
                              title="系统公共根节点仅供查看。"
                              style={{ marginBottom: 16 }}
                            />
                          )}
                          <ProFormText
                            name="name"
                            label="系统标识"
                            disabled
                            extra="可从部门列表的“更多操作”中重命名。"
                          />
                          {visible.has('department_name') && (
                            <ProFormText
                              name="department_name"
                              label="部门名称"
                              disabled
                            />
                          )}
                          {placementFields}
                          {visible.has('is_group') && (
                            <ProFormSwitch
                              name="is_group"
                              label="分组部门"
                              disabled={!allowed('is_group')}
                              extra="分组部门可以添加下级；存在下级时不能改为普通部门。"
                            />
                          )}
                          {visible.has('disabled') && (
                            <ProFormSwitch
                              name="disabled"
                              label="停用"
                              disabled={!allowed('disabled')}
                              extra="停用前需转调在职人员、处理启用的下级部门和科室关联。"
                            />
                          )}
                        </div>
                      )}
                    </ProCard>
                    {context.profile && (
                      <ProfileFields
                        creating={false}
                        readOnly={!canSave}
                        profile={context.profile}
                        workload={context.workload}
                        nodes={nodes}
                        caps={context}
                      />
                    )}
                  </div>
                ),
              },
              ...(context.department.company && context.staff
                ? [
                    {
                      key: 'people',
                      label: '部门人员',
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
              {
                key: 'children',
                label: '下级部门',
                children: (
                  <ProTable<DepartmentNode>
                    rowKey="name"
                    cardProps={false}
                    search={false}
                    toolBarRender={false}
                    size="small"
                    dataSource={nodes.filter(
                      (n) => n.parent_department === context.department.name,
                    )}
                    pagination={{ pageSize: 10 }}
                    columns={[
                      {
                        title: '部门名称',
                        render: (_, n) => (
                          <Button
                            type="link"
                            size="small"
                            onClick={() =>
                              onSelect?.({ kind: 'view', department: n.name })
                            }
                          >
                            {n.department_name || n.name}
                          </Button>
                        ),
                      },
                      {
                        title: '负责人',
                        render: (_, n) => n.profile?.manager_name || '—',
                      },
                      {
                        title: '直属在职',
                        render: (_, n) => n.profile?.direct ?? '—',
                      },
                      {
                        title: '状态',
                        render: (_, n) => (n.disabled ? '停用' : '启用'),
                      },
                    ]}
                  />
                ),
              },
              ...(!creating &&
              context?.department.company &&
              !context.is_root &&
              context.can_read_map &&
              editor
                ? [
                    {
                      key: 'mappings',
                      label: '关联医疗科室',
                      children: (
                        <MedicalMappings
                          key={editor.department}
                          department={editor.department}
                          onChanged={() => {
                            onSaved();
                            getDepartment(editor.department)
                              .then((value) => {
                                setContext(value);
                                form.setFieldValue('profile', value.profile);
                              })
                              .catch(() => setError('请刷新科室关联。'));
                          }}
                        />
                      ),
                    },
                  ]
                : []),
              ...(context.department.company && context.profile
                ? [
                    {
                      key: 'history',
                      label: '变更记录',
                      children: (
                        <ProTable<Change>
                          size="small"
                          cardProps={false}
                          toolBarRender={false}
                          search={false}
                          rowKey="name"
                          request={({ current }) =>
                            changes(context.department.name, current)
                          }
                          pagination={{ pageSize: 10, showSizeChanger: false }}
                          columns={[
                            {
                              title: '操作时间',
                              dataIndex: 'creation',
                              valueType: 'dateTime',
                            },
                            { title: '操作', dataIndex: 'action_label' },
                            { title: '变更内容', dataIndex: 'summary' },
                            {
                              title: '操作人',
                              dataIndex: 'owner',
                              hideInTable: !context.can_manage_scope,
                            },
                          ]}
                        />
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </>
      )}
    </DrawerForm>
  );
}
