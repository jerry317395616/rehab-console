import {
  ModalForm,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { App, Button, type FormInstance } from 'antd';

type Arrangement = {
  destination: string;
  guidance?: string;
  precautions?: string;
  plan: string;
};

export default function Guidance({
  existing,
  disabled,
  append,
}: {
  existing: string;
  disabled: boolean;
  append: (text: string) => void;
}) {
  const { message } = App.useApp();
  return (
    <ModalForm<Arrangement>
      title="后续安排与居家指导"
      width={600}
      trigger={
        <Button disabled={disabled} style={{ marginBottom: 16 }}>
          填写后续安排与居家指导
        </Button>
      }
      modalProps={{ destroyOnHidden: true, mask: { closable: false } }}
      submitter={{ searchConfig: { submitText: '追加至小结' } }}
      onFinish={async (values) => {
        if (disabled) return false;
        const lines = [
          '疗程去向　' + values.destination,
          values.guidance?.trim() && '居家康复指导　' + values.guidance.trim(),
          values.precautions?.trim() &&
            '注意事项　' + values.precautions.trim(),
          '后续安排　' + values.plan.trim(),
        ]
          .filter(Boolean)
          .join('\n');
        if (existing.includes(lines)) {
          message.warning('小结已包含本次内容，请核对原文。');
          return false;
        }
        const text = [existing, lines].filter(Boolean).join('\n');
        if (text.length > 8000) {
          message.warning('追加后超过 8000 字，请先精简交接内容。');
          return false;
        }
        append(text);
        return true;
      }}
    >
      <ProFormSelect
        name="destination"
        label="疗程去向"
        options={['继续康复', '居家康复', '复诊随访', '转诊'].map((value) => ({
          value,
          label: value,
        }))}
        rules={[{ required: true, message: '请选择疗程去向' }]}
      />
      <ProFormTextArea
        name="guidance"
        label="居家康复指导"
        placeholder="由医师填写已确认的居家训练内容、频次和注意要点"
        dependencies={['destination']}
        rules={[
          ({ getFieldValue }: FormInstance<Arrangement>) => ({
            validator: (_: unknown, v?: string) =>
              getFieldValue('destination') !== '居家康复' || v?.trim()
                ? Promise.resolve()
                : Promise.reject(new Error('请填写居家康复指导')),
          }),
        ]}
      />
      <ProFormTextArea
        name="precautions"
        label="注意事项"
        placeholder="请填写需告知患者和家属的风险及处理方式"
        dependencies={['guidance']}
        rules={[
          ({ getFieldValue }: FormInstance<Arrangement>) => ({
            validator: (_: unknown, v?: string) =>
              !getFieldValue('guidance')?.trim() || v?.trim()
                ? Promise.resolve()
                : Promise.reject(new Error('请同时填写居家康复的注意事项')),
          }),
        ]}
      />
      <ProFormTextArea
        name="plan"
        label="后续安排"
        placeholder="填写下一步安排、复诊或随访时间及交接对象"
        rules={[
          { required: true, whitespace: true, message: '请填写后续安排' },
        ]}
        extra="仅追加到当前小结草稿。建立下一疗程或随访计划需在结案后单独办理。"
      />
    </ModalForm>
  );
}
