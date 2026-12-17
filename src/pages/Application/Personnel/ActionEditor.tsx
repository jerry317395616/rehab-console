import {
  DeleteOutlined,
  PlusOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import {
  ProForm,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Modal,
  Space,
  Steps,
  Upload,
} from 'antd';
import { useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import { choices } from '../EmployeeList/service';
import { options } from '../MedicalStaff/service';
import s from './Center.module.css';
import type { Detail } from './centerModel';
import { getMappedDepartments } from './service';

export const actions = {
  profile: '维护人员资料',
  credential: '维护医务资质',
  move: '调岗',
  handover: '登记交接',
  suspend: '停职',
  resume: '复职',
  leave: '离职',
};
export type Action = keyof typeof actions;
type Preview = {
  token: string;
  blocked: string[];
  lines: string[];
  person: string;
  action: string;
};
const required = [{ required: true, message: '请填写此项' }];

function Photo({
  value,
  onChange,
}: {
  value?: string;
  onChange?: (v: string) => void;
}) {
  const { message } = App.useApp();
  const [busy, set] = useState(false);
  return (
    <Space>
      {value && (
        <img
          alt="人员照片"
          src={value}
          width={44}
          height={44}
          style={{ objectFit: 'cover', borderRadius: 10 }}
        />
      )}
      <Upload
        accept="image/jpeg,image/png"
        showUploadList={false}
        disabled={busy}
        beforeUpload={(file) => {
          if (
            !['image/png', 'image/jpeg'].includes(file.type) ||
            file.size > 524288
          ) {
            message.error('请选择 512 KB 以内的 PNG 或 JPG 照片');
            return false;
          }
          const reader = new FileReader();
          set(true);
          reader.onload = () => onChange?.(String(reader.result));
          reader.onloadend = () => set(false);
          reader.onerror = () => message.error('无法读取图片');
          reader.readAsDataURL(file);
          return false;
        }}
      >
        <Button icon={<UploadOutlined />} loading={busy}>
          {value ? '更换照片' : '上传照片'}
        </Button>
      </Upload>
      {value && <Button onClick={() => onChange?.('')}>移除</Button>}
    </Space>
  );
}
export function ProfileFields() {
  return (
    <>
      <ProFormText
        name="phone"
        label="联系电话"
        fieldProps={{ maxLength: 32 }}
        rules={[{ pattern: /^[0-9+ ()-]{6,32}$/, message: '请核对联系电话' }]}
      />
      <ProFormSelect
        name="employment"
        label="用工类型"
        options={['全职', '兼职', '外聘', '实习', '其他'].map((value) => ({
          value,
          label: value,
        }))}
      />
      <ProFormText
        name="title"
        label="专业技术职称"
        fieldProps={{ maxLength: 100 }}
      />
      <Form.Item label="人员照片" name="photo">
        <Photo />
      </Form.Item>
    </>
  );
}
export function LicenseFields({ prefix }: { prefix: number | string }) {
  return (
    <>
      <Form.Item name={[prefix, 'name']} label="资质名称" rules={required}>
        <Input maxLength={140} placeholder="如执业证书" />
      </Form.Item>
      <Form.Item name={[prefix, 'number']} label="证书编号" rules={required}>
        <Input maxLength={140} />
      </Form.Item>
      <Form.Item name={[prefix, 'issued']} label="发证日期">
        <Input type="date" />
      </Form.Item>
      <Form.Item name={[prefix, 'until']} label="有效期至">
        <Input type="date" />
      </Form.Item>
      <Form.Item name={[prefix, 'scope']} label="执业范围">
        <Input maxLength={140} />
      </Form.Item>
    </>
  );
}
export default function ActionEditor({
  action,
  detail,
  onClose,
  onDone,
}: {
  action: Action;
  detail: Detail;
  onClose: () => void;
  onDone: () => void;
}) {
  const [form] = Form.useForm();
  const [preview, review] = useState<{
    result: Preview;
    data: Record<string, unknown>;
  }>();
  const [busy, set] = useState(false);
  const [error, fail] = useState('');
  const { message } = App.useApp();
  const ref = useRef(false);
  const { row: r, employee, profile, credentials } = detail;
  const dept = Form.useWatch('department', form);
  const init =
    action === 'move'
      ? { department: r.department, medical_department: r.medical_department }
      : action === 'profile'
        ? profile
        : action === 'credential'
          ? { entries: credentials.length ? credentials : [{}] }
          : {};
  async function submit() {
    if (ref.current) return;
    ref.current = true;
    set(true);
    fail('');
    try {
      if (preview) {
        if (!preview.result.token) return;
        await post('personnel_changes', 'confirm', {
          ...preview.data,
          token: preview.result.token,
        });
        message.success(`${actions[action]}已保存`);
        onDone();
      } else {
        const { reason, ...values } = await form.validateFields();
        const data = {
          key: r.key,
          action,
          version: detail.version,
          reason,
          values:
            action === 'profile'
              ? { ...values, employment: values.employment || '' }
              : values,
        };
        const result = await post<Preview>(
          'personnel_changes',
          'preview',
          data,
        );
        review({ result, data });
      }
    } catch (e) {
      if (!(e && typeof e === 'object' && 'errorFields' in e))
        fail(errorMessage(e));
    } finally {
      ref.current = false;
      set(false);
    }
  }
  const danger = action === 'leave' || action === 'suspend';
  return (
    <Modal
      open
      width={680}
      title={`${actions[action]} · ${r.display_name}`}
      onCancel={onClose}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: false }}
      footer={
        <Space>
          <Button disabled={busy} onClick={onClose}>
            取消
          </Button>
          {preview && (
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
          <Button
            type="primary"
            danger={danger && !!preview}
            disabled={!!preview && !preview.result.token}
            loading={busy}
            onClick={submit}
          >
            {preview ? `确认${actions[action]}` : '预览影响'}
          </Button>
        </Space>
      }
    >
      <div className={s.stack}>
        <Steps
          size="small"
          current={preview ? 1 : 0}
          items={[{ title: '填写变更' }, { title: '核对与确认' }]}
        />
        <div className={s.card}>
          {[r.employee_number, r.company, r.department, r.user]
            .filter(Boolean)
            .join(' · ')}
        </div>
        {error && <Alert type="error" showIcon title={error} />}
        {preview && (
          <>
            <Alert
              showIcon
              type={preview.result.blocked.length ? 'warning' : 'info'}
              title={
                preview.result.blocked.length
                  ? '请先处理以下事项'
                  : '本次将保存以下变更'
              }
              description={
                <ul>
                  {[...preview.result.blocked, ...preview.result.lines].map(
                    (text) => (
                      <li key={text}>{text}</li>
                    ),
                  )}
                </ul>
              }
            />
            <div>办理说明　{String(preview.data.reason)}</div>
          </>
        )}
        <div hidden={!!preview}>
          <ProForm
            form={form}
            submitter={false}
            initialValues={init}
            disabled={busy}
          >
            {action === 'profile' && (
              <div className={s.grid}>
                <ProfileFields />
              </div>
            )}
            {action === 'credential' && (
              <Form.List name="entries">
                {(list, { add, remove }) => (
                  <>
                    {list.map(({ key, name }) => (
                      <div key={key} className={s.grid}>
                        <LicenseFields prefix={name} />
                        <Button
                          danger
                          type="text"
                          icon={<DeleteOutlined />}
                          onClick={() => remove(name)}
                        >
                          移除此项
                        </Button>
                      </div>
                    ))}
                    <Button
                      type="dashed"
                      block
                      icon={<PlusOutlined />}
                      disabled={list.length >= 20}
                      onClick={() => add({})}
                    >
                      添加资质
                    </Button>
                  </>
                )}
              </Form.List>
            )}
            {action === 'move' && (
              <div className={s.grid}>
                <ProFormSelect
                  label="目标组织部门"
                  name="department"
                  rules={required}
                  showSearch
                  request={({ keyWords }) =>
                    choices('department', keyWords, r.company)
                  }
                  fieldProps={{
                    onChange: () =>
                      form.setFieldValue('medical_department', undefined),
                  }}
                />
                {r.practitioner && (
                  <ProFormSelect
                    name="medical_department"
                    label="医疗科室"
                    rules={required}
                    disabled={!dept}
                    params={{ dept }}
                    showSearch
                    request={async ({ dept, keyWords }) => {
                      if (!dept) return [];
                      const mapped = await getMappedDepartments(
                        r.company || '',
                        dept,
                      );
                      return mapped.length
                        ? mapped
                        : options('department', keyWords, r.company);
                    }}
                  />
                )}
                {employee?.write_fields.includes('designation') && (
                  <ProFormSelect
                    name="designation"
                    label="调整职务"
                    placeholder="留空保留原职务"
                    showSearch
                    request={({ keyWords }) => choices('designation', keyWords)}
                  />
                )}
              </div>
            )}
            {action === 'handover' && (
              <>
                <ProFormSelect
                  name="recipient"
                  label="交接接收人"
                  rules={required}
                  showSearch
                  request={async ({ keyWords }) =>
                    (
                      await get<{ value: string; label: string }[]>(
                        'department_directory',
                        'staff_options',
                        { company: r.company, keyword: keyWords },
                      )
                    ).filter((k) => k.value !== r.employee)
                  }
                />
                <ProFormText
                  name="note"
                  label="交接内容"
                  rules={required}
                  fieldProps={{ maxLength: 140 }}
                />
              </>
            )}
            {action === 'leave' && (
              <Form.Item name="date" label="离职日期" rules={required}>
                <Input type="date" min={employee?.doc.date_of_joining} />
              </Form.Item>
            )}
            <Form.Item
              name="reason"
              label="办理说明"
              rules={[
                { required: true, whitespace: true, message: '请填写办理说明' },
              ]}
            >
              <Input.TextArea rows={2} maxLength={140} showCount />
            </Form.Item>
          </ProForm>
        </div>
      </div>
    </Modal>
  );
}
