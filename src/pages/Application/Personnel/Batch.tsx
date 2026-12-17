import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { ProForm, ProFormSelect, ProTable } from '@ant-design/pro-components';
import { Alert, App, Button, Form, Input, Modal, Space, Upload } from 'antd';
import { useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { post } from '../ChargeCatalog/service';
import { choices } from '../EmployeeList/service';
import s from './Center.module.css';

const fields = [
  'first_name',
  'gender',
  'date_of_birth',
  'date_of_joining',
  'department',
  'employee_number',
  'kind',
  'medical_department',
];
const header = '姓名,性别,出生日期,入职日期,组织部门,工号,医务类型,医疗科室';
type Review = {
  token: string;
  count: number;
  rows: {
    index: number;
    name: string;
    kind?: string;
    department: string;
    error?: string;
  }[];
};
export function parseBatch(input: string) {
  const lines = input
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((r) => r.trim());
  if (!lines.length || lines.length > 51)
    throw Error('请按模板填写 1 至 50 名人员');
  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const cells = (line: string) =>
    line.split(delimiter).map((x) => x.trim().replace(/^"([^"]*)"$/, '$1'));
  if (cells(lines[0]).join(',') === header) lines.shift();
  if (!lines.length || lines.length > 50)
    throw Error('每批请填写 1 至 50 名人员');
  return lines.map((line, i) => {
    const row = cells(line);
    if (
      row.length < 5 ||
      row.length > fields.length ||
      row.some((v) => v.includes('"'))
    )
      throw Error(
        `第 ${i + 1} 条的列数或格式有误，请按模板粘贴，不使用内嵌分隔符或换行`,
      );
    return Object.fromEntries(fields.map((k, j) => [k, row[j] || '']));
  });
}
export default function Batch({
  company,
  onClose,
  onDone,
}: {
  company?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [form] = Form.useForm();
  const [review, show] = useState<{
    result: Review;
    data: { rows: ReturnType<typeof parseBatch>; company: string };
  }>();
  const [busy, set] = useState(false);
  const [error, fail] = useState('');
  const ref = useRef(false);
  const { message } = App.useApp();
  async function submit() {
    if (ref.current) return;
    ref.current = true;
    set(true);
    fail('');
    try {
      if (review) {
        if (!review.result.token) return;
        const saved = await post<{ count: number }>(
          'personnel_import',
          'confirm',
          { ...review.data, token: review.result.token },
        );
        message.success(`已导入 ${saved.count} 人`);
        onDone();
      } else {
        const values = await form.validateFields();
        let rows: ReturnType<typeof parseBatch>;
        try {
          rows = parseBatch(values.input);
        } catch (e) {
          fail((e as Error).message);
          return;
        }
        const data = { company: values.company, rows };
        show({
          data,
          result: await post<Review>('personnel_import', 'preview', data),
        });
      }
    } catch (e) {
      if (!(e && typeof e === 'object' && 'errorFields' in e))
        fail(errorMessage(e));
    } finally {
      ref.current = false;
      set(false);
    }
  }
  return (
    <Modal
      open
      width={810}
      title="批量导入人员"
      closable={!busy}
      mask={{ closable: false }}
      keyboard={!busy}
      onCancel={onClose}
      footer={
        <Space>
          <Button disabled={busy} onClick={onClose}>
            取消
          </Button>
          {review && (
            <Button
              disabled={busy}
              onClick={() => {
                show(undefined);
                fail('');
              }}
            >
              返回修改
            </Button>
          )}
          <Button
            type="primary"
            disabled={!!review && !review.result.token}
            loading={busy}
            onClick={submit}
          >
            {review ? '确认导入' : '检查数据'}
          </Button>
        </Space>
      }
    >
      <div className={s.stack}>
        <Alert
          showIcon
          type="info"
          title="仅建立员工及可选的医务档案，不创建账号、不授权、不发送邮件。"
          description="每批同一机构最多 50 人。日期按 YYYY-MM-DD 填写，工号可留空。医务类型选医生、治疗师、护士或其他医务人员，并填写医疗科室。"
        />
        {error && <Alert showIcon type="error" title={error} />}
        <div hidden={!!review}>
          <ProForm
            form={form}
            submitter={false}
            initialValues={{ company }}
            disabled={busy}
          >
            <ProFormSelect
              name="company"
              label="所属机构"
              showSearch
              request={({ keyWords }) => choices('company', keyWords)}
              rules={[{ required: true, message: '请选择所属机构' }]}
            />
            <Space wrap>
              <Button
                icon={<DownloadOutlined />}
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${header}\r\n`)}`}
                download="人员导入模板.csv"
              >
                下载模板
              </Button>
              <Upload
                accept=".tsv,.csv"
                showUploadList={false}
                disabled={busy}
                beforeUpload={async (file) => {
                  if (file.size > 131072) {
                    fail('请选择 128 KB 以内的 UTF-8 文件');
                    return false;
                  }
                  set(true);
                  try {
                    form.setFieldValue('input', await file.text());
                    fail('');
                  } catch {
                    fail('读取失败，请重试');
                  } finally {
                    set(false);
                  }
                  return false;
                }}
              >
                <Button icon={<UploadOutlined />}>读取 CSV / TSV</Button>
              </Upload>
            </Space>
            <Form.Item
              name="input"
              label="也可从表格粘贴"
              rules={[{ required: true, message: '请导入或粘贴人员数据' }]}
            >
              <Input.TextArea
                rows={6}
                placeholder={header}
                maxLength={131072}
              />
            </Form.Item>
          </ProForm>
        </div>
        {review && (
          <>
            <Alert
              type={review.result.token ? 'success' : 'warning'}
              title={`${review.data.company} · ${review.result.count} / ${review.result.rows.length} 人通过预检${review.result.token ? '，请确认机构和人员信息' : '，请修正后整批提交'}`}
            />
            <ProTable
              rowKey="index"
              size="small"
              search={false}
              pagination={false}
              scroll={{ y: 320, x: 600 }}
              cardProps={false}
              toolBarRender={false}
              dataSource={review.result.rows}
              columns={[
                { title: '序号', dataIndex: 'index', width: 65 },
                { title: '姓名', dataIndex: 'name' },
                { title: '组织部门', dataIndex: 'department' },
                { title: '医务类型', dataIndex: 'kind' },
                {
                  title: '检查结果',
                  render: (_, r) =>
                    r.error ? (
                      <span className={s.warn}>{r.error}</span>
                    ) : (
                      '通过'
                    ),
                },
              ]}
            />
          </>
        )}
      </div>
    </Modal>
  );
}
