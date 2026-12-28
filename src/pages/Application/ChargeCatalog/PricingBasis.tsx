import { Typography } from 'antd';

export type Pricing = {
  price_periods?: Record<string, { valid_from?: string; valid_upto?: string }>;
  pricing_date?: string;
};

export function labelFor(code?: string) {
  return code === 'Standard Selling'
    ? '标准销售'
    : code === 'Nos'
      ? '个'
      : code || '—';
}

export function BusinessLabel({ code }: { code?: string }) {
  const label = labelFor(code);
  return code && label !== code ? (
    <span title={code}>{label}</span>
  ) : (
    <>{label}</>
  );
}

export function PricingBasis({
  pricing,
  reference,
  list,
  history = false,
}: {
  pricing?: Pricing;
  reference?: string;
  list?: string;
  history?: boolean;
}) {
  const period = reference && pricing?.price_periods?.[reference];
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      <div>
        <BusinessLabel code={list} />
        {pricing?.pricing_date && ' · 治疗日 ' + pricing.pricing_date}
      </div>
      {period ? (
        <div>
          {history ? '当前目录有效期' : '价格有效期'}{' '}
          {period.valid_from || '不限'} 至 {period.valid_upto || '长期'}
        </div>
      ) : (
        <div>暂无可见的价格有效期</div>
      )}
      {reference && (
        <Typography.Text type="secondary">价格编号 {reference}</Typography.Text>
      )}
    </div>
  );
}
