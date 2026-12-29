import {
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  InfoCircleOutlined,
} from '@ant-design/icons';
import { Alert, Button, Popover, Spin } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from './feedback';
import styles from './OrderDirectory.module.css';
import { labelFor } from './PricingBasis';
import { get, getOrderItem, type OrderItem } from './service';

export function Configuration({ row }: { row: OrderItem }) {
  const missing = row.issues || [];
  const limited = row.unchecked || [];
  if (!row.issues && !row.unchecked)
    return <span className={styles.secondary}>—</span>;
  if (!missing.length && !limited.length)
    return (
      <span className={styles.ready}>
        <CheckCircleOutlined aria-hidden /> 完整
      </span>
    );
  return (
    <Popover
      title="配置检查"
      trigger="click"
      content={
        <div className={styles.reasons}>
          {missing.map((text) => (
            <div key={text} className={styles.problem}>
              {text}
            </div>
          ))}
          {limited.map((text) => (
            <div key={text}>{text}</div>
          ))}
        </div>
      }
    >
      <button
        type="button"
        className={missing.length ? styles.attention : styles.pending}
      >
        {missing.length ? (
          <>
            <ExclamationCircleOutlined aria-hidden /> 待完善
          </>
        ) : (
          <>
            <InfoCircleOutlined aria-hidden /> 待核验
          </>
        )}
      </button>
    </Popover>
  );
}
export type PriceScope = { price_list?: string; on_date?: string };
type PreviewPrice = { status: string; amount?: number; currency?: string };
function ChargeDetails({
  name,
  open,
  scope,
}: {
  name: string;
  open: () => void;
  scope: PriceScope;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getOrderItem>>>();
  const [prices, setPrices] = useState<Record<string, PreviewPrice>>({});
  const [failure, setFailure] = useState('');
  const [priceError, setPriceError] = useState('');
  const [retry, setRetry] = useState(0);
  const { price_list, on_date } = scope;
  useEffect(() => {
    let active = true;
    setFailure('');
    setPriceError('');
    setData(undefined);
    setPrices({});
    getOrderItem(name)
      .then((value) => {
        if (!active) return;
        setData(value);
        if (
          !price_list ||
          !value.can_read_prices ||
          !value.charge_read_fields.includes('item_code')
        )
          return;
        const codes = [
          ...new Set(
            value.charge_items.map((r) => r.item_code).filter(Boolean),
          ),
        ];
        if (!codes.length) return;
        get<Record<string, PreviewPrice>>(
          'charge_price_api',
          'get_item_prices',
          { price_list, on_date, item_codes: JSON.stringify(codes) },
        )
          .then((result) => {
            if (active) setPrices(result);
          })
          .catch((err) => {
            if (active) setPriceError(errorMessage(err));
          });
      })
      .catch((err) => {
        if (active) setFailure(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [name, price_list, on_date, retry]);
  const fields = new Set(data?.charge_read_fields);
  return (
    <div className={styles.preview}>
      {failure ? (
        <Alert
          showIcon
          type="error"
          title={failure}
          action={
            <Button size="small" onClick={() => setRetry(retry + 1)}>
              重试
            </Button>
          }
        />
      ) : !data ? (
        <Spin size="small" />
      ) : !data.use_direct_charges ? (
        '当前项目使用历史方案'
      ) : (
        <>
          {price_list && data.can_read_prices && (
            <small>
              {labelFor(price_list)} · {on_date || '当日有效价格'}
            </small>
          )}
          {priceError && <Alert type="warning" title={priceError} />}
          {data.charge_items.length === 0 && <span>暂无可见的收费明细</span>}
          {data.charge_items.map((r, i) => {
            const price = r.item_code ? prices[r.item_code] : undefined;
            return (
              <div
                className={styles.line}
                key={r.name || r._key || r.item_code || String(i)}
              >
                <strong>
                  {fields.has('item_code')
                    ? r.item_name || r.item_code
                    : '收费明细'}
                </strong>
                {fields.has('enabled') && !r.enabled && <span>已停用</span>}
                <small>
                  {[
                    fields.has('default_qty') && r.default_qty != null
                      ? String(r.default_qty) +
                        (fields.has('uom') && r.uom
                          ? ` ${labelFor(r.uom)}`
                          : '')
                      : '',
                    fields.has('quantity_mode') && r.quantity_mode
                      ? r.quantity_mode === 'Actual'
                        ? '按实际数量'
                        : '固定数量'
                      : '',
                    fields.has('requirement') && r.requirement
                      ? r.requirement === 'Required'
                        ? '必选'
                        : '按实际选用'
                      : '',
                    price?.status === 'priced'
                      ? [price.amount, price.currency].join(' ')
                      : price?.status === 'missing'
                        ? '缺少价格'
                        : price?.status === 'ambiguous'
                          ? '价格冲突'
                          : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
            );
          })}
        </>
      )}
      <Button type="link" size="small" onClick={open}>
        查看完整关联
      </Button>
    </div>
  );
}
export function ChargeCell({
  row,
  canCount,
  scope,
  open,
}: {
  row: OrderItem;
  canCount: boolean;
  scope: PriceScope;
  open: () => void;
}) {
  const count = canCount ? row.charge_count : undefined;
  const legacy =
    row.use_direct_charges === false ||
    (count === null && row.use_direct_charges === undefined);
  const label = legacy
    ? '历史方案'
    : row.charge_first ||
      (count == null
        ? '查看关联'
        : count === 0
          ? '无启用项'
          : `${count} 项启用`);
  const extra =
    row.charge_first && count && count > 1 ? <small>+{count - 1}</small> : null;
  if (!row.charge_first || legacy)
    return (
      <button type="button" className={styles.link} onClick={open}>
        {label}
      </button>
    );
  return (
    <Popover
      trigger="click"
      destroyOnHidden
      title="关联收费项目"
      content={<ChargeDetails name={row.name} scope={scope} open={open} />}
    >
      <button type="button" className={styles.link}>
        <span>{label}</span>
        {extra}
      </button>
    </Popover>
  );
}
