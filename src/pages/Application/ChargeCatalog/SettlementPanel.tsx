import { WalletOutlined } from '@ant-design/icons';
import {
  ModalForm,
  ProDescriptions,
  ProFormDatePicker,
  ProFormDependency,
  ProFormDigit,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
  StatisticCard,
} from '@ant-design/pro-components';
import { Alert, Button, ConfigProvider, Space, Spin } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { DataSection, dataStyles } from '../DataWorkspace';
import { ClinicalRows } from '../PatientIntake/ClinicalRows';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import styles from './ChargeQueue.module.css';
import { chargeReadError, chargeRetryNotice } from './chargeRetry';
import type { ExecutionChargeRow } from './executionChargeService';
import { errorMessage } from './feedback';
import {
  BusinessLabel,
  labelFor,
  type Pricing,
  PricingBasis,
} from './PricingBasis';
import { get, post } from './service';

type SettlementAction =
  | 'submit'
  | 'withdraw'
  | 'receive'
  | 'credit'
  | 'refund'
  | 'offset';
type SettlementLine = {
  name: string;
  item_code: string;
  item_name?: string;
  qty: string;
  uom: string;
  rate: string;
  amount: string;
  price_reference?: string;
  available_return_qty: string;
};
type SettlementDetail = Pricing & {
  invoice: {
    name: string;
    customer: string;
    currency: string;
    balance_currency: string;
    selling_price_list: string;
    posting_date: string;
    total: string;
    outstanding: string;
    received: string;
    refunded: string;
    refundable: string;
    credited: string;
    docstatus: number;
    version: string;
  };
  items: SettlementLine[];
  actions: SettlementAction[];
  modes: { value: string; label: string; needs_reference: boolean }[];
  payments: {
    name: string;
    kind: 'Receive' | 'Pay';
    date: string;
    amount: string;
  }[];
  credits: { name: string; date: string; amount: string }[];
  refund_sources: { value: string; label: string; maximum: string }[];
  offset_sources: { value: string; label: string }[];
  history: {
    id: string;
    actor: string;
    action: SettlementAction | 'draft';
    at: string;
    reason: string;
    reference: string;
  }[];
  today: string;
};
type OperationValues = {
  reason?: string;
  mode?: string;
  payment_date?: string;
  reference?: string;
  amount?: number;
  credit_note?: string;
  quantities?: Record<string, number | undefined>;
};

type CreditPreview = { amount: string; currency: string; confirmation: string };

const actionText = {
  draft: '生成收费草稿',
  submit: '提交收费单',
  withdraw: '撤回草稿',
  receive: '登记收款',
  credit: '确认退费',
  refund: '登记退款',
  offset: '核销贷项',
} as const;
const effectText: Record<SettlementAction, string> = {
  submit: '确认后提交这张收费单并形成应收。',
  withdraw: '确认后撤回草稿，该治疗记录回到待收费列表。',
  receive: '按已实际收到的金额提交收款凭证。',
  credit:
    '按原收费明细生成并提交贷项通知单。实际付出退款后，还需登记退款凭证。',
  refund: '按已实际付出的金额提交退款凭证。',
  offset: '用所选贷项抵扣本单未收金额，抵扣后的余额用于后续收款或退款。',
};

