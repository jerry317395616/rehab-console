import {
  ProCard,
  ProFormDigit,
  ProFormSelect,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import { Link } from '@umijs/max';
import {
  Alert,
  Button,
  Descriptions,
  Empty,
  Form,
  Input,
  Segmented,
  Space,
  Spin,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import s from './ChargeCatalog.module.css';
import { errorMessage } from './feedback';
import { labelFor } from './PricingBasis';
import { type ChargeItem, get, searchPriceOptions } from './service';

export const codes = [
  ['rehab_national_code', '国家医疗服务价格项目编码'],
  ['rehab_local_code', '地方医疗服务价格项目编码'],
  ['rehab_his_code', 'HIS 项目编码'],
  ['rehab_insurance_code', '医保目录编码'],
  ['rehab_policy_title', '价格政策文件名称'],
  ['rehab_policy_number', '价格政策文号'],
];
export const periods: Record<string, string> = {
  active: '正常生效',
  expiring: '即将到期',
  future: '尚未生效',
  expired: '已过期',
  missing: '未定价',
  unit: '单位不符',
  gap: '有效期断档',
  conflict: '价格有效期冲突',
};
export const periodColors: Record<string, string> = {
  active: 'success',
  expiring: 'warning',
  future: 'processing',
  expired: 'default',
  missing: 'error',
  unit: 'error',
  gap: 'error',
  conflict: 'error',
};
export type Scope = {
  priceList?: string;
  onDate?: string;
  orderRoute?: string;
  therapyRoute?: string;
};
export type ReviewRow = {
  index: number;
  error?: string;
  code?: string;
  label?: string;
  group?: string;
  unit?: string;
  price_list?: string;
  currency?: string;
  rate?: string;
  old_rate?: string;
  start?: string;
  end?: string;
  difference?: string[];
};
export type Preview = { token: string; count: number; rows: ReviewRow[] };
export type Impact = { counts: Record<string, number>; blocked: boolean };
export function ImpactPanel({
  value,
  record,
}: {
  value: Impact;
  record?: ChargeItem;
}) {
  const labels: Record<string, string> = {
    orders: '未完成医嘱',
    pending: '已执行待收费',
    drafts: '收费草稿',
    history: '历史收费单',
  };
  return (
    <div className={s.stack}>
      <Descriptions
        size="small"
        bordered
        column={2}
        items={[
          {
            key: 'order',
            label: '关联医嘱项目',
            children: record?.order_count ?? '—',
          },
          {
            key: 'therapy',
            label: '关联治疗项目',
            children: record?.therapy_count ?? '—',
          },
          ...Object.entries(labels).map(([key, label]) => ({
            key,
            label,
            children: value.counts[key] ?? '—',
          })),
        ]}
      />
      <Alert
        showIcon
        type={value.blocked ? 'error' : 'warning'}
        title={
          value.blocked
            ? '存在待收费记录或草稿，处理后方可停用'
            : '停用将影响后续开单和收费'
        }
        description="统计限于授权范围，历史收费单保留。请核对尚未执行完的医嘱。"
      />
    </div>
  );
}
export function InitialPrice({
  priced,
  unit,
  canPrice,
  disabled,
}: {
  priced: boolean;
  unit?: string;
  canPrice: boolean;
  disabled: boolean;
}) {
  return (
    <ProCard className={s.formSection} title="首次定价">
      <Form.Item name="set_price" label="定价方式">
        <Segmented
          options={[
            { label: '稍后定价', value: 'later' },
            {
              label: '现在定价',
              value: 'now',
              disabled: !canPrice || disabled,
            },
          ]}
        />
      </Form.Item>
      {priced ? (
        <div className={s.formGrid}>
          <ProFormSelect
            showSearch
            name="price_list"
            label="销售价目表"
            rules={[{ required: true }]}
            request={({ keyWords }) =>
              searchPriceOptions('price_list', keyWords)
            }
          />
          <ProFormDigit
            name="price_list_rate"
            label={`单价 / ${labelFor(unit)}`}
            min={0}
            rules={[{ required: true, message: '请明确填写价格' }]}
          />
          <Form.Item
            name="valid_from"
            label="生效日期"
            rules={[{ required: true }]}
          >
            <Input type="date" />
          </Form.Item>
          <Form.Item name="valid_upto" label="截止日期（可选）">
            <Input type="date" />
          </Form.Item>
          <ProFormTextArea
            name="note"
            label="价格依据或说明"
            fieldProps={{ maxLength: 2000, rows: 2 }}
            formItemProps={{ className: s.wide }}
          />
        </div>
      ) : (
        <Alert
          showIcon
          type="info"
          title={
            disabled
              ? '当前项目为停用状态'
              : !canPrice
                ? '当前账号没有首次定价所需权限'
                : '保存后标记为待定价'
          }
          description="未定价的项目无法直接收费，后续可在价格记录中补充。"
        />
      )}
    </ProCard>
  );
}
export function Review({
  row,
  values,
}: {
  row: ReviewRow;
  values: Record<string, unknown>;
}) {
  const fields: Record<string, unknown> = {
    收费项目: row.label,
    收费编码: '保存后自动生成',
    项目分组: row.group,
    计价单位: row.unit && labelFor(row.unit),
    状态: values.disabled ? '停用' : '启用',
    销售价目表: row.price_list && labelFor(row.price_list),
    价格: row.rate != null ? `${row.rate} ${row.currency}` : '待定价',
    有效期: row.start && `${row.start} 至 ${row.end || '长期'}`,
    价格依据: values.note,
    项目说明: values.description,
    ...Object.fromEntries(codes.map(([key, title]) => [title, values[key]])),
  };
  return (
    <div className={s.stack}>
      <Alert
        showIcon
        type={row.rate != null ? 'success' : 'info'}
        title={
          row.rate != null
            ? '将同时保存收费项目与首条价格'
            : '仅创建收费项目，稍后补充价格'
        }
        description="保存后还需在医嘱项目中核对收费关联。"
      />
      <Descriptions
        bordered
        size="small"
        column={{ xs: 1, sm: 2 }}
        items={Object.entries(fields)
          .filter(([, v]) => v != null && v !== '')
          .map(([label, v]) => ({ key: label, label, children: String(v) }))}
      />
    </div>
  );
}
export function useOverview(
  code: string | undefined,
  scope: Scope,
  revision: number,
) {
  const [result, set] = useState<{
    key: string;
    value?: ChargeItem;
    error?: string;
  }>();
  const { priceList, onDate } = scope;
  const key = JSON.stringify([code, priceList, onDate, revision]);
  useEffect(() => {
    if (!code) return;
    let live = true;
    get<ChargeItem>('charge_workspace', 'overview', {
      item_code: code,
      price_list: priceList,
      on_date: onDate,
    })
      .then((value) => {
        if (live) set({ key, value });
      })
      .catch((e) => {
        if (live) set({ key, error: errorMessage(e) });
      });
    return () => {
      live = false;
    };
  }, [code, key, priceList, onDate]);
  return result?.key === key ? result : { value: undefined, error: undefined };
}
export function Summary({
  record,
  scope,
  go,
}: {
  record: ChargeItem;
  scope: Scope;
  go: (s: string) => void;
}) {
  const price = record.price;
  return (
    <div className={s.stack}>
      <div className={s.summary}>
        <div>
          <small>核价条件</small>
          <strong>
            {scope.priceList ? labelFor(scope.priceList) : '未选价目表'}
          </strong>
          <small>{scope.onDate || '医院当天'}</small>
        </div>
        <div>
          <small>目录单价</small>
          <strong>
            {price?.amount != null
              ? `${price.amount} ${price.currency} / ${labelFor(price.uom)}`
              : '—'}
          </strong>
          {price?.period && (
            <Tag color={periodColors[price.period]}>
              {periods[price.period]}
            </Tag>
          )}
        </div>
        <div>
          <small>关联医嘱</small>
          <strong>{record.order_count ?? '—'}</strong>
        </div>
        <div>
          <small>关联治疗</small>
          <strong>{record.therapy_count ?? '—'}</strong>
        </div>
      </div>
      {price?.next_start && (
        <Alert title={`下一期价格将于 ${price.next_start} 生效`} type="info" />
      )}
      {price?.last_end && (
        <Alert title={`上一期价格已于 ${price.last_end} 截止`} type="info" />
      )}
      {price?.valid_upto && (
        <Typography.Text type="secondary">
          当前价格截止日期　{price.valid_upto}
        </Typography.Text>
      )}
      <Space wrap>
        {[...(record.issues || []), ...(record.tips || [])].map((t) => (
          <Button
            key={t}
            size="small"
            type="link"
            danger={record.issues?.includes(t)}
            onClick={() =>
              go(
                /医嘱|数量/.test(t)
                  ? 'orders'
                  : t.includes('治疗')
                    ? 'therapies'
                    : t.includes('停用')
                      ? 'basic'
                      : 'prices',
              )
            }
          >
            {t} ›
          </Button>
        ))}
      </Space>
    </div>
  );
}
export function Relations({
  row,
  therapy,
  scope,
}: {
  row?: ChargeItem;
  therapy?: boolean;
  scope: Scope;
}) {
  const route = therapy ? scope.therapyRoute : scope.orderRoute;
  const data = therapy ? row?.therapies : row?.orders;
  return (
    <div className={s.stack}>
      <div className={s.line}>
        <Typography.Text type="secondary">
          仅显示可见关联，数量按启用且有效的项目去重。
        </Typography.Text>
        {route && (
          <Link to={route} target="_blank" rel="noopener noreferrer">
            {therapy ? '治疗项目管理' : '医嘱项目管理'}
          </Link>
        )}
      </div>
      {!row ? (
        <Spin />
      ) : !data ? (
        <Alert
          title="当前账号无法核对完整的关联字段，请联系管理员。"
          type="info"
        />
      ) : therapy ? (
        <ProTable
          search={false}
          options={false}
          toolBarRender={false}
          cardProps={false}
          size="small"
          scroll={{ x: 550 }}
          dataSource={row.therapies}
          rowKey={(r, i) => r.name + r.order + i}
          columns={[
            { title: '治疗项目', dataIndex: 'label' },
            { title: '治疗编码', dataIndex: 'code' },
            { title: '医嘱来源', dataIndex: 'order' },
            {
              title: '状态',
              render: (_, r) => (
                <Tag color={r.active ? 'success' : 'default'}>
                  {r.active ? '有效' : '未生效'}
                </Tag>
              ),
            },
          ]}
        />
      ) : (
        <ProTable
          search={false}
          options={false}
          toolBarRender={false}
          cardProps={false}
          size="small"
          scroll={{ x: 590 }}
          dataSource={row.orders}
          rowKey={(r, i) => r.name + String(i)}
          columns={[
            {
              title: '医嘱项目',
              render: (_, r) => (
                <>
                  {r.label || r.name}
                  <br />
                  <small>{r.name}</small>
                </>
              ),
            },
            { title: '来源', render: (_, r) => r.scheme || '直接关联' },
            {
              title: '数量',
              render: (_, r) => `${r.default_qty} ${labelFor(r.uom)}`,
            },
            {
              title: '数量规则',
              render: (_, r) =>
                `${r.requirement === 'Optional' ? '可选' : '必选'} · ${r.quantity_mode === 'Actual' ? '按实际' : '固定'}`,
            },
            {
              title: '状态',
              render: (_, r) => (
                <Tag color={r.active ? 'success' : 'default'}>
                  {r.active ? '有效' : '未生效'}
                </Tag>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
export function History({ code }: { code: string }) {
  const [rows, update] =
    useState<
      {
        creation: string;
        owner: string;
        source: string;
        action: string;
        detail?: string;
      }[]
    >();
  const [error, set] = useState('');
  useEffect(() => {
    let live = true;
    get<typeof rows>('charge_workspace', 'history', { item_code: code })
      .then((value) => {
        if (live) update(value);
      })
      .catch((e) => {
        if (live) set(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [code]);
  return error ? (
    <Alert type="error" title={error} />
  ) : !rows ? (
    <Spin />
  ) : !rows.length ? (
    <Empty />
  ) : (
    <div className={s.stack}>
      <Typography.Text type="secondary">
        最近 100 条可见的收费目录与价格操作
      </Typography.Text>
      <Timeline
        items={rows.map((r) => ({
          content: (
            <>
              <b>{r.action}</b>　{r.source}
              <div>{r.detail}</div>
              <Typography.Text type="secondary">
                {r.creation.slice(0, 16)} · {r.owner}
              </Typography.Text>
            </>
          ),
        }))}
      />
    </div>
  );
}
