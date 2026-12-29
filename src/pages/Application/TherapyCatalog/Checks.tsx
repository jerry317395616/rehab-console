import {
  ArrowRightOutlined,
  AuditOutlined,
  DownloadOutlined,
  FileExcelOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { ProTable } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Dropdown,
  Empty,
  Modal,
  Select,
  Space,
  Tag,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { labelFor } from '../ChargeCatalog/PricingBasis';
import { get, searchPriceOptions } from '../ChargeCatalog/service';
import s from './Center.module.css';
import {
  type Charges,
  center,
  change,
  type Draft,
  errorMessage,
  type Impact,
  type Link,
  links,
  type Review,
  type Rights,
  submit,
} from './service';

export function Lookup({
  field,
  value,
  onChange,
  placeholder,
  company = '',
  disabled = false,
}: {
  field: string;
  value?: string;
  onChange: (v?: string) => void;
  placeholder: string;
  company?: string;
  disabled?: boolean;
}) {
  const [keyword, search] = useState(''),
    [open, setOpen] = useState(false),
    [list, setList] = useState<Link[]>([]),
    [loading, setLoading] = useState(false),
    [err, setErr] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setErr('');
    setList([]);
    const t = setTimeout(() => {
      (field === 'price_list'
        ? searchPriceOptions('price_list', keyword)
        : ['room', 'assigned_to'].includes(field)
          ? get<Link[]>('booking_settings', 'search_options', {
              field,
              keyword,
            })
          : links(field, keyword, company)
      )
        .then((rows) => {
          if (active) setList(rows);
        })
        .catch((e) => {
          if (active) setErr(errorMessage(e));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [field, keyword, company, open]);
  return (
    <Select
      aria-label={placeholder}
      allowClear
      disabled={disabled}
      style={{ width: field === 'price_list' ? 176 : 158, maxWidth: '100%' }}
      placeholder={placeholder}
      value={value || undefined}
      onChange={onChange}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) search('');
      }}
      loading={loading}
      options={list}
      showSearch={{ filterOption: false, onSearch: search }}
      notFoundContent={err || (loading ? '加载中…' : '无匹配数据')}
    />
  );
}

export function ChargeLines({
  ids,
  canPreview,
  day,
  book,
  source,
}: {
  ids: string[];
  canPreview?: boolean;
  day?: string;
  book?: string;
  source?: Charges;
}) {
  const [list, setList] = useState(book),
    [date, setDate] = useState(day),
    [result, setResult] = useState<Charges>(),
    [error, setError] = useState('');
  const key = JSON.stringify(ids);
  useEffect(() => {
    let active = true;
    setError('');
    setResult(undefined);
    if (!JSON.parse(key).length) return;
    if (source && list === book && day === date) {
      setResult(source);
      return;
    }
    center<Charges>('quotation', {
      orders: key,
      price_list: list,
      on_date: date,
    })
      .then((r) => {
        if (active) setResult(r);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [list, date, day, book, source, key]);
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h3>收费依据</h3>
        {canPreview && (
          <div className={s.tools}>
            <Lookup
              field="price_list"
              placeholder="选择销售价目表"
              value={list}
              onChange={setList}
            />
            <DatePicker
              aria-label="计价日期"
              allowClear={false}
              value={date ? dayjs(date) : undefined}
              onChange={(d) => setDate(d?.format('YYYY-MM-DD'))}
            />
          </div>
        )}
      </div>
      <span className={s.muted}>
        {list
          ? '按所选价目表和日期显示参考单价，实收由执行记录确定。'
          : '未选择价目表时仅检查价格记录，不推算应收金额。'}
      </span>
      {!ids.length ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="关联医嘱后可核对收费项目"
        />
      ) : error ? (
        <Alert type="error" title={error} />
      ) : !result ? (
        '正在核对收费项目…'
      ) : (
        ids.map((id) => {
          const r = result[id];
          if (!r)
            return (
              <span className={s.muted} key={id}>
                关联医嘱或收费信息不可见
              </span>
            );
          return (
            <div key={id}>
              <Space wrap>
                <b>{r.label}</b>
                {!r.usable && <Tag color="orange">开单不可用</Tag>}
              </Space>
              {r.scheme ? (
                <p>请在收费关联方案中核对适用范围和有效期。</p>
              ) : r.restricted ? (
                <p>部分收费明细超出读取范围</p>
              ) : !r.lines.length ? (
                <div className={s.warn}>未见启用的收费项目</div>
              ) : null}
              {r.lines.map((line) => (
                <div
                  key={line.item_code}
                  className={s.between}
                  style={{ marginTop: 9 }}
                >
                  <span>
                    <Tag
                      color={
                        line.requirement === 'Required' ? 'cyan' : 'default'
                      }
                    >
                      {line.requirement === 'Required' ? '必选' : '可选'}
                    </Tag>
                    {line.label}{' '}
                    <small className={s.muted}>{line.item_code}</small>
                  </span>
                  <span>
                    {line.quantity_mode === 'Actual' ? '据实 · 默认' : '固定'}{' '}
                    {line.default_qty} {line.uom && labelFor(line.uom)}
                  </span>
                  {line.issue ? (
                    <span className={s.warn}>{line.issue}</span>
                  ) : line.price.status === 'priced' ? (
                    <b>
                      {line.price.currency} {line.price.amount} /{' '}
                      {labelFor(line.uom)}
                    </b>
                  ) : (
                    <span className={s.muted}>
                      {line.price_access ? '选择价目表看单价' : '单价不可见'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          );
        })
      )}
    </section>
  );
}

export function Influence({ impact }: { impact: Impact }) {
  return (
    <div className={s.card}>
      <h3>关联业务 · 授权可见范围</h3>
      <Space size={[8, 8]} wrap>
        {Object.entries({
          orders: '相关医嘱',
          plans: '排班计划',
          tasks: '待执行',
          future: '其中未来预约',
          completed: '已完成',
        }).map(([k, v]) => (
          <Tag key={k}>
            {v} {impact[k as keyof Impact] ?? '受限'}
          </Tag>
        ))}
      </Space>
      <span className={s.muted}>
        配置变更不改写历史医嘱、治疗任务或收费快照。已生成的班次需在排班明细中单独核对。
      </span>
    </div>
  );
}
export function ReviewPanel({ review }: { review: Review }) {
  const r = review.rows[0];
  return (
    <div className={s.stack}>
      <Alert
        showIcon
        type={review.token ? 'info' : 'error'}
        title={review.token ? '请核对变更，确认后生效' : '存在不能提交的变更'}
        description={
          r?.error || '核对结果 5 分钟内有效。保存不会自动创建医嘱或收费单。'
        }
      />
      {r?.impact && <Influence impact={r.impact} />}
      {r?.notes?.length ? (
        <Alert
          type="warning"
          showIcon
          title="待核对事项"
          description={r.notes.join(' · ')}
        />
      ) : null}
      {r?.changes?.length ? (
        <div className={s.card}>
          <h3>
            <AuditOutlined /> {r.label} · {r.changes.length} 项变更
          </h3>
          <div>
            {r.changes.map((x) => (
              <div className={s.diff} key={x.label}>
                <span>{x.label}</span>
                <span className={s.muted}>{x.before}</span>
                <ArrowRightOutlined />
                <span>{x.after}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
const modes = {
  create: '批量新增治疗项目',
  link: '追加关联医嘱',
  adjust: '调整时长、科室和场景',
  export: '导出当前筛选结果',
};
type Mode = keyof typeof modes;
export function Exchange({
  rights,
  filters,
  reload,
}: {
  rights: Rights;
  filters: Record<string, unknown>;
  reload: () => void;
}) {
  const [mode, setMode] = useState<Mode>(),
    [draft, setDraft] = useState<Draft>(),
    [review, setReview] = useState<Review>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const guard = useRef(false);
  const { message } = App.useApp();
  const options = (Object.keys(modes) as Mode[])
    .filter((k) =>
      k === 'export'
        ? rights.can_export
        : k === 'create'
          ? rights.can_create
          : rights.can_update,
    )
    .map((k) => ({ key: k, label: modes[k] }));
  if (!options.length) return null;
  async function run(fn: () => Promise<void>) {
    if (guard.current) return;
    guard.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
      message.error(errorMessage(e));
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }
  const download = (k: Mode) =>
    run(async () => {
      const { file } = await change<{ file: string }>('download', {
        mode: k,
        filters: k === 'export' ? filters : undefined,
      });
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(file), (v) => v.charCodeAt(0))], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `${k === 'export' ? '治疗项目目录' : `${modes[k]}模板`}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  return (
    <>
      <Dropdown
        disabled={busy}
        trigger={['click']}
        menu={{
          items: options,
          onClick: ({ key }) => {
            if (key === 'export') {
              void download(key);
              return;
            }
            setReview(undefined);
            setDraft(undefined);
            setError('');
            setMode(key as Mode);
          },
        }}
      >
        <Button icon={<FileExcelOutlined />}>批量操作</Button>
      </Dropdown>
      <Modal
        title={mode && modes[mode]}
        width={820}
        open={!!mode}
        destroyOnHidden
        onCancel={() => {
          if (!busy) setMode(undefined);
        }}
        okText={`确认提交 ${review?.count || 0} 项`}
        okButtonProps={{ disabled: !review?.token }}
        confirmLoading={busy}
        cancelText="取消"
        onOk={() =>
          run(async () => {
            if (!review?.token || !draft) return;
            const r = await submit(draft, review.token);
            message.success(`已保存 ${r.count} 个项目`);
            setMode(undefined);
            reload();
          })
        }
      >
        <div className={s.stack}>
          <Alert
            type="info"
            showIcon
            title="请使用对应模板，每批最多 100 行"
            description={
              mode === 'link'
                ? '填写治疗项目编码、医嘱编码。多个医嘱用逗号分隔，保留原关联。'
                : mode === 'create'
                  ? '名称和时长必填。默认门诊、需要治疗师和预约，分类须已建立。多个场景或医嘱编码用逗号分隔。'
                  : '留空保留原值，科室只追加。场景整组替换，可填门诊、住院、床旁，多项用逗号分隔。'
            }
          />
          <Space wrap>
            <Button
              icon={<DownloadOutlined />}
              disabled={busy}
              onClick={() => mode && download(mode)}
            >
              下载模板
            </Button>
            <Upload
              accept=".xlsx"
              showUploadList={false}
              disabled={busy}
              beforeUpload={(file) => {
                void run(async () => {
                  if (!mode) return;
                  setReview(undefined);
                  setDraft(undefined);
                  if (!/\.xlsx$/i.test(file.name) || file.size > 1048576)
                    throw Error('请选择 1 MB 以内的 .xlsx 文件');
                  const content = await new Promise<string>(
                    (resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () =>
                        resolve(String(reader.result).split(',')[1]);
                      reader.onerror = reject;
                      reader.readAsDataURL(file);
                    },
                  );
                  const { rows } = await change<Draft>('read_file', {
                    mode,
                    file: content,
                  });
                  const data = { mode, rows };
                  setDraft(data);
                  setReview(await change<Review>('preview', data));
                });
                return false;
              }}
            >
              <Button icon={<UploadOutlined />} loading={busy}>
                选择 Excel 并预检
              </Button>
            </Upload>
          </Space>
          {error && <Alert type="error" title={error} />}
          {review && (
            <>
              <Alert
                type={review.token ? 'success' : 'warning'}
                title={
                  review.token
                    ? `已核对 ${review.count} 项，确认后统一保存`
                    : '请修正错误行后重新上传，本批尚未写入'
                }
              />
              <ProTable<Review['rows'][number]>
                rowKey="index"
                search={false}
                options={false}
                toolBarRender={false}
                cardBordered={false}
                size="small"
                dataSource={review.rows}
                pagination={false}
                scroll={{ y: 310 }}
                columns={[
                  { title: '行号', dataIndex: 'index', width: 60 },
                  { title: '项目', dataIndex: 'label', width: 165 },
                  {
                    title: '核对结果',
                    render: (_, r) =>
                      r.error ? (
                        <span className={s.warn}>{r.error}</span>
                      ) : (
                        <>
                          {r.changes?.map((x) => (
                            <div key={x.label}>
                              {x.label}　{x.before} → {x.after}
                            </div>
                          ))}
                          {r.impact && (
                            <span className={s.meta}>
                              医嘱 {r.impact.orders ?? '受限'} · 待执行{' '}
                              {r.impact.tasks ?? '受限'} · 排班计划{' '}
                              {r.impact.plans ?? '受限'}
                            </span>
                          )}
                          <span className={s.warn}>{r.notes?.join(' · ')}</span>
                        </>
                      ),
                  },
                ]}
              />
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
