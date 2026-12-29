import { codes } from './ChargeChecks';

const fieldNames: Record<string, string> = {
  ...Object.fromEntries(codes),
  item_code: '收费编码',
  item_name: '收费项目名称',
  stock_uom: '计价单位',
  item_group: '项目分组',
  description: '说明',
  price_list: '销售价目表',
  price_list_rate: '单价',
  valid_from: '生效日期',
  valid_upto: '截止日期',
  note: '价格依据或调价原因',
};

import {
  DownloadOutlined,
  FileExcelOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { ProTable } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Dropdown,
  Modal,
  Select,
  Space,
  Steps,
  Tag,
  Upload,
} from 'antd';
import { useRef, useState } from 'react';
import s from './ChargeCatalog.module.css';
import type { Preview, ReviewRow } from './ChargeChecks';
import { errorMessage } from './feedback';
import { BusinessLabel, labelFor } from './PricingBasis';
import { type ChargeOptions, post } from './service';

const modes = {
  items: '批量新增',
  price: '批量定价',
  adjust: '批量调价',
  codes: '更新编码对照',
};
type Mode = keyof typeof modes;
type Draft = { mode: Mode; rows: Record<string, string>[] };
function read(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
async function download(
  mode: Mode | 'export',
  filters?: Record<string, unknown>,
) {
  const { file } = await post<{ file: string }>('charge_workbook', 'download', {
    mode,
    filters,
  });
  const url = URL.createObjectURL(
    new Blob([Uint8Array.from(atob(file), (v) => v.charCodeAt(0))], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = `${mode === 'export' ? '收费项目目录' : `${modes[mode]}模板`}.xlsx`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export default function ChargeExchange({
  options,
  filters,
  onDone,
}: {
  options: ChargeOptions;
  filters: Record<string, unknown>;
  onDone: () => void;
}) {
  const { message } = App.useApp();
  const [mode, choose] = useState<Mode>();
  const [result, show] = useState<{
    data: Draft;
    preview: Preview;
    file: string;
  }>();
  const [error, fail] = useState('');
  const [busy, set] = useState(false);
  const [confirmed, confirm] = useState(false);
  const ref = useRef(false);
  const allowed: Record<Mode, boolean> = {
    items: options.item.can_create,
    price: options.price.can_read && options.price.can_create,
    adjust:
      options.price.can_read &&
      options.price.can_write &&
      options.price.can_create,
    codes: options.item.can_write,
  };
  const types = (Object.keys(modes) as Mode[]).filter((k) => allowed[k]);
  function reset(k?: Mode) {
    choose(k);
    fail('');
    show(undefined);
    confirm(false);
  }
  async function run(fn: () => Promise<void>, outside = false) {
    if (ref.current) return;
    ref.current = true;
    set(true);
    fail('');
    try {
      await fn();
    } catch (e) {
      if (outside) message.error(errorMessage(e));
      else fail(errorMessage(e));
    } finally {
      ref.current = false;
      set(false);
    }
  }
  const hint = {
    items:
      '名称、分组、计价单位必填。可同时填写销售价目表、单价和生效日期。收费编码自动生成。',
    price: '新增价格按项目基本单位生效。相同价目表的有效期不得重叠。',
    adjust:
      '填写收费编码、价目表、新单价、生效日期和原因。原价保留到生效前一天，不可追溯调价。',
    codes:
      '按收费编码更新对照信息。留空保留原值，含前导零的编码请使用文本格式。',
  };
  return (
    <Space wrap size={8}>
      {types.length > 0 && (
        <Dropdown
          trigger={['click']}
          menu={{
            items: types.map((k) => ({
              key: k,
              label: modes[k],
              onClick: () => reset(k),
            })),
          }}
        >
          <Button icon={<FileExcelOutlined />}>批量维护</Button>
        </Dropdown>
      )}
      {options.can_export && (
        <Button
          icon={<DownloadOutlined />}
          loading={busy && !mode}
          disabled={
            (!!filters.price_list ||
              filters.focus === 'unpriced' ||
              filters.focus === 'review') &&
            !options.can_export_price
          }
          title={
            filters.price_list && !options.can_export_price
              ? '暂无价格导出权限，请清除价目表'
              : '导出当前筛选结果'
          }
          onClick={() => run(() => download('export', filters), true)}
        >
          导出
        </Button>
      )}
      {mode && (
        <Modal
          title="收费目录批量维护"
          width={930}
          open
          onCancel={() => reset()}
          mask={{ closable: false }}
          keyboard={!busy}
          closable={!busy}
          footer={
            <Space wrap>
              <Button disabled={busy} onClick={() => reset()}>
                取消
              </Button>
              {result && (
                <>
                  <Button disabled={busy} onClick={() => reset(mode)}>
                    重新选择文件
                  </Button>
                  <Button
                    type="primary"
                    disabled={!confirmed || !result.preview.token}
                    loading={busy}
                    onClick={() =>
                      run(async () => {
                        const saved = await post<{ count: number }>(
                          'charge_batch',
                          'confirm',
                          { ...result.data, token: result.preview.token },
                        );
                        message.success(`已保存 ${saved.count} 条记录`);
                        reset();
                        onDone();
                      })
                    }
                  >
                    确认{modes[mode]}
                  </Button>
                </>
              )}
            </Space>
          }
        >
          <div className={s.stack}>
            <Steps
              size="small"
              current={!result ? 0 : result.preview.token ? 2 : 1}
              items={['选择模板', '检查数据', '确认变更'].map((title) => ({
                title,
              }))}
            />
            {error && <Alert type="error" showIcon title={error} />}
            {!result ? (
              <>
                <Space wrap>
                  <Select
                    aria-label="批量业务类型"
                    style={{ width: 175 }}
                    disabled={busy}
                    value={mode}
                    options={types.map((value) => ({
                      value,
                      label: modes[value],
                    }))}
                    onChange={reset}
                  />
                  <Button
                    disabled={busy}
                    icon={<DownloadOutlined />}
                    onClick={() => run(() => download(mode))}
                  >
                    下载 Excel 模板
                  </Button>
                </Space>
                <Alert
                  type="info"
                  showIcon
                  title={hint[mode]}
                  description="每批最多 100 行，日期使用 YYYY-MM-DD。请保留表头，不使用公式。核对无误并确认后才会写入。"
                />
                <Upload.Dragger
                  disabled={busy}
                  accept=".xlsx"
                  showUploadList={false}
                  beforeUpload={(file) => {
                    if (
                      file.size > 1048576 ||
                      !file.name.toLowerCase().endsWith('.xlsx')
                    ) {
                      fail('请选择不超过 1 MB 的 .xlsx 文件');
                      return false;
                    }
                    void run(async () => {
                      const { rows } = await post<{ rows: Draft['rows'] }>(
                        'charge_workbook',
                        'read_file',
                        { mode, file: await read(file) },
                      );
                      const data = { mode, rows };
                      const preview = await post<Preview>(
                        'charge_batch',
                        'preview',
                        data,
                      );
                      show({ data, preview, file: file.name });
                    });
                    return false;
                  }}
                >
                  <p className="ant-upload-drag-icon">
                    <UploadOutlined />
                  </p>
                  <p>
                    {busy ? '正在检查数据…' : '单击选择或拖入填好的 Excel 模板'}
                  </p>
                </Upload.Dragger>
              </>
            ) : (
              <>
                <Alert
                  type={result.preview.token ? 'success' : 'warning'}
                  showIcon
                  title={`${result.file} · ${result.preview.count} / ${result.preview.rows.length} 条通过预检`}
                  description={
                    result.preview.token
                      ? '请核对每条变更。预览有效期为 5 分钟。'
                      : '请修正错误后重新导入，当前没有写入任何记录。'
                  }
                />
                <ProTable<ReviewRow>
                  rowKey="index"
                  search={false}
                  toolBarRender={false}
                  cardProps={false}
                  pagination={false}
                  size="small"
                  scroll={{ x: 730, y: 315 }}
                  dataSource={result.preview.rows}
                  columns={[
                    { title: '序号', dataIndex: 'index', width: 56 },
                    {
                      title: '收费项目',
                      render: (_, r) => (
                        <>
                          {r.label || result.data.rows[r.index - 1]?.item_name}
                          <br />
                          {r.code || result.data.rows[r.index - 1]?.item_code}
                        </>
                      ),
                    },
                    {
                      title: '价目表 / 分组',
                      hideInTable: mode === 'codes',
                      render: (_, r) =>
                        r.price_list ? labelFor(r.price_list) : r.group || '—',
                    },
                    {
                      title: mode === 'codes' ? '变更前后' : '价格 / 单位',
                      render: (_, r) =>
                        r.difference?.join('，') ||
                        (r.rate != null ? (
                          <>
                            {r.old_rate != null && <>{r.old_rate} → </>}
                            <b>{r.rate}</b> {r.currency} /{' '}
                            <BusinessLabel code={r.unit} />
                          </>
                        ) : r.error ? (
                          '—'
                        ) : (
                          '待定价'
                        )),
                    },
                    {
                      title: '有效期',
                      hideInTable: mode === 'codes',
                      render: (_, r) =>
                        r.start ? (
                          <>
                            {r.start}
                            <br />至 {r.end || '长期'}
                          </>
                        ) : (
                          '—'
                        ),
                    },
                    {
                      title: '结果',
                      render: (_, r) =>
                        r.error ? (
                          <span className={s.problem}>{r.error}</span>
                        ) : (
                          <Tag color="success">通过</Tag>
                        ),
                    },
                  ]}
                  expandable={{
                    expandedRowRender: (r) => (
                      <div className={s.stack}>
                        {Object.entries(result.data.rows[r.index - 1])
                          .filter(([, v]) => v)
                          .map(([k, v]) => (
                            <span key={k}>
                              {fieldNames[k] || k}　{v}
                            </span>
                          ))}
                      </div>
                    ),
                  }}
                />
                {!!result.preview.token && (
                  <Checkbox
                    checked={confirmed}
                    onChange={(e) => confirm(e.target.checked)}
                  >
                    已核对收费项目、适用范围及本次变更内容
                  </Checkbox>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </Space>
  );
}
