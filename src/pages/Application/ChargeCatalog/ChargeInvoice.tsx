import { AccountBookOutlined, ProfileOutlined } from '@ant-design/icons';
import {
  ProDescriptions,
  ProForm,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Checkbox,
  Drawer,
  InputNumber,
  Modal,
  Space,
  Spin,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { DataSection, dataStyles } from '../DataWorkspace';
import { ClinicalRows } from '../PatientIntake/ClinicalRows';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import ChargeQueue, { type Receipt } from './ChargeQueue';
import { chargeReadError, chargeRetryNotice } from './chargeRetry';
import {
  chargeProgressText,
  type ExecutionChargeRow,
  settlementStates,
} from './executionChargeService';
import { errorMessage } from './feedback';
import { BusinessLabel, type Pricing, PricingBasis } from './PricingBasis';
import SettlementPanel from './SettlementPanel';
import { get, post, searchPriceOptions } from './service';

type BillingLine = {
  key: string;
  item_code: string;
  uom: string;
  default_qty: string;
  requirement: 'Required' | 'Optional';
  quantity_mode: 'Fixed' | 'Actual';
};
type Selection = { session: string; price_list: string };
type Preview = Pricing & {
  rows: {
    rehab_charge_line: string;
    rehab_charge_price?: string;
    item_code: string;
    uom: string;
    qty: string;
    rate: number;
    currency: string;
  }[];
  confirmation: string;
};

export default function ChargeInvoice({
  initialSettlement,
}: {
  initialSettlement?: ExecutionChargeRow['settlement'];
} = {}) {
  const [target, setTarget] = useState<ExecutionChargeRow | 'manual'>();
  const [receipt, setReceipt] = useState<Receipt>();
  const review = (session: string) => {
    setTarget(undefined);
    setReceipt({
      reviewSession: session,
      message:
        '上次办理结果待核对。请按治疗记录核实收费单和关联凭证，未确认前请勿重复办理。',
    });
  };
  const row = target === 'manual' ? undefined : target;
  return (
    <>
      <ChargeQueue
        onOpen={setTarget}
        receipt={receipt}
        initialSettlement={initialSettlement}
      />
      <Drawer
        title={target === 'manual' ? '按治疗记录收费' : '执行收费核对'}
        open={Boolean(target)}
        onClose={() => setTarget(undefined)}
        size="min(900px, 100vw)"
        destroyOnHidden
      >
        {row && (
          <Space
            orientation="vertical"
            size="middle"
            style={{ width: '100%', marginBottom: 20 }}
          >
            <PatientIdentity name={row.patient_name} session={row.name}>
              <span>{row.therapy_type}</span>
            </PatientIdentity>
            <DataSection title="治疗记录" icon={<ProfileOutlined />}>
              <ProDescriptions
                dataSource={row}
                size="small"
                column={{ xs: 1, sm: 2 }}
                columns={[
                  { title: '机构', dataIndex: 'company' },
                  { title: '执行人', dataIndex: 'practitioner_name' },
                  {
                    title: '实际治疗时间',
                    render: () =>
                      `${row.start_date} ${row.start_time?.split('.')[0] || ''}`,
                  },
                  {
                    title: '实际时长',
                    render: () => (row.duration ? `${row.duration} 分钟` : '—'),
                  },
                  { title: '康复医嘱', dataIndex: 'rehab_order' },
                  { title: '收费状态', render: () => chargeProgressText(row) },
                  ...(row.invoice
                    ? [{ title: '费用单据', dataIndex: 'invoice' }]
                    : []),
                  ...(!row.settlement
                    ? []
                    : [
                        {
                          title: '结算状态',
                          render: () =>
                            row.settlement &&
                            settlementStates[row.settlement].text,
                        },
                      ]),
                ]}
              />
            </DataSection>
            {row.reason && <Alert type="warning" showIcon title={row.reason} />}
          </Space>
        )}
        {row?.invoice && row.state !== 'Conflict' && (
          <SettlementPanel
            key={row.invoice}
            name={row.invoice}
            session={row.name}
            source={row}
            onReview={review}
            onComplete={(message, action) => {
              setReceipt({ message, withdrawn: action === 'withdraw' });
              setTarget(undefined);
            }}
          />
        )}
        {(target === 'manual' || row?.can_review) && (
          <ChargeInvoiceEditor
            key={row?.name || 'manual'}
            session={row?.name}
            record={row}
            onReview={review}
            onSaved={(name) => {
              setReceipt({
                message: `已生成收费草稿 ${name}，请在详情中核对单据。`,
                draft: name,
              });
              setTarget(undefined);
            }}
          />
        )}
      </Drawer>
    </>
  );
}

function ChargeInvoiceEditor({
  session,
  record,
  onReview,
  onSaved,
}: {
  session?: string;
  record?: ExecutionChargeRow;
  onReview: (session: string) => void;
  onSaved: (name: string) => void;
}) {
  const [form] = ProForm.useForm<Selection>();
  const [source, setSource] = useState<Selection>();
  const [lines, setLines] = useState<BillingLine[]>([]);
  const [chosen, setChosen] = useState<Record<string, number | null>>({});
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [loadingLines, setLoadingLines] = useState(Boolean(session));
  const [loadedLines, setLoadedLines] = useState(false);
  const creating = useRef(false);
  const draftRequest = useRef<Record<string, unknown>>(undefined);
  useEffect(() => {
    if (!session) return;
    let active = true;
    setError(undefined);
    setLoadingLines(true);
    get<{ lines: BillingLine[] }>('charge_billing', 'get_session_lines', {
      session,
    })
      .then((result) => {
        if (!active) return;
        setLines(result.lines);
        setLoadedLines(true);
      })
      .catch((reason) => {
        if (active) setError(chargeReadError(reason));
      })
      .finally(() => {
        if (active) setLoadingLines(false);
      });
    return () => {
      active = false;
    };
  }, [session, revision]);
  const update = (key: string, quantity: number | null | undefined) => {
    setChosen((old) => {
      const next = { ...old };
      if (quantity === undefined) delete next[key];
      else next[key] = quantity;
      return next;
    });
  };
  return (
    <Space orientation="vertical" size="large" style={{ width: '100%' }}>
      {error && (
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            session && !loadedLines ? (
              <Button
                size="small"
                onClick={() => setRevision((value) => value + 1)}
              >
                重新查询
              </Button>
            ) : undefined
          }
        />
      )}
      <DataSection title="计价依据" icon={<AccountBookOutlined />}>
        <ProForm<Selection>
          form={form}
          scrollToFirstError={{ block: 'center', focus: true }}
          onFinish={async (value) => {
            setError(undefined);
            setSource(undefined);
            try {
              const result = await get<{ lines: BillingLine[] }>(
                'charge_billing',
                'get_session_lines',
                { session: value.session.trim() },
              );
              setSource({ ...value, session: value.session.trim() });
              setLines(result.lines);
              setChosen({});
              return true;
            } catch (reason) {
              setError(chargeReadError(reason));
              return false;
            }
          }}
          submitter={
            session
              ? false
              : {
                  searchConfig: { submitText: '读取收费明细' },
                  render: (_, buttons) => [buttons[1]],
                }
          }
        >
          <div className={dataStyles.fields}>
            {!session && (
              <ProFormText
                name="session"
                label="已提交的治疗记录编号"
                rules={[{ required: true, whitespace: true }]}
                fieldProps={{ maxLength: 140 }}
              />
            )}
            <ProFormSelect
              name="price_list"
              label="销售价目表"
              showSearch
              request={({ keyWords }) =>
                searchPriceOptions('price_list', keyWords || '')
              }
              fieldProps={{ filterOption: false, 'aria-label': '销售价目表' }}
              rules={[{ required: true }]}
            />
          </div>
        </ProForm>
      </DataSection>
      {loadingLines && <Spin />}
      {(source || loadedLines) && (
        <ClinicalRows
          rowKey={(line) => line.key}
          rows={lines}
          title="本次收费项目"
          fields={[
            { title: '收费项目', value: (line) => line.item_code },
            {
              title: '计价单位',
              value: (line) => <BusinessLabel code={line.uom} />,
            },
            {
              title: '计费属性',
              value: (row) =>
                row.requirement === 'Required' ? (
                  '必选项'
                ) : (
                  <Checkbox
                    checked={Object.hasOwn(chosen, row.key)}
                    onChange={(event) =>
                      update(
                        row.key,
                        event.target.checked
                          ? row.quantity_mode === 'Fixed'
                            ? Number(row.default_qty)
                            : null
                          : undefined,
                      )
                    }
                  >
                    本次使用
                  </Checkbox>
                ),
            },
            {
              title: '计费数量',
              numeric: true,
              value: (row) =>
                row.quantity_mode === 'Fixed' ? (
                  row.default_qty
                ) : (
                  <InputNumber
                    aria-label={`${row.item_code}实际数量`}
                    min={0.000001}
                    disabled={
                      row.requirement === 'Optional' &&
                      !Object.hasOwn(chosen, row.key)
                    }
                    value={chosen[row.key] ?? null}
                    onChange={(value) => update(row.key, value)}
                  />
                ),
            },
          ]}
          action={
            <Button
              type="primary"
              loading={busy}
              onClick={async () => {
                let selection = source;
                if (session) {
                  try {
                    const { price_list } = await form.validateFields();
                    selection = { session, price_list };
                  } catch {
                    return;
                  }
                }
                if (!selection) return;
                setError(undefined);
                setBusy(true);
                try {
                  setPreview(
                    await post<Preview>('charge_billing', 'preview_session', {
                      ...selection,
                      ...(session ? { execution_queue: true } : {}),
                      selections: chosen,
                    }),
                  );
                  setSource(selection);
                } catch (reason) {
                  setError(chargeReadError(reason));
                } finally {
                  setBusy(false);
                }
              }}
            >
              预览收费
            </Button>
          }
        />
      )}
      <Modal
        title="确认生成收费草稿"
        open={Boolean(preview)}
        width="min(800px, 100vw)"
        confirmLoading={busy}
        onCancel={() => {
          if (busy || creating.current) return;
          if (recovery && source) onReview(source.session);
          else setPreview(undefined);
        }}
        okText={recovery ? '按原请求重试' : '生成收费草稿'}
        cancelText={recovery ? '核对收费记录' : '返回'}
        onOk={async () => {
          if (!source || !preview || busy || creating.current) return;
          creating.current = true;
          setBusy(true);
          setError(undefined);
          try {
            draftRequest.current ??= {
              ...source,
              ...(session ? { execution_queue: true } : {}),
              selections: chosen,
              confirmation: preview.confirmation,
              request_id: crypto.randomUUID(),
            };
            const result = await post<{ name: string }>(
              'charge_billing',
              'create_session_invoice',
              draftRequest.current,
            );
            if (typeof result?.name !== 'string' || !result.name.trim())
              throw new Error('Incomplete invoice receipt');
            draftRequest.current = undefined;
            setSource(undefined);
            setPreview(undefined);
            onSaved(result.name);
          } catch (reason) {
            const notice = chargeRetryNotice(reason);
            if (notice && draftRequest.current) {
              setRecovery(notice);
              return;
            }
            draftRequest.current = undefined;
            setRecovery(undefined);
            setError(errorMessage(reason));
            setPreview(undefined);
          } finally {
            creating.current = false;
            setBusy(false);
          }
        }}
      >
        {recovery && <Alert type="warning" showIcon title={recovery} />}
        {source && record && source.session === record.name && (
          <PatientIdentity
            name={record.patient_name}
            session={record.name}
            spaced
          >
            <span>{record.therapy_type}</span>
          </PatientIdentity>
        )}
        {source && (
          <DataSection title="草稿计价依据" icon={<AccountBookOutlined />}>
            <ProDescriptions
              size="small"
              column={{ xs: 1, sm: 2 }}
              dataSource={source}
              columns={[
                { title: '治疗记录', dataIndex: 'session' },
                {
                  title: '销售价目表',
                  dataIndex: 'price_list',
                  render: () => <BusinessLabel code={source.price_list} />,
                },
              ]}
            />
          </DataSection>
        )}
        <ClinicalRows
          title="确认收费明细"
          rowKey={(line) => line.rehab_charge_line}
          rows={preview?.rows || []}
          fields={[
            { title: '收费项目', value: (line) => line.item_code },
            {
              title: '数量',
              numeric: true,
              value: (line) => (
                <>
                  {line.qty} <BusinessLabel code={line.uom} />
                </>
              ),
            },
            {
              title: '价格来源',
              value: (line) => (
                <PricingBasis
                  pricing={preview}
                  reference={line.rehab_charge_price}
                  list={source?.price_list}
                />
              ),
            },
            {
              title: '目录单价',
              numeric: true,
              value: (line) => (
                <strong>
                  {line.rate} {line.currency}
                </strong>
              ),
            },
          ]}
        />
      </Modal>
    </Space>
  );
}
