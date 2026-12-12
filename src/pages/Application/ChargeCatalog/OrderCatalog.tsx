import {
  ArrowRightOutlined,
  FileTextOutlined,
  SlidersOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  DrawerForm,
  ProCard,
  ProFormDigit,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { history } from '@umijs/max';
import { Alert, App, Button, Form, Input, Result, Skeleton, Tabs } from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import TreatmentLookup from '../TherapyCatalog/TreatmentLookup';
import shared from './ChargeCatalog.module.css';
import { errorMessage } from './feedback';
import styles from './OrderCatalog.module.css';
import OrderDictionaries, {
  type ClassificationOptions,
  dictionaryOptions,
} from './OrderDictionaries';
import OrderDirectory, {
  type OrderEditorState,
  type OrderOptions,
} from './OrderDirectory';
import OrderHistory from './OrderHistory';
import OrderItemCharges, { type ChargesHandle } from './OrderItemCharges';
import SchemeList from './SchemeList';
import { get, getOrderItem, post, projectValues } from './service';

export default function OrderManagement({
  therapyRoute,
}: {
  therapyRoute?: string;
} = {}) {
  const [section, setSection] = useState('items');
  const [classification, setClassification] = useState<ClassificationOptions>();
  const [revision, setRevision] = useState(0);
  const [dictionaryAttempt, setDictionaryAttempt] = useState(0);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    get<ClassificationOptions>('order_classification', 'get_options')
      .then((value) => {
        if (active) {
          setClassification(value);
          setError(undefined);
        }
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [dictionaryAttempt]);
  return (
    <>
      {error && (
        <Alert
          type="error"
          title={error}
          showIcon
          action={
            <Button
              size="small"
              onClick={() => setDictionaryAttempt((v) => v + 1)}
            >
              重新加载字典
            </Button>
          }
        />
      )}
      <Tabs
        activeKey={section}
        onChange={setSection}
        items={[
          {
            key: 'items',
            label: '医嘱项目',
            children: (
              <OrderCatalog
                onManage={setSection}
                therapyRoute={therapyRoute}
                classification={classification}
                revision={revision}
              />
            ),
          },
          ...(['type', 'category'] as const)
            .filter((kind) => classification?.[kind].can_read)
            .map((kind) => ({
              key: kind,
              label: kind === 'type' ? '医嘱类型' : '医嘱分类',
              children: classification && (
                <OrderDictionaries
                  kind={kind}
                  rights={classification[kind]}
                  canReadTypes={classification.type.can_read}
                  onChanged={() => setRevision((value) => value + 1)}
                />
              ),
            })),
        ]}
      />
    </>
  );
}
function OrderCatalog({
  classification,
  revision,
  onManage,
  therapyRoute,
}: {
  classification?: ClassificationOptions;
  revision: number;
  onManage: (kind: string) => void;
  therapyRoute?: string;
}) {
  const actionRef = useRef<ActionType>(undefined);
  const [options, setOptions] = useState<OrderOptions>();
  const [editor, setEditor] = useState<OrderEditorState>();
  const [error, setError] = useState<string>();
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [failed, setFailed] = useState<'403' | '500'>();
  const [tab, setTab] = useState('basic');
  const [chargeCount, setChargeCount] = useState(0);
  const [context, setContext] =
    useState<Awaited<ReturnType<typeof getOrderItem>>>();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [form] = Form.useForm();
  const selectedType = Form.useWatch('order_type', form);
  const selectedCategory = Form.useWatch('order_category', form);
  const { message, modal } = App.useApp();
  const dirty = useRef(false);
  const working = useRef(false);
  const chargesRef = useRef<ChargesHandle>(null);
  const chargesDirty = useRef(false);
  useEffect(() => {
    let active = true;
    get<OrderOptions>('charge_order_item', 'get_options')
      .then((value) => {
        if (active) setOptions(value);
      })
      .catch((reason) => {
        if (active) {
          setError(errorMessage(reason));
          setFailed(statusOf(reason) === 403 ? '403' : '500');
        }
      });
    return () => {
      active = false;
    };
  }, [optionsAttempt]);
  useEffect(() => {
    let active = true;
    if (!editor) return;
    setLoading(editor.kind !== 'create');
    form.resetFields();
    setContext(undefined);
    setError(undefined);
    dirty.current = false;
    chargesDirty.current = false;
    setChargeCount(0);
    setTab('basic');
    if (editor.kind === 'create') {
      form.setFieldsValue({
        default_sessions: 1,
        enabled: true,
        order_type: editor.order_type,
        order_category: editor.order_type ? editor.order_category : undefined,
      });
      return;
    }
    getOrderItem(editor.name)
      .then((value) => {
        if (active) {
          setContext(value);
          if (editor.kind === 'legacy' && !value.use_direct_charges)
            setTab('legacy');
          else if (
            (editor.kind === 'schemes' || editor.kind === 'legacy') &&
            value.read_fields.includes('charge_items')
          )
            setTab('schemes');
          else if (editor.kind === 'therapies' && value.can_read_treatments)
            setTab('therapies');
          else if (editor.kind === 'history') setTab('history');
          form.setFieldsValue({
            ...value.item,
            enabled: !Number(value.item.disabled),
          });
        }
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [editor, attempt, form]);
  const creating = editor?.kind === 'create';
  const canSave = Boolean(
    creating
      ? options?.can_create
      : (editor?.kind === 'edit' || editor?.kind === 'schemes') &&
          context?.item.name === editor.name &&
          context.can_edit,
  );
  const fields = creating
    ? options?.write_fields || []
    : context?.write_fields || [];
  const visible = new Set(creating ? fields : context?.read_fields || []);
  const allowed = (field: string) => canSave && fields.includes(field);
  const chargeContext = creating ? options : context;
  const chargeFields = chargeContext?.charge_read_fields || [];
  const canEditCharges =
    allowed('charge_items') &&
    chargeContext?.can_select_items &&
    [
      'item_code',
      'default_qty',
      'quantity_mode',
      'requirement',
      'enabled',
    ].every((field) => chargeContext.charge_write_fields.includes(field));
  function discard(onClose: () => void) {
    if (working.current) return;
    if (canSave && dirty.current)
      modal.confirm({
        title: '放弃尚未保存的医嘱项目资料？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: onClose,
      });
    else onClose();
  }
  function close() {
    discard(() => setEditor(undefined));
  }
  if (failed)
    return (
      <Result
        status={failed}
        title={error || '当前账号没有康复医嘱项目查看权限'}
        extra={
          <Button
            onClick={() => {
              setFailed(undefined);
              setError(undefined);
              setOptionsAttempt((v) => v + 1);
            }}
          >
            重新加载
          </Button>
        }
      />
    );
  return (
    <>
      {!editor && error && <Alert showIcon type="error" title={error} />}
      {options ? (
        <OrderDirectory
          onManage={onManage}
          options={options}
          classification={classification}
          revision={revision}
          actionRef={actionRef}
          onOpen={setEditor}
        />
      ) : (
        <ProCard>
          <Skeleton active />
        </ProCard>
      )}
      <DrawerForm
        name="charge-order-item"
        title={
          <div className={styles.drawerTitle}>
            <span className={styles.drawerIcon}>
              <FileTextOutlined aria-hidden />
            </span>
            <div>
              {creating
                ? '新增医嘱项目'
                : canSave
                  ? '编辑医嘱项目'
                  : '医嘱项目详情'}
              {editor && editor.kind !== 'create' && (
                <small>
                  {context?.item.item_name && `${context.item.item_name} · `}
                  {editor.name}
                </small>
              )}
            </div>
          </div>
        }
        form={form}
        open={Boolean(editor)}
        width="min(920px, 100vw)"
        loading={loading}
        drawerProps={{
          rootClassName: styles.drawer,
          destroyOnHidden: true,
          closable: !saving,
          keyboard: !saving,
          mask: { closable: !saving },
        }}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        onValuesChange={() => {
          dirty.current = true;
          setError(undefined);
        }}
        submitter={
          canSave
            ? {
                searchConfig: { submitText: '保存医嘱项目', resetText: '取消' },
                render: (_, buttons) => [
                  <Button key="cancel" disabled={saving} onClick={close}>
                    取消
                  </Button>,
                  buttons[1],
                ],
              }
            : { render: () => <Button onClick={close}>关闭</Button> }
        }
        onFinishFailed={({ errorFields }) => {
          setTab('basic');
          const target = errorFields[0]?.name;
          if (target)
            requestAnimationFrame(() =>
              form.scrollToField(target, { block: 'center', focus: true }),
            );
        }}
        onFinish={async (values) => {
          if (!canSave || working.current) return false;
          working.current = true;
          setSaving(true);
          setError(undefined);
          try {
            const data = projectValues(
              values,
              fields.filter(
                (field) => field !== 'code' && field !== 'disabled',
              ),
            );
            if (allowed('disabled') && typeof values.enabled === 'boolean')
              data.disabled = Number(!values.enabled);
            for (const field of ['order_type', 'order_category']) {
              if (fields.includes(field) && Object.hasOwn(values, field))
                data[field] = values[field] || '';
            }
            if (chargesDirty.current && canEditCharges) {
              const rows = await chargesRef.current
                ?.values()
                .catch(() => undefined);
              if (!rows) {
                setTab('schemes');
                setError('请核对收费明细中标出的必填项后再保存。');
                return false;
              }
              data.charge_items = rows.map(({ _key, uom, ...row }) => row);
            }
            if (
              context &&
              Object.hasOwn(data, 'disabled') &&
              data.disabled !== Number(context.item.disabled)
            ) {
              const accepted = await new Promise<boolean>((resolve) => {
                const dialog = modal.confirm({
                  title: '确认医嘱项目状态变更',
                  content: (
                    <>
                      <p>请输入完整医嘱项目编码：{context.item.name}</p>
                      <Input
                        aria-label="确认医嘱项目编码"
                        onChange={(event) =>
                          dialog.update({
                            okButtonProps: {
                              disabled:
                                event.target.value !== context.item.name,
                            },
                          })
                        }
                      />
                    </>
                  ),
                  okButtonProps: { disabled: true },
                  okText: '确认变更',
                  cancelText: '继续编辑',
                  onOk: () => {
                    resolve(true);
                  },
                  onCancel: () => {
                    resolve(false);
                  },
                });
              });
              if (!accepted) return false;
            }
            const saved = await post('charge_order_item', 'save_order_item', {
              name: context?.item.name,
              modified: context?.item.modified,
              values: data,
              confirm_name: context?.item.name,
            });
            dirty.current = false;
            setEditor(undefined);
            void actionRef.current?.reload();
            void message.success(
              creating && saved?.name && options?.read_fields.includes('code')
                ? `已新增医嘱项目 · ${saved.name}`
                : '康复医嘱项目已保存。',
            );
            return true;
          } catch (reason) {
            setError(errorMessage(reason));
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
                  disabled={saving}
                  size="small"
                  onClick={() => {
                    if (dirty.current)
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
        <Tabs
          className={styles.tabs}
          hidden={!creating && !context}
          activeKey={tab}
          onChange={setTab}
          items={[
            {
              key: 'basic',
              label: '基本资料',
              forceRender: true,
              children: (
                <div className={styles.sections}>
                  <ProCard
                    className={shared.formSection}
                    title={
                      <span className={shared.sectionTitle}>
                        <FileTextOutlined />
                        项目信息
                      </span>
                    }
                    extra={
                      visible.has('disabled') && (
                        <div className={styles.status}>
                          <span>启用状态</span>
                          <ProFormSwitch
                            name="enabled"
                            fieldProps={{
                              'aria-label': '启用医嘱项目',
                              checkedChildren: '启用',
                              unCheckedChildren: '停用',
                            }}
                            disabled={!allowed('disabled')}
                          />
                        </div>
                      )
                    }
                  >
                    <div className={shared.formGrid}>
                      {visible.has('item_name') && (
                        <ProFormText
                          name="item_name"
                          label="医嘱项目名称"
                          placeholder="请输入医嘱项目名称"
                          disabled={!allowed('item_name')}
                          rules={[
                            {
                              required: true,
                              whitespace: true,
                              message: '请输入名称',
                            },
                          ]}
                          fieldProps={{
                            maxLength: 140,
                            'aria-label': '医嘱项目名称',
                          }}
                        />
                      )}
                      {(visible.has('code') ||
                        (creating &&
                          options?.read_fields.includes('code'))) && (
                        <ProFormText
                          name="code"
                          label="医嘱项目编码"
                          disabled
                          placeholder={creating ? '保存后自动生成' : '—'}
                          fieldProps={{
                            maxLength: 40,
                            'aria-label': '医嘱项目编码',
                          }}
                        />
                      )}
                      {(['order_type', 'order_category'] as const).map(
                        (field) =>
                          visible.has(field) && (
                            <ProFormSelect
                              key={field}
                              name={field}
                              label={
                                field === 'order_type' ? '医嘱类型' : '医嘱分类'
                              }
                              disabled={
                                !allowed(field) ||
                                !classification?.[
                                  field === 'order_type' ? 'type' : 'category'
                                ].can_read ||
                                (field === 'order_category' && !selectedType)
                              }
                              params={{
                                revision,
                                order_type: selectedType,
                                current:
                                  field === 'order_type'
                                    ? selectedType
                                    : selectedCategory,
                              }}
                              request={(params) =>
                                classification?.[
                                  field === 'order_type' ? 'type' : 'category'
                                ].can_read
                                  ? dictionaryOptions(
                                      field === 'order_type'
                                        ? 'type'
                                        : 'category',
                                      params,
                                    )
                                  : Promise.resolve(
                                      context?.item[field]
                                        ? [
                                            {
                                              value: context.item[field],
                                              label: context.item[field],
                                            },
                                          ]
                                        : [],
                                    )
                              }
                              fieldProps={{
                                'aria-label':
                                  field === 'order_type'
                                    ? '医嘱类型'
                                    : '医嘱分类',
                                showSearch: { filterOption: false },
                                onChange: () => {
                                  if (field === 'order_type')
                                    form.setFieldsValue({ order_category: '' });
                                },
                              }}
                              rules={[
                                {
                                  required: Boolean(
                                    creating ||
                                      context?.item.order_type ||
                                      selectedType ||
                                      selectedCategory,
                                  ),
                                  message: '请选择医嘱类型和分类',
                                },
                              ]}
                              placeholder={
                                field === 'order_category' && !selectedType
                                  ? '请先选择医嘱类型'
                                  : '请选择'
                              }
                            />
                          ),
                      )}
                      {visible.has('description') && (
                        <ProFormTextArea
                          formItemProps={{ className: shared.wide }}
                          name="description"
                          label="项目说明"
                          disabled={!allowed('description')}
                          placeholder="填写项目用途、适用范围或补充说明"
                          fieldProps={{
                            maxLength: 2000,
                            autoSize: { minRows: 2, maxRows: 5 },
                            showCount: true,
                          }}
                        />
                      )}
                    </div>
                  </ProCard>
                  {(visible.has('order_term') ||
                    visible.has('default_sessions')) && (
                    <ProCard
                      className={shared.formSection}
                      title={
                        <span className={shared.sectionTitle}>
                          <SlidersOutlined />
                          开立默认值
                        </span>
                      }
                    >
                      <div className={shared.formGrid}>
                        {visible.has('order_term') && (
                          <ProFormSelect
                            name="order_term"
                            label="默认医嘱期限"
                            placeholder="由医生开立时选择"
                            disabled={!allowed('order_term')}
                            options={[
                              { value: 'Long Term', label: '长期' },
                              { value: 'Temporary', label: '临时' },
                            ]}
                          />
                        )}
                        {visible.has('default_sessions') && (
                          <ProFormDigit
                            name="default_sessions"
                            label="默认次数"
                            tooltip="开立医嘱时的默认执行次数，可在实际开立时调整。"
                            disabled={!allowed('default_sessions')}
                            min={1}
                            max={10000}
                            fieldProps={{ precision: 0, suffix: '次' }}
                            rules={[{ required: true, message: '请填写次数' }]}
                          />
                        )}
                      </div>
                    </ProCard>
                  )}
                </div>
              ),
            },
            ...(visible.has('charge_items')
              ? [
                  {
                    key: 'schemes',
                    label: (
                      <span>
                        关联收费项目
                        <span className={styles.count} aria-hidden>
                          {chargeCount}
                        </span>
                      </span>
                    ),
                    forceRender: true,
                    children: (
                      <>
                        {context && !context.use_direct_charges && (
                          <Alert
                            showIcon
                            type="warning"
                            title="该项目保留旧方案配置。保存新的收费关联后，之后提交的医嘱将使用这里的明细。历史医嘱继续保留原方案。"
                          />
                        )}
                        <OrderItemCharges
                          key={
                            context?.item.modified ||
                            `${editor?.kind}-${attempt}`
                          }
                          ref={chargesRef}
                          onCountChange={setChargeCount}
                          initial={context?.charge_items || []}
                          editable={Boolean(canEditCharges && !loading)}
                          readFields={chargeFields}
                          canSelectItems={Boolean(
                            chargeContext?.can_select_items,
                          )}
                          canReadPrices={Boolean(
                            chargeContext?.can_read_prices,
                          )}
                          onDirty={() => {
                            setError(undefined);
                            dirty.current = true;
                            chargesDirty.current = true;
                          }}
                        />
                      </>
                    ),
                  },
                ]
              : []),
            ...(!creating && context?.can_read_treatments
              ? [
                  {
                    key: 'therapies',
                    label: '关联治疗项目',
                    children: (
                      <div className={styles.treatments}>
                        <div className={styles.guidance}>
                          <span>
                            治疗项目与医嘱的关联在治疗项目管理中维护。
                          </span>
                          {therapyRoute && (
                            <Button
                              disabled={saving}
                              onClick={() =>
                                discard(() =>
                                  history.push(therapyRoute, {
                                    orderItem: context.item.name,
                                  }),
                                )
                              }
                              icon={<ArrowRightOutlined aria-hidden />}
                              iconPlacement="end"
                            >
                              前往治疗项目管理
                            </Button>
                          )}
                        </div>
                        <TreatmentLookup orderItem={context.item.name} />
                      </div>
                    ),
                  },
                ]
              : []),
            ...(!creating && context && !context.use_direct_charges
              ? [
                  {
                    key: 'legacy',
                    label: '历史收费方案',
                    children: <SchemeList orderItem={context.item.name} />,
                  },
                ]
              : []),
            ...(!creating && context
              ? [
                  {
                    key: 'history',
                    label: '操作记录',
                    children: (
                      <OrderHistory
                        key={context.item.name}
                        name={context.item.name}
                      />
                    ),
                  },
                ]
              : []),
          ]}
        />
      </DrawerForm>
    </>
  );
}
