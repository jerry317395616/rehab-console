import {
  CloudUploadOutlined,
  DeleteOutlined,
  SafetyCertificateOutlined,
  SlidersOutlined,
} from '@ant-design/icons';
import {
  ProCard,
  ProFormDigit,
  ProFormRadio,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import {
  Alert,
  Button,
  DatePicker,
  Descriptions,
  Form,
  message,
  Space,
  Tag,
  Upload,
} from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import s from './Organization.module.css';
import type { CompanyForm, Difference, Org, Review } from './service';

const types = [
  '综合医院',
  '康复医院',
  '专科医院',
  '社区卫生服务中心',
  '门诊部',
  '诊所',
  '康复中心',
  '其他',
];
const levels = [
  '未定级',
  '一级',
  '一级甲等',
  '一级乙等',
  '二级',
  '二级甲等',
  '二级乙等',
  '二级丙等',
  '三级',
  '三级甲等',
  '三级乙等',
  '三级丙等',
];
const options = (values: string[]) =>
  values.map((value) => ({ label: value, value }));
const identity = { director: '机构负责人', address: '机构地址' };
const medical = {
  category: '医疗机构类别',
  grade: '医院等级',
  credit_code: '统一社会信用代码',
  license_no: '执业许可证号',
  valid_until: '许可证有效期',
  insurance_code: '医保定点机构编码',
};
function Logo({
  value,
  onChange,
}: {
  value?: string;
  onChange?: (s: string) => void;
}) {
  const [busy, set] = useState(false);
  const read = useRef<FileReader | undefined>(undefined);
  return (
    <div className={s.logoBox}>
      {value && <img src={value} alt="机构标识" width={56} height={56} />}
      <Upload
        accept="image/png,image/jpeg"
        showUploadList={false}
        disabled={busy}
        beforeUpload={(file) => {
          if (
            !['image/png', 'image/jpeg'].includes(file.type) ||
            file.size > 524288
          ) {
            void message.error('请选择 512 KB 以内的 JPG 或 PNG 图片');
            return false;
          }
          const reader = new FileReader();
          read.current = reader;
          set(true);
          reader.onload = () => {
            if (reader === read.current) onChange?.(String(reader.result));
          };
          reader.onerror = () => void message.error('图片读取失败，请重试');
          reader.onloadend = () => set(false);
          reader.readAsDataURL(file);
          return false;
        }}
      >
        <Button loading={busy} icon={<CloudUploadOutlined />}>
          {value ? '更换标识' : '上传标识'}
        </Button>
      </Upload>
      {value && (
        <Button
          disabled={busy}
          icon={<DeleteOutlined />}
          aria-label="移除机构标识"
          onClick={() => onChange?.('')}
        />
      )}
      <small>JPG / PNG · 512 KB 以内，边长不超过 2048 像素</small>
    </div>
  );
}
export function Clinical({
  org,
  edit,
  basic,
  creating,
}: {
  org?: Org;
  edit: boolean;
  basic?: boolean;
  creating: boolean;
}) {
  const form = Form.useFormInstance<CompanyForm>();
  const category = Form.useWatch(['profile', 'category'], form) || '';
  const hospital = types.slice(0, 3).includes(category);
  const title = basic ? '机构标识与地址' : '医疗机构资料';
  const profile = org?.profile;
  if (!edit)
    return (
      <ProCard className={s.section} title={title}>
        <Descriptions
          size="small"
          column={{ xs: 1, sm: 2 }}
          items={Object.entries(basic ? identity : medical).map(
            ([key, label]) => ({
              label,
              children: profile?.[key as keyof typeof profile] || '—',
            }),
          )}
        />
      </ProCard>
    );
  return (
    <ProCard className={s.section} title={title}>
      {basic ? (
        <>
          <Form.Item name={['profile', 'logo']}>
            <Logo />
          </Form.Item>
          <div className={s.formGrid}>
            <ProFormText
              label="机构负责人"
              name={['profile', 'director']}
              fieldProps={{ maxLength: 100 }}
              placeholder="填写负责人姓名"
            />
            <ProFormText
              label="机构地址"
              name={['profile', 'address']}
              fieldProps={{ maxLength: 300 }}
              placeholder="省市区、街道及门牌号"
            />
          </div>
        </>
      ) : (
        <div className={s.formGrid}>
          <ProFormSelect
            label="医疗机构类别"
            name={['profile', 'category']}
            rules={
              creating ? [{ required: true, message: '请选择机构类别' }] : []
            }
            options={options(types)}
            fieldProps={{
              'aria-label': '医疗机构类别',
              virtual: false,
              onChange: (v) => {
                if (!types.slice(0, 3).includes(String(v)))
                  form.setFieldValue(['profile', 'grade'], '');
              },
            }}
          />
          {hospital && (
            <ProFormSelect
              label="医院等级"
              name={['profile', 'grade']}
              options={options(levels)}
            />
          )}
          <ProFormText
            label="统一社会信用代码"
            name={['profile', 'credit_code']}
            rules={[
              {
                pattern: /^[0-9A-HJ-NPQRTUWXY]{18}$/i,
                message: '请核对 18 位统一社会信用代码',
              },
            ]}
            fieldProps={{ maxLength: 18 }}
          />
          <ProFormText
            label="执业许可证号"
            name={['profile', 'license_no']}
            fieldProps={{ maxLength: 100 }}
          />
          <Form.Item
            name={['profile', 'valid_until']}
            label="许可证有效期"
            getValueProps={(v) => ({ value: v ? dayjs(v) : null })}
            getValueFromEvent={(_, str) => str}
          >
            <DatePicker style={{ width: '100%' }} placeholder="有效截止日" />
          </Form.Item>
          <ProFormText
            label="医保定点机构编码"
            name={['profile', 'insurance_code']}
            fieldProps={{ maxLength: 100 }}
          />
        </div>
      )}
    </ProCard>
  );
}
export function Business({
  org,
  edit,
  creating,
}: {
  org?: Org;
  edit: boolean;
  creating: boolean;
}) {
  const active = Form.useWatch(['settings', 'enabled']);
  return (
    <ProCard
      className={s.section}
      title={
        <Space>
          <SlidersOutlined />
          康复业务设置
        </Space>
      }
    >
      {edit ? (
        <div className={s.formGrid}>
          {!creating && (
            <ProFormRadio.Group
              name={['settings', 'enabled']}
              label="新增康复业务"
              radioType="button"
              options={[
                { label: '启用', value: 1 },
                { label: '暂停', value: 0 },
              ]}
            />
          )}
          <ProFormSelect
            label="可约时段建议间隔"
            name={['settings', 'booking_step']}
            allowClear={false}
            options={[15, 30].map((value) => ({
              label: `${value} 分钟`,
              value,
            }))}
            extra="仅调整普通预约的推荐起始时间，固定时段及治疗时长保持原规则。"
          />
          <ProFormDigit
            label="许可证到期提前提醒（天）"
            name={['settings', 'expiry_days']}
            rules={[{ required: true }]}
            min={1}
            max={365}
            fieldProps={{ precision: 0, style: { width: '100%' } }}
            extra="在机构目录及概览显示提醒。"
          />
          {!creating && org?.medical != null && (
            <ProFormSelect
              label="推荐医疗科室"
              name={['settings', 'default_medical']}
              options={options(org.medical)}
              placeholder={
                org.medical.length ? '选择已关联科室' : '请先关联部门与医疗科室'
              }
              extra="新增人员时优先采用部门默认科室，未设置时从该部门有效关联中推荐。"
            />
          )}
        </div>
      ) : (
        <Descriptions
          column={{ xs: 1, sm: 2 }}
          size="small"
          items={[
            { label: '新增康复业务', children: org?.enabled ? '启用' : '暂停' },
            {
              label: '可约时段建议间隔',
              children: `${org?.settings.booking_step} 分钟`,
            },
            {
              label: '许可证到期提醒',
              children: `提前 ${org?.settings.expiry_days} 天`,
            },
            {
              label: '推荐医疗科室',
              children: org?.settings.default_medical || '—',
            },
          ]}
        />
      )}
      {active === 0 && edit && (
        <Alert
          type="warning"
          showIcon
          title="暂停前将检查未完成的治疗、评估、医嘱及排班"
          description="暂停后不能新增康复接诊、疗程、医嘱、任务、排班计划和治疗组。已保存的记录及财务单据不变。"
        />
      )}
    </ProCard>
  );
}
function field(key: string, v: unknown) {
  if (v == null || v === '') return '未填写';
  if (key === 'enabled') return v ? '启用' : '暂停';
  if (key === 'is_group') return v ? '集团机构' : '普通机构';
  return String(v);
}
export function Differences({ changes }: { changes: Difference[] }) {
  return (
    <div className={s.diff}>
      {changes.map((x) => (
        <div key={x.key}>
          <b>{x.label}</b>
          <span>{field(x.key, x.before)}</span>
          <i>→</i>
          <strong>{field(x.key, x.after)}</strong>
        </div>
      ))}
    </div>
  );
}
export function Confirmation({
  review,
  reason,
  creating,
}: {
  review: Review;
  reason: string;
  creating: boolean;
}) {
  return (
    <div className={s.sections}>
      <Alert
        type={
          review.blocked.length
            ? 'error'
            : review.high || creating
              ? 'warning'
              : 'info'
        }
        showIcon
        title={
          review.blocked.length
            ? '存在未处理业务，无法暂停'
            : creating
              ? '创建时将同步初始化 ERPNext 关联资料'
              : review.high
                ? '请重点核对业务范围及财务设置'
                : '请核对本次变更'
        }
        description={
          review.blocked.length ? (
            review.blocked.join('、')
          ) : creating ? (
            '机构名称、简称和组织类型在本页面创建后不可修改。'
          ) : (
            <Space wrap>
              {Object.entries(review.impact).map(([key, v]) => (
                <Tag key={key}>
                  {
                    (
                      {
                        departments: '启用部门',
                        staff: '在职人员',
                        medical: '医疗科室',
                      } as Record<string, string>
                    )[key]
                  }
                  　{v ?? '不可见'}
                </Tag>
              ))}
            </Space>
          )
        }
      />
      <ProCard
        title={
          <Space>
            <SafetyCertificateOutlined />
            变更明细 · {review.changes.length} 项
          </Space>
        }
        className={s.section}
      >
        <Differences changes={review.changes} />
        <p>办理依据　{reason}</p>
      </ProCard>
    </div>
  );
}
