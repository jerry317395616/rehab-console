import { CheckCircleOutlined, PauseCircleOutlined } from '@ant-design/icons';
import {
  ModalForm,
  ProDescriptions,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, Form } from 'antd';
import { useRef, useState } from 'react';
import useConfirmFormClose from '../useConfirmFormClose';
import styles from './roster.module.css';
import { errorMessage, mutate, type Plan } from './service';

export default function PlanStatusForm({
  plan,
  onClose,
  onSaved,
}: {
  plan: Plan;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const confirmClose = useConfirmFormClose();
  const label = plan.enabled ? '停用计划' : '启用计划';
  return (
    <ModalForm
      title={label}
      open
      form={form}
      width={500}
      modalProps={{
        destroyOnHidden: true,
        closable: !saving,
        keyboard: !saving,
        mask: { closable: !saving },
      }}
      scrollToFirstError={{ block: 'center', focus: true }}
      onOpenChange={(open) => {
        if (!open && !busy.current)
          confirmClose(form.isFieldsTouched(), '放弃填写的启停说明？', onClose);
      }}
      submitter={{
        searchConfig: { submitText: label },
        submitButtonProps: { danger: Boolean(plan.enabled) },
        resetButtonProps: { disabled: saving },
      }}
      onFinish={async (values) => {
        if (busy.current) return false;
        busy.current = true;
        setSaving(true);
        setError('');
        try {
          await mutate('set_enabled', {
            name: plan.name,
            modified: plan.modified,
            enabled: plan.enabled ? 0 : 1,
            reason: values.reason.trim(),
          });
          onSaved();
          return false;
        } catch (cause) {
          setError(errorMessage(cause));
          return false;
        } finally {
          busy.current = false;
          setSaving(false);
        }
      }}
    >
      <div className={styles.planContext}>
        <div className={styles.contextTitle}>
          {plan.enabled ? <PauseCircleOutlined /> : <CheckCircleOutlined />}
          {plan.plan_title}
        </div>
        <ProDescriptions
          column={1}
          size="small"
          dataSource={plan}
          columns={[
            { title: '机构', dataIndex: 'company' },
            { title: '医疗科室', dataIndex: 'department' },
          ]}
        />
      </div>
      <p>
        {plan.enabled
          ? '停用后停止生成新班次。已生成班次及其预约继续按原安排执行。'
          : '启用后，可在有效期内预览并生成班次。'}
      </p>
      {error && <Alert showIcon type="error" title={error} />}
      <ProFormTextArea
        name="reason"
        label="启停说明"
        placeholder="填写本次调整的原因"
        fieldProps={{
          autoSize: { minRows: 2, maxRows: 5 },
          maxLength: 1000,
          showCount: true,
        }}
        rules={[
          { required: true, whitespace: true, message: '请填写启停原因' },
        ]}
      />
    </ModalForm>
  );
}
