import { FileTextOutlined, LinkOutlined } from '@ant-design/icons';
import {
  DrawerForm,
  ProCard,
  ProFormSelect,
  ProFormSwitch,
  ProFormText,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Space,
  Steps,
  Tabs,
  Typography,
} from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import AttachOrder from './AttachOrder';
import styles from './ChargeCatalog.module.css';
import {
  codes,
  History,
  type Impact,
  ImpactPanel,
  InitialPrice,
  type Preview,
  Relations,
  Review,
  type Scope,
  Summary,
  useOverview,
} from './ChargeChecks';
import { errorMessage } from './feedback';
import PriceManager from './PriceManager';
import {
  type ChargeOptions,
  get,
  getItem,
  type ItemContext,
  type OrderItem,
  post,
  projectValues,
  searchItemOptions,
} from './service';

export type ItemEditorState =
  | { kind: 'create'; group?: string }
  | { kind: 'view' | 'edit' | 'prices'; itemCode: string };
export default function ItemEditor({
  editor,
  options,
  onClose,
  onSaved,
  scope = {},
}: {
  scope?: Scope;
  editor?: ItemEditorState;
  options?: ChargeOptions;
  onClose: () => void;
  onSaved: (saved?: {
    name: string;
    label: string;
    unit?: string;
    disabled?: boolean;
  }) => void;
}) {
  const [form] = Form.useForm();
  const draftName = Form.useWatch('item_name', form);
  const [context, setContext] = useState<ItemContext>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('basic');
  const wizard = editor?.kind === 'create' && !!options?.workspace;
  const [revision, refresh] = useState(0);
  const [review, setReview] = useState<{
    data: Record<string, unknown>;
    result: Preview;
  }>();
  const priceMode = Form.useWatch('set_price', form);
  const unit = Form.useWatch('stock_uom', form);
  const disabled = Form.useWatch('disabled', form);
  const [checking, check] = useState(false);
  const working = useRef(false);
  const changes = useRef(new Set<string>());
  const { message, modal } = App.useApp();
  useEffect(() => {
    let active = true;
    if (!editor) return;
    form.resetFields();
    changes.current.clear();
    setReview(undefined);
    refresh((v) => v + 1);
    setContext(undefined);
    setError(undefined);
    setLoading(Boolean(editor && editor.kind !== 'create'));
    setTab(editor?.kind === 'prices' ? 'prices' : 'basic');
    if (editor.kind === 'create') {
      form.setFieldsValue({
        disabled: false,
        item_group: editor.group,
        set_price: 'later',
        valid_from: options?.site_date,
        price_list: scope.priceList,
      });
      return;
    }
    getItem(editor.itemCode)
      .then((value) => {
        if (active) {
          setContext(value);
          form.setFieldsValue({
            ...value.item,
            disabled: Boolean(value.item.disabled),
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
  }, [editor, attempt, form, options?.site_date, scope.priceList]);
  const creating = editor?.kind === 'create';
  const canSave = Boolean(
    creating
      ? options?.item.can_create
      : editor?.kind === 'edit' && context?.can_edit,
  );
  const fields = creating
    ? options?.item.write_fields || []
    : context?.write_fields || [];
  const visible = new Set(creating ? fields : context?.read_fields || []);
  const allowed = (field: string) => canSave && fields.includes(field);
  const itemCode =
    editor && editor.kind !== 'create' ? editor.itemCode : undefined;
  const { value: record, error: checkError } = useOverview(
    options?.workspace ? itemCode : undefined,
    scope,
    revision,
  );
  const steps = ['basic', 'rate', 'codes', 'review'];
  const step = steps.indexOf(tab);
  async function next() {
    check(true);
    setError(undefined);
    try {
      if (step === 0)
        await form.validateFields(['item_name', 'item_group', 'stock_uom']);
      if (step === 1 && priceMode === 'now')
        await form.validateFields([
          'price_list',
          'price_list_rate',
          'valid_from',
          'valid_upto',
        ]);
      if (step === 2) {
        const values = await form.validateFields();
        const data = projectValues(values, [
          ...fields,
          ...(priceMode === 'now'
            ? [
                'price_list',
                'price_list_rate',
                'valid_from',
                'valid_upto',
                'note',
              ]
            : []),
        ]);
        const result = await post<Preview>('charge_batch', 'preview', {
          mode: 'items',
          rows: [data],
        });
        if (!result.token) {
          setError(result.rows[0]?.error || '请核对项目资料');
          return;
        }
        setReview({ data, result });
      }
      setTab(steps[step + 1]);
    } catch (reason) {
      if (!(reason && typeof reason === 'object' && 'errorFields' in reason))
        setError(errorMessage(reason));
    } finally {
      check(false);
    }
  }
  function close() {
    if (working.current || checking) return;
    if (canSave && changes.current.size)
      modal.confirm({
        title: '放弃尚未保存的收费项目资料？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: onClose,
      });
    else onClose();
  }
  const codeSection = (
    <div className={styles.sections}>
      {codes.some(([key]) => visible.has(key)) && (
        <ProCard
          className={styles.formSection}
          title={
            <span className={styles.sectionTitle}>
              <LinkOutlined />
              外部编码对照
            </span>
          }
        >
          <div className={styles.formGrid}>
            {codes.map(([field, label]) =>
              visible.has(field) ? (
                <ProFormText
                  key={field}
                  name={field}
                  label={label}
                  disabled={!allowed(field)}
                  placeholder={allowed(field) ? '选填' : '—'}
                  fieldProps={{ maxLength: 140, 'aria-label': label }}
                />
              ) : null,
            )}
          </div>
        </ProCard>
      )}
      {!codes.some(([k]) => visible.has(k)) && (
        <Alert type="info" title="当前账号无外部编码字段权限，可跳过此步骤。" />
      )}
    </div>
  );
  return (
    <DrawerForm
      name="charge-item"
      form={form}
      title={
        <div className={styles.drawerTitle}>
          {creating
            ? '新增收费项目'
            : editor?.kind === 'edit'
              ? '编辑收费项目'
              : '收费项目详情'}
          {creating && draftName && <small>{draftName}</small>}
          {itemCode && (
            <small>
              {context?.item.item_name && context.item.item_name !== itemCode
                ? `${context.item.item_name} · `
                : ''}
              {itemCode}
            </small>
          )}
        </div>
      }
      open={Boolean(editor)}
      width="min(900px, 100vw)"
      loading={loading}
      scrollToFirstError={{ block: 'center', focus: true }}
      drawerProps={{
        destroyOnHidden: true,
        closable: !saving,
        keyboard: !saving,
        mask: { closable: !saving },
      }}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onValuesChange={(changed) => {
        setReview(undefined);
        if (changed.disabled) form.setFieldValue('set_price', 'later');
        for (const key of Object.keys(changed)) changes.current.add(key);
        setError(undefined);
      }}
      submitter={
        canSave && (wizard || tab === 'basic' || tab === 'codes')
          ? {
              searchConfig: {
                submitText: creating ? '创建收费项目' : '保存',
                resetText: '取消',
              },
              render: (_, buttons) => [
                <Button key="cancel" disabled={saving} onClick={close}>
                  取消
                </Button>,
                ...(wizard && step > 0
                  ? [
                      <Button
                        key="prev"
                        disabled={checking || saving}
                        onClick={() => {
                          setError(undefined);
                          setTab(steps[step - 1]);
                        }}
                      >
                        上一步
                      </Button>,
                    ]
                  : []),
                wizard && step < 3 ? (
                  <Button
                    key="next"
                    type="primary"
                    loading={checking}
                    onClick={next}
                  >
                    {step === 2 ? '核对资料' : '下一步'}
                  </Button>
                ) : (
                  buttons[1]
                ),
              ],
            }
          : { render: () => <Button onClick={close}>关闭</Button> }
      }
      onFinishFailed={() => setTab('basic')}
      onFinish={async (values) => {
        if (
          !editor ||
          !canSave ||
          working.current ||
          (wizard && (step !== 3 || !review))
        )
          return false;
        working.current = true;
        setSaving(true);
        setError(undefined);
        try {
          if (wizard && review) {
            const result = await post<{ names: string[] }>(
              'charge_batch',
              'confirm',
              {
                mode: 'items',
                rows: [review.data],
                token: review.result.token,
              },
            );
            changes.current.clear();
            onSaved({
              name: result.names[0],
              label: String(review.data.item_name),
              unit: String(review.data.stock_uom),
              disabled: !!review.data.disabled,
            });
            onClose();
            return true;
          }
          const data = projectValues(
            values,
            creating
              ? fields
              : fields.filter((field) => changes.current.has(field)),
          );
          if (!creating && !Object.keys(data).length) {
            changes.current.clear();
            onClose();
            return true;
          }
          let confirmed = false;
          if (
            !creating &&
            context &&
            Object.hasOwn(data, 'disabled') &&
            data.disabled !== context.item.disabled
          ) {
            const impact =
              options?.workspace && data.disabled
                ? await get<Impact>('charge_workspace', 'impact', {
                    item_code: itemCode,
                  })
                : undefined;
            if (impact?.blocked) {
              modal.warning({
                title: '暂时不能停用该项目',
                content: <ImpactPanel value={impact} record={record} />,
              });
              return false;
            }
            confirmed = await new Promise<boolean>((resolve) => {
              const dialog = modal.confirm({
                title: '确认收费项目状态变更',
                content: (
                  <>
                    {impact && <ImpactPanel value={impact} record={record} />}
                    <p>
                      变更影响后续新收费。请核对关联医嘱项目，并输入完整收费编码：
                    </p>
                    <Typography.Text>{itemCode}</Typography.Text>
                    <Input
                      autoComplete="off"
                      aria-label="确认收费编码"
                      onChange={(event) =>
                        dialog.update({
                          okButtonProps: {
                            disabled: event.target.value !== itemCode,
                          },
                        })
                      }
                    />
                  </>
                ),
                okText: '确认变更',
                cancelText: '继续编辑',
                okButtonProps: { disabled: true },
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
          const saved = await post(
            'charge_catalog_api',
            creating ? 'create_item' : 'save_item',
            creating
              ? { values: data }
              : {
                  item_code: itemCode,
                  modified: context?.item.modified,
                  values: data,
                  confirm_name: confirmed ? itemCode : undefined,
                },
          );
          changes.current.clear();
          void message.success(
            creating
              ? `已创建收费项目：${data.item_name}（${saved.name}）`
              : '收费项目已保存。',
          );
          onSaved();
          onClose();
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
      <Form.Item hidden={!error} key="feedback">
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
                  if (changes.current.size)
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
      {wizard && (
        <Steps
          className={styles.steps}
          responsive
          size="small"
          current={step}
          items={['基本资料', '价格设置', '编码对照', '核对提交'].map(
            (title) => ({ title }),
          )}
        />
      )}
      {checkError && (
        <Alert
          type="warning"
          title={checkError}
          action={<Button onClick={() => refresh((v) => v + 1)}>重试</Button>}
        />
      )}
      <Tabs
        destroyOnHidden={false}
        tabBarGutter={20}
        renderTabBar={creating ? () => <></> : undefined}
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'basic',
            label: options?.workspace && !creating ? '项目概览' : '基本资料',
            forceRender: true,
            children: (
              <div className={styles.sections}>
                {record && (
                  <Summary record={record} scope={scope} go={setTab} />
                )}
                <ProCard
                  className={styles.formSection}
                  title={
                    <span className={styles.sectionTitle}>
                      <FileTextOutlined />
                      项目信息
                    </span>
                  }
                >
                  <div className={styles.formGrid}>
                    {visible.has('item_name') && (
                      <ProFormText
                        name="item_name"
                        label="收费项目名称"
                        disabled={!allowed('item_name')}
                        rules={[
                          {
                            required: true,
                            whitespace: true,
                            message: '请输入项目名称',
                          },
                        ]}
                        fieldProps={{
                          maxLength: 140,
                          'aria-label': '收费项目名称',
                        }}
                      />
                    )}
                    {(creating || visible.has('item_code')) && (
                      <ProFormText
                        name={creating ? undefined : 'item_code'}
                        label="收费编码"
                        disabled
                        placeholder={creating ? '保存后自动生成' : '—'}
                      />
                    )}
                    {visible.has('item_group') && (
                      <ProFormSelect
                        name="item_group"
                        label="项目分组"
                        disabled={!allowed('item_group')}
                        showSearch
                        debounceTime={300}
                        request={async ({ keyWords }) =>
                          searchItemOptions(
                            'item_group',
                            keyWords || form.getFieldValue('item_group') || '',
                          )
                        }
                        fieldProps={{
                          filterOption: false,
                          'aria-label': '项目分组',
                        }}
                        rules={[{ required: true, message: '请选择分组' }]}
                      />
                    )}
                    {visible.has('stock_uom') && (
                      <ProFormSelect
                        name="stock_uom"
                        label="基本计价单位"
                        disabled={!creating || !allowed('stock_uom')}
                        showSearch
                        debounceTime={300}
                        request={async ({ keyWords }) =>
                          searchItemOptions(
                            'stock_uom',
                            keyWords || form.getFieldValue('stock_uom') || '',
                          )
                        }
                        fieldProps={{
                          filterOption: false,
                          'aria-label': '基本计价单位',
                        }}
                        rules={[{ required: true, message: '请选择单位' }]}
                      />
                    )}
                    {visible.has('description') && (
                      <ProFormTextArea
                        formItemProps={{ className: styles.wide }}
                        name="description"
                        label="项目说明"
                        disabled={!allowed('description')}
                        fieldProps={{
                          maxLength: 10000,
                          autoSize: { minRows: 3, maxRows: 8 },
                        }}
                      />
                    )}
                    {visible.has('disabled') && (
                      <ProFormSwitch
                        name="disabled"
                        label="停用"
                        tooltip="停用后不再用于新的收费，已有记录保留。"
                        disabled={!allowed('disabled')}
                      />
                    )}
                  </div>
                </ProCard>
                {!options?.workspace && codeSection}
              </div>
            ),
          },
          ...(wizard
            ? [
                {
                  key: 'rate',
                  label: '价格设置',
                  forceRender: true,
                  children: (
                    <InitialPrice
                      priced={priceMode === 'now'}
                      unit={unit}
                      disabled={disabled}
                      canPrice={
                        !!options?.price.can_read && !!options.price.can_create
                      }
                    />
                  ),
                },
              ]
            : []),
          ...(!creating && itemCode && options?.price.can_read
            ? [
                {
                  key: 'prices',
                  label: '价格记录',
                  children: (
                    <PriceManager
                      itemCode={itemCode}
                      capabilities={options.price}
                      siteDate={options.site_date}
                      preferred={scope.priceList}
                      unit={context?.item.stock_uom}
                      onSaved={() => {
                        refresh((v) => v + 1);
                        onSaved();
                      }}
                    />
                  ),
                },
              ]
            : []),
          ...(!creating &&
          itemCode &&
          options?.workspace &&
          options?.can_read_order_items
            ? [
                {
                  key: 'orders',
                  label: '关联医嘱项目',
                  children: (
                    <div className={styles.stack}>
                      {options.can_bind && record && record.disabled === 0 && (
                        <Space>
                          <AttachOrder
                            code={record.name}
                            label={record.item_name || record.name}
                            unit={record.stock_uom}
                            onSaved={() => {
                              refresh((x) => x + 1);
                              onSaved();
                            }}
                          />
                        </Space>
                      )}
                      <Relations row={record} scope={scope} />
                    </div>
                  ),
                },
                ...(options.can_read_therapies
                  ? [
                      {
                        key: 'therapies',
                        label: '关联治疗',
                        children: (
                          <Relations row={record} therapy scope={scope} />
                        ),
                      },
                    ]
                  : []),
              ]
            : []),
          ...(!creating &&
          itemCode &&
          !options?.workspace &&
          options?.can_read_order_items
            ? [
                {
                  key: 'schemes',
                  label: '关联医嘱项目',
                  children: (
                    <ProTable<OrderItem>
                      rowKey="name"
                      search={false}
                      options={false}
                      params={{ item_code: itemCode }}
                      request={async (params) =>
                        get('order_item_charges', 'get_references', {
                          item_code: itemCode,
                          current: params.current,
                          page_size: params.pageSize,
                        })
                      }
                      pagination={{ defaultPageSize: 10 }}
                      columns={[
                        { title: '医嘱项目编码', dataIndex: 'name' },
                        { title: '名称', dataIndex: 'item_name' },
                        {
                          title: '状态',
                          dataIndex: 'disabled',
                          valueEnum: { 0: '启用', 1: '停用' },
                        },
                      ]}
                      onRequestError={(reason) =>
                        setError(errorMessage(reason))
                      }
                    />
                  ),
                },
              ]
            : []),
          ...(options?.workspace
            ? [
                {
                  key: 'codes',
                  label: '编码对照',
                  forceRender: true,
                  children: codeSection,
                },
              ]
            : []),
          ...(wizard && review
            ? [
                {
                  key: 'review',
                  label: '核对提交',
                  children: (
                    <Review row={review.result.rows[0]} values={review.data} />
                  ),
                },
              ]
            : []),
          ...(!creating && options?.workspace && itemCode
            ? [
                {
                  key: 'history',
                  label: '操作记录',
                  children: <History key={revision} code={itemCode} />,
                },
              ]
            : []),
        ]}
      />
    </DrawerForm>
  );
}
