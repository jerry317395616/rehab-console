import { LinkOutlined } from '@ant-design/icons';
import {
  ProForm,
  ProFormDigit,
  ProFormSelect,
} from '@ant-design/pro-components';
import { Alert, App, Button, Descriptions, Form, Modal, Space } from 'antd';
import { useRef, useState } from 'react';
import s from './ChargeCatalog.module.css';
import { errorMessage } from './feedback';
import { labelFor } from './PricingBasis';
import { getOrderItem, getOrderItems, post } from './service';

const fields = [
  'item_code',
  'default_qty',
  'quantity_mode',
  'requirement',
  'enabled',
];
const required = [{ required: true, message: '请填写此项' }];
type Values = {
  order: string;
  default_qty: number;
  quantity_mode: 'Fixed' | 'Actual';
  requirement: 'Required' | 'Optional';
};
export default function AttachOrder({
  code,
  label,
  unit,
  onSaved,
}: {
  code: string;
  label: string;
  unit?: string;
  onSaved: () => void;
}) {
  const [open, show] = useState(false);
  const [form] = Form.useForm<Values>();
  const [ready, review] = useState<{
    values: Values;
    context: Awaited<ReturnType<typeof getOrderItem>>;
  }>();
  const [error, fail] = useState('');
  const [busy, working] = useState(false);
  const ref = useRef(false);
  const { message } = App.useApp();
  function close() {
    show(false);
    review(undefined);
    fail('');
    form.resetFields();
  }
  async function submit() {
    if (ref.current) return;
    ref.current = true;
    working(true);
    fail('');
    try {
      if (!ready) {
        const values = await form.validateFields();
        const context = await getOrderItem(values.order);
        if (
          !context.can_edit ||
          !context.write_fields.includes('charge_items') ||
          !context.read_fields.includes('charge_items') ||
          fields.some(
            (k) =>
              !context.charge_write_fields.includes(k) ||
              !context.charge_read_fields.includes(k),
          )
        ) {
          fail('当前账号没有完整的医嘱收费关联维护权限。');
          return;
        }
        if (!context.use_direct_charges || context.item.disabled !== 0) {
          fail(
            '仅可关联启用且采用直接收费的医嘱项目。旧方案请在收费关联方案中维护。',
          );
          return;
        }
        if (context.charge_items.some((r) => r.item_code === code)) {
          fail('该医嘱已有此收费项目，请在医嘱项目管理中核对已有明细。');
          return;
        }
        review({ values, context });
        return;
      }
      const {
        values: { order, ...values },
        context,
      } = ready;
      const existing = context.charge_items.map(
        ({
          name,
          item_code,
          default_qty,
          quantity_mode,
          requirement,
          enabled,
        }) => ({
          name,
          item_code,
          default_qty,
          quantity_mode,
          requirement,
          enabled,
        }),
      );
      await post('charge_order_item', 'save_order_item', {
        name: order,
        modified: context.item.modified,
        values: {
          charge_items: [
            ...existing,
            { item_code: code, ...values, enabled: 1 },
          ],
        },
      });
      message.success('已关联医嘱项目');
      close();
      onSaved();
    } catch (e) {
      if (!(e && typeof e === 'object' && 'errorFields' in e))
        fail(errorMessage(e));
    } finally {
      working(false);
      ref.current = false;
    }
  }
  return (
    <>
      <Button icon={<LinkOutlined />} size="small" onClick={() => show(true)}>
        关联医嘱项目
      </Button>
      {open && (
        <Modal
          title="关联医嘱项目"
          open
          closable={!busy}
          mask={{ closable: false }}
          keyboard={!busy}
          onCancel={close}
          footer={
            <Space>
              <Button disabled={busy} onClick={close}>
                取消
              </Button>
              {ready && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    review(undefined);
                    fail('');
                  }}
                >
                  返回修改
                </Button>
              )}
              <Button type="primary" loading={busy} onClick={submit}>
                {ready ? '确认关联' : '核对关联'}
              </Button>
            </Space>
          }
        >
          <div className={s.stack}>
            <Alert
              showIcon
              type="info"
              title={[label, code, unit && labelFor(unit)]
                .filter(Boolean)
                .join(' · ')}
              description="新增一条启用的收费明细，已有明细保留。已冻结的临床医嘱不变。"
            />
            {error && <Alert type="error" showIcon title={error} />}
            <div hidden={!!ready}>
              <ProForm<Values>
                disabled={busy}
                form={form}
                submitter={false}
                initialValues={{
                  default_qty: 1,
                  quantity_mode: 'Fixed',
                  requirement: 'Required',
                }}
              >
                <ProFormSelect
                  name="order"
                  label="医嘱项目"
                  showSearch
                  placeholder="搜索医嘱项目名称或编码"
                  rules={required}
                  request={async ({ keyWords }) =>
                    (
                      await getOrderItems({
                        keyword: keyWords,
                        disabled: 0,
                        pageSize: 30,
                      })
                    ).data.map((r) => ({
                      label: [r.item_name, r.name].filter(Boolean).join(' · '),
                      value: r.name,
                      disabled:
                        r.use_direct_charges === false || r.can_edit === false,
                    }))
                  }
                />
                <ProFormDigit
                  name="default_qty"
                  label="默认数量"
                  rules={[
                    {
                      type: 'number',
                      required: true,
                      min: 0.000001,
                      message: '请填写正数',
                    },
                  ]}
                />
                <ProFormSelect
                  name="quantity_mode"
                  label="计费数量"
                  rules={required}
                  options={[
                    { label: '固定数量', value: 'Fixed' },
                    { label: '按实际数量', value: 'Actual' },
                  ]}
                />
                <ProFormSelect
                  name="requirement"
                  label="收费要求"
                  rules={required}
                  options={[
                    { label: '必选', value: 'Required' },
                    { label: '可选', value: 'Optional' },
                  ]}
                />
              </ProForm>
            </div>
            {ready && (
              <Descriptions
                column={1}
                bordered
                size="small"
                items={[
                  {
                    key: 'order',
                    label: '医嘱项目',
                    children: [
                      ready.context.item.item_name,
                      ready.values.order,
                    ].join(' · '),
                  },
                  {
                    key: 'quantity',
                    label: '计费规则',
                    children: [
                      ready.values.requirement === 'Required' ? '必选' : '可选',
                      ready.values.quantity_mode === 'Actual'
                        ? '按实际数量'
                        : '固定数量',
                      String(ready.values.default_qty) +
                        (unit ? labelFor(unit) : ''),
                    ].join(' · '),
                  },
                  {
                    key: 'total',
                    label: '收费明细',
                    children: `${ready.context.charge_items.length} 项 → ${ready.context.charge_items.length + 1} 项`,
                  },
                ]}
              />
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