export default function SettlementPanel({
  name,
  session,
  source,
  onComplete,
  onReview,
}: {
  name: string;
  session: string;
  source?: Pick<ExecutionChargeRow, 'name' | 'patient_name' | 'therapy_type'>;
  onComplete: (message: string, action: SettlementAction) => void;
  onReview?: (session: string) => void;
}) {
  const [detail, setDetail] = useState<SettlementDetail>();
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<SettlementAction>();
  const [creditPreview, setCreditPreview] = useState<CreditPreview>();
  const [operationError, setOperationError] = useState<string>();
  const [revision, setRevision] = useState(0);
  const retry = useRef<Record<string, unknown>>(undefined);
  const [recovery, setRecovery] = useState<string>();
  const [posting, setPosting] = useState(false);
  const warning = useRef<HTMLDivElement>(null);
  const sending = useRef(false);
  const previewRevision = useRef(0);
  const pendingPreview = useRef<number | undefined>(undefined);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    if (recovery && !posting)
      warning.current?.scrollIntoView({ block: 'nearest' });
  }, [recovery, posting]);

  function resetPreview() {
    previewRevision.current += 1;
    pendingPreview.current = undefined;
    setPreviewLoading(false);
    setCreditPreview(undefined);
    setOperationError(undefined);
  }

  useEffect(() => {
    let active = true;
    setDetail(undefined);
    setError(undefined);
    setSelected(undefined);
    setRecovery(undefined);
    retry.current = undefined;
    get<SettlementDetail>('execution_settlement', 'detail', { name, session })
      .then((value) => {
        if (active) setDetail(value);
      })
      .catch((failure) => {
        if (active) setError(chargeReadError(failure));
      });
    return () => {
      active = false;
      previewRevision.current += 1;
    };
  }, [name, session, revision]);

  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        title={error}
        action={
          <Button onClick={() => setRevision((value) => value + 1)}>
            刷新详情
          </Button>
        }
      />
    );
  }
  if (!detail) return <Spin />;

  const { invoice } = detail;
  const payment = selected === 'receive' || selected === 'refund';
  const submitLabel = recovery
    ? '按原请求重试'
    : selected === 'credit' && !creditPreview
      ? '预览退费'
      : selected && actionText[selected];
  const amount =
    selected === 'refund' ? invoice.refundable : invoice.outstanding;
  const refundSource = detail.refund_sources[0];
  const noteOptions =
    selected === 'offset'
      ? detail.offset_sources
      : detail.refund_sources.map((note) => ({
          value: note.value,
          label: `${note.label} · 可退 ${note.maximum} ${invoice.balance_currency}`,
        }));
  const needsOffset =
    Number(invoice.outstanding) > 0 && detail.offset_sources.length > 0;
  const linked = [
    ...detail.payments.map((row) => ({
      ...row,
      kind: row.kind === 'Receive' ? '收款凭证' : '退款凭证',
      currency: invoice.balance_currency,
    })),
    ...detail.credits.map((row) => ({
      ...row,
      kind: '贷项通知单',
      currency: invoice.currency,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <DataSection title="款项与凭证" icon={<WalletOutlined />}>
        <div className={`${dataStyles.amounts} ${styles.totals}`}>
          {[
            {
              label: invoice.docstatus ? '原应收金额' : '草稿金额',
              amount: invoice.total,
              currency: invoice.currency,
            },
            ...(invoice.docstatus === 1
              ? [
                  {
                    label: '已收金额',
                    amount: invoice.received,
                    currency: invoice.balance_currency,
                  },
                  {
                    label: '未收金额',
                    amount: invoice.outstanding,
                    currency: invoice.balance_currency,
                  },
                ]
              : []),
          ].map(({ label, amount, currency }) => (
            <StatisticCard
              key={label}
              size="small"
              data-outstanding={label === '未收金额' && Number(amount) > 0}
              statistic={{
                title: label,
                value: amount,
                formatter: () => amount,
                suffix: currency,
              }}
            />
          ))}
        </div>
        <ProDescriptions
          size="small"
          column={{ xs: 1, sm: 2 }}
          dataSource={invoice}
          columns={[
            { title: '客户', dataIndex: 'customer' },
            { title: '入账日期', dataIndex: 'posting_date' },
            {
              title: '销售价目表',
              dataIndex: 'selling_price_list',
              render: () => <BusinessLabel code={invoice.selling_price_list} />,
            },
            ...(invoice.docstatus === 1
              ? [
                  {
                    title: '已冲减金额',
                    render: () => `${invoice.credited} ${invoice.currency}`,
                  },
                  {
                    title: '已退款',
                    render: () =>
                      `${invoice.refunded} ${invoice.balance_currency}`,
                  },
                  ...(Number(invoice.refundable) > 0
                    ? [
                        {
                          title: '待退款',
                          render: () =>
                            `${invoice.refundable} ${invoice.balance_currency}`,
                        },
                      ]
                    : []),
                ]
              : []),
          ]}
        />
        <Space wrap>
          {detail.actions.map((action) => (
            <Button
              key={action}
              danger={action === 'withdraw'}
              type={
                action === 'submit' || action === 'receive'
                  ? 'primary'
                  : 'default'
              }
              onClick={() => {
                resetPreview();
                setSelected(action);
              }}
            >
              {actionText[action]}
            </Button>
          ))}
          {detail.history.length > 0 && (
            <Button onClick={() => setRevision((value) => value + 1)}>
              刷新详情
            </Button>
          )}
        </Space>
        {needsOffset && (
          <Alert
            type="warning"
            showIcon
            title="当前有可用贷项，请先核销，再办理剩余收款或退款。"
          />
        )}
      </DataSection>
      <ClinicalRows
        rowKey={(row) => row.name}
        title="收费明细"
        rows={detail.items}
        fields={[
          { title: '项目', value: (row) => row.item_name || row.item_code },
          {
            title: '数量',
            numeric: true,
            value: (row) => (
              <>
                {row.qty} <BusinessLabel code={row.uom} />
              </>
            ),
          },
          {
            title: '单价',
            numeric: true,
            value: (row) => `${row.rate} ${invoice.currency}`,
          },
          {
            title: '小计',
            numeric: true,
            value: (row) => (
              <strong>
                {row.amount} {invoice.currency}
              </strong>
            ),
          },
          {
            title: '价格来源',
            value: (row) => (
              <PricingBasis
                history
                pricing={detail}
                reference={row.price_reference}
                list={invoice.selling_price_list}
              />
            ),
          },
        ]}
      />
      {linked.length > 0 && (
        <ClinicalRows
          rowKey={(row) => row.name}
          title="关联凭证"
          rows={linked}
          fields={[
            { title: '凭证编号', value: (row) => row.name },
            { title: '类型', value: (row) => row.kind },
            { title: '入账日期', value: (row) => row.date },
            {
              title: '金额',
              numeric: true,
              value: (row) => (
                <strong>
                  {row.amount} {row.currency}
                </strong>
              ),
            },
          ]}
        />
      )}
      {detail.history.length > 0 && (
        <ClinicalRows
          rowKey={(row) => row.id}
          title="操作记录"
          pageSize={5}
          rows={detail.history}
          fields={[
            { title: '时间', value: (row) => row.at },
            { title: '操作人', value: (row) => row.actor },
            { title: '处理', value: (row) => actionText[row.action] },
            { title: '原因', value: (row) => row.reason },
            { title: '单据', value: (row) => row.reference },
          ]}
        />
      )}
      {selected && (
        <ModalForm<OperationValues>
          key={selected}
          name="execution-settlement"
          title={actionText[selected]}
          open
          width="min(700px, 100vw)"
          scrollToFirstError={{ block: 'center', focus: true }}
          dateFormatter="string"
          initialValues={
            payment
              ? {
                  payment_date: detail.today,
                  amount: Number(
                    selected === 'refund' ? refundSource?.maximum || 0 : amount,
                  ),
                  credit_note:
                    selected === 'refund' ? refundSource?.value : undefined,
                }
              : {
                  credit_note:
                    selected === 'offset'
                      ? detail.offset_sources[0]?.value
                      : undefined,
                }
          }
          modalProps={{ destroyOnHidden: true, mask: { closable: false } }}
          onOpenChange={(open) => {
            if (!open && !sending.current) {
              if (recovery && retry.current) {
                if (onReview) onReview(session);
                else setRevision((value) => value + 1);
              }
              resetPreview();
              setSelected(undefined);
            }
          }}
          onValuesChange={(change) => {
            if (change.quantities) resetPreview();
          }}
          submitter={{
            searchConfig: {
              submitText: submitLabel,
              ...(recovery ? { resetText: '核对收费记录' } : {}),
            },
            resetButtonProps: { disabled: posting },
            submitButtonProps: {
              'aria-label': submitLabel,
              ...(selected === 'credit' && !creditPreview
                ? { loading: previewLoading }
                : {}),
              disabled:
                payment &&
                (!detail.modes.length ||
                  (selected === 'refund' && !refundSource)),
            },
          }}
          onFinish={async (values) => {
            if (sending.current) return false;
            setOperationError(undefined);
            const quantities = Object.fromEntries(
              Object.entries(values.quantities || {}).filter(
                ([, value]) => value,
              ),
            );
            if (selected === 'credit' && Object.keys(quantities).length === 0) {
              setOperationError('请输入至少一项退费数量。');
              return false;
            }
            const bank = detail.modes.find(
              (mode) => mode.value === values.mode,
            );
            if (payment && bank?.needs_reference && !values.reference?.trim()) {
              setOperationError('所选收付款方式需要填写流水号。');
              return false;
            }
            if (selected === 'credit' && !creditPreview) {
              if (pendingPreview.current !== undefined) return false;
              const revision = ++previewRevision.current;
              pendingPreview.current = revision;
              setPreviewLoading(true);
              void post<CreditPreview>(
                'execution_settlement',
                'preview_credit',
                { name, session, version: invoice.version, quantities },
              )
                .then((value) => {
                  if (revision === previewRevision.current)
                    setCreditPreview(value);
                })
                .catch((failure) => {
                  if (revision === previewRevision.current)
                    setOperationError(chargeReadError(failure));
                })
                .finally(() => {
                  if (pendingPreview.current === revision) {
                    pendingPreview.current = undefined;
                    setPreviewLoading(false);
                  }
                });
              return false;
            }
            const data = {
              ...values,
              quantities,
              action: selected,
              name,
              session,
              version: invoice.version,
              confirmation: creditPreview?.confirmation,
            };
            sending.current = true;
            setPosting(true);
            try {
              retry.current ??= { ...data, request_id: crypto.randomUUID() };
              const result = await post<{ document: string }>(
                'execution_settlement',
                'command',
                retry.current,
              );
              if (
                typeof result?.document !== 'string' ||
                !result.document.trim()
              )
                throw new Error('Incomplete settlement receipt');
              retry.current = undefined;
              setRecovery(undefined);
              onComplete(
                `${actionText[selected]}成功 ${result.document}`,
                selected,
              );
              return true;
            } catch (failure) {
              const notice = chargeRetryNotice(failure);
              if (notice && retry.current) {
                setRecovery(notice);
                return false;
              }
              retry.current = undefined;
              setRecovery(undefined);
              setOperationError(errorMessage(failure));
              return false;
            } finally {
              sending.current = false;
              setPosting(false);
            }
          }}
        >
          {source?.name === session && (
            <PatientIdentity
              name={source.patient_name}
              session={session}
              spaced
            >
              <span>{source.therapy_type}</span>
            </PatientIdentity>
          )}
          <DataSection title="办理单据" icon={<WalletOutlined />}>
            <ProDescriptions
              column={{ xs: 1, sm: 2 }}
              size="small"
              dataSource={invoice}
              columns={[
                { title: '收费单', dataIndex: 'name' },
                { title: '客户', dataIndex: 'customer' },
                {
                  title: '收费总额',
                  render: () => `${invoice.total} ${invoice.currency}`,
                },
                {
                  title: selected === 'refund' ? '可退余额' : '尚欠金额',
                  render: () => `${amount} ${invoice.balance_currency}`,
                },
              ]}
            />
            <p
              className={styles.effect}
              data-caution={['credit', 'refund', 'withdraw'].includes(selected)}
            >
              {effectText[selected]}
            </p>
          </DataSection>
          {operationError && (
            <Alert type="error" showIcon title={operationError} />
          )}
          {recovery && (
            <div ref={warning}>
              <Alert type="warning" showIcon title={recovery} />
            </div>
          )}
          {creditPreview && (
            <Alert
              type="info"
              showIcon
              title={`预计冲减 ${creditPreview.amount} ${creditPreview.currency}`}
            />
          )}
          <ConfigProvider componentDisabled={posting || Boolean(recovery)}>
            <DataSection
              title={
                payment
                  ? '收付款资料'
                  : selected === 'credit'
                    ? '退费明细与原因'
                    : '办理资料'
              }
              icon={<WalletOutlined />}
            >
              {(selected === 'refund' || selected === 'offset') && (
                <ProFormSelect
                  name="credit_note"
                  fieldProps={{ 'aria-label': '退款或核销凭证' }}
                  label="退款或核销凭证"
                  options={noteOptions}
                  rules={[{ required: true }]}
                />
              )}
              {payment && (
                <>
                  {!detail.modes.length && (
                    <Alert
                      type="warning"
                      showIcon
                      title="本机构暂无可用的同币种收付款方式。"
                    />
                  )}
                  <div className={dataStyles.fields}>
                    <ProFormSelect
                      name="mode"
                      fieldProps={{ 'aria-label': '收付款方式' }}
                      label="收付款方式"
                      options={detail.modes}
                      rules={[{ required: true }]}
                    />
                    <ProFormDependency name={['credit_note']}>
                      {({ credit_note }) => {
                        const maximum =
                          selected === 'refund'
                            ? Math.min(
                                Number(amount),
                                Number(
                                  detail.refund_sources.find(
                                    (note) => note.value === credit_note,
                                  )?.maximum ?? 0,
                                ),
                              )
                            : Number(amount);
                        return (
                          <ProFormDigit
                            name="amount"
                            fieldProps={{
                              'aria-label': `金额（${invoice.balance_currency}）`,
                            }}
                            label={`金额（${invoice.balance_currency}）`}
                            min={0}
                            max={maximum}
                            dependencies={['credit_note']}
                            extra={`本次最多 ${maximum} ${invoice.balance_currency}`}
                            rules={[
                              {
                                required: true,
                                type: 'number',
                                min: 0.00000001,
                                max: maximum,
                                message:
                                  '请输入大于零且不超过本次可办理余额的金额',
                              },
                            ]}
                          />
                        );
                      }}
                    </ProFormDependency>
                    <ProFormDatePicker
                      name="payment_date"
                      label="实际收付款日"
                      rules={[{ required: true }]}
                    />
                    <ProFormDependency name={['mode']}>
                      {({ mode }) => (
                        <ProFormText
                          name="reference"
                          label="流水号（银行必填）"
                          rules={[
                            {
                              required: !!detail.modes.find(
                                (entry) => entry.value === mode,
                              )?.needs_reference,
                              whitespace: true,
                              message: '请填写该收付款方式的流水号',
                            },
                          ]}
                          fieldProps={{
                            maxLength: 140,
                            'aria-label': '流水号（银行必填）',
                          }}
                        />
                      )}
                    </ProFormDependency>
                  </div>
                </>
              )}
              {selected === 'credit' &&
                detail.items
                  .filter((line) => Number(line.available_return_qty) > 0)
                  .map((line) => (
                    <ProFormDigit
                      key={line.name}
                      name={['quantities', line.name]}
                      label={`${line.item_name || line.item_code}（可退 ${line.available_return_qty} ${labelFor(line.uom)}）`}
                      extra={`原单价 ${line.rate} ${invoice.currency}`}
                      min={0}
                      max={Number(line.available_return_qty)}
                    />
                  ))}
              <ProFormTextArea
                name="reason"
                label="办理原因"
                fieldProps={{ maxLength: 300, 'aria-label': '办理原因' }}
                rules={[
                  {
                    required: ['withdraw', 'credit', 'refund'].includes(
                      selected,
                    ),
                  },
                ]}
              />
            </DataSection>
          </ConfigProvider>
        </ModalForm>
      )}
    </Space>
  );
}
