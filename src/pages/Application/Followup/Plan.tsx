import {
  ProCard,
  ProForm,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, Button, DatePicker, Form, Space } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import * as S from './service';
import { Identity, Load, Questions, Reason, Schedule, Status } from './shared';
import css from './styles.module.css';

export function Admission({
  admission,
  actions,
  existing,
}: {
  admission: string;
  actions: S.Actions;
  existing?: S.Plan;
}) {
  return (
    <Load read={() => S.options(admission)}>
      {(options) => (
        <PlanForm options={options} actions={actions} existing={existing} />
      )}
    </Load>
  );
}
function PlanForm({
  options,
  actions,
  existing,
}: {
  options: S.Options;
  actions: S.Actions;
  existing?: S.Plan;
}) {
  const [form] = Form.useForm();
  const original = existing?.plan;
  const template = Form.useWatch('template', form);
  const start = Form.useWatch('start', form);
  const [snapshot, selectTemplate] = useState<S.Template>();
  const source = options.source;
  if (!source)
    return <Alert type="error" title="无法核对当前出院记录，请重新选择。" />;
  const templates = options.templates.filter(
    (t) => !original || t.followup_type === original.followup_type,
  );
  const valid = templates.length && options.assignees.length;
  return (
    <>
      <Identity
        name={source.patient_name}
        patient={source.patient}
        company={source.company}
        source={source.inpatient_record}
        extra={`出院 ${source.discharged_at.slice(0, 16)}`}
      />
      {!valid ? (
        <Alert
          showIcon
          type="warning"
          title={
            !templates.length
              ? '暂无与当前随访类型匹配的已发布模板，请在随访模板页核对。'
              : '暂无可选执行人，请核对岗位及本次住院记录、入出院日期读取权限。'
          }
        />
      ) : (
        <ProCard
          title={original ? '调整计划草稿' : '建立随访计划'}
          size="small"
          variant="outlined"
        >
          <ProForm
            dateFormatter={false}
            submitter={false}
            form={form}
            disabled={actions.busy}
            onValuesChange={actions.dirty}
            initialValues={
              original
                ? {
                    title: original.title,
                    template: existing?.policy.template?.name,
                    start: dayjs(original.starts_on),
                    assignee: JSON.stringify([
                      original.assigned_to,
                      original.assigned_role,
                    ]),
                    contact_basis: original.contact_basis,
                  }
                : {}
            }
            onFinish={async (v) => {
              const [assigned_to, assigned_role] = JSON.parse(v.assignee);
              const config = options.templates.find(
                (t) => t.name === v.template,
              );
              if (
                !config ||
                !snapshot ||
                snapshot.template.name !== config.name
              )
                return false;
              const metadata = {
                title: v.title,
                assigned_to,
                assigned_role,
                starts_on: v.start.format('YYYY-MM-DD'),
                template: config.name,
                contact_basis: v.contact_basis,
                rules: snapshot.rules,
                reference: snapshot.template.reference,
              };
              const changes = original
                ? S.version(original)
                : {
                    inpatient_record: source.inpatient_record,
                    followup_type: config.followup_type,
                  };
              await actions.write(
                original ? 'update_plan' : 'create_plan',
                { ...metadata, ...changes },
                (r) => ({ kind: 'Plan', name: r.target_name }),
              );
              return false;
            }}
          >
            <div className={css.grid}>
              <ProFormSelect
                name="template"
                label="已发布模板"
                allowClear={false}
                options={templates.map((t) => ({
                  label: `${t.title} · 版本 ${t.version}`,
                  value: t.name,
                }))}
                rules={[{ required: true }]}
                fieldProps={{
                  onChange: (value) => {
                    const t = options.templates.find((t) => t.name === value);
                    if (snapshot?.template.name !== value)
                      selectTemplate(undefined);
                    form.setFieldsValue({ title: t?.title });
                  },
                }}
              />
              <ProFormText
                name="title"
                label="计划名称"
                rules={[{ required: true }]}
                fieldProps={{ maxLength: 140 }}
              />
              <ProFormSelect
                name="assignee"
                label="执行人"
                showSearch
                rules={[{ required: true }]}
                options={options.assignees.map((a) => ({
                  value: JSON.stringify([a.name, a.role]),
                  label:
                    (a.full_name || a.name) +
                    ' · ' +
                    (S.roles[a.role] || a.role) +
                    ' · ' +
                    a.name,
                }))}
              />
              <Form.Item
                name="start"
                label="随访起始日"
                rules={[{ required: true }]}
              >
                <DatePicker
                  minDate={dayjs(source.discharged_at)}
                  format="YYYY-MM-DD"
                />
              </Form.Item>
            </div>
            {template && (
              <Load key={template} read={() => S.detail('Template', template)}>
                {(value) => (
                  <TemplatePreview
                    value={value}
                    start={start?.format('YYYY-MM-DD')}
                    select={selectTemplate}
                  />
                )}
              </Load>
            )}
            <ProFormTextArea
              name="contact_basis"
              label="允许联系的依据及授权记录"
              rules={[{ required: true, whitespace: true }]}
              fieldProps={{ maxLength: 4000 }}
            />
            <div className={css.footer}>
              <small>保存后还需临床确认才能生成任务。</small>
              <Button
                type="primary"
                htmlType="submit"
                disabled={!snapshot || snapshot.template.name !== template}
                loading={actions.busy}
              >
                保存计划草稿
              </Button>
            </div>
          </ProForm>
        </ProCard>
      )}
    </>
  );
}
function TemplatePreview({
  value,
  select,
  start,
}: {
  value: S.Template;
  select: (v: S.Template) => void;
  start?: string;
}) {
  useEffect(() => {
    select(value);
  }, [value, select]);
  return (
    <>
      <Schedule rules={value.rules} start={start} />
      <Questions questions={value.rules.questions} />
    </>
  );
}
export function PlanView({
  data,
  actions,
}: {
  data: S.Plan;
  actions: S.Actions;
}) {
  const { plan, source_valid, capabilities: c, policy, tasks } = data;
  const [mode, set] = useState('');
  const draft = plan.status === 'Draft',
    active = plan.status === 'Active';
  const amend = (name: string) => set(mode === name ? '' : name);
  if (mode === 'edit')
    return (
      <Admission
        actions={actions}
        existing={data}
        admission={plan.inpatient_record}
      />
    );
  const ready = source_valid && c.can_confirm;
  const pending = tasks.filter((t) => t.status === 'Pending');
  const today = actions.options.server_time.slice(0, 10);
  const done = tasks.filter((t) => t.status === 'Completed').length;
  return (
    <>
      <Identity
        name={data.current_patient_name}
        patient={plan.patient}
        company={plan.company}
        source={plan.inpatient_record}
        extra={<Status value={plan.status} />}
      />
      {!source_valid && (
        <Alert
          type="warning"
          title={data.source_error || '原出院资料已改变，请核对后处理。'}
        />
      )}
      <ProCard title={plan.title} variant="outlined" size="small">
        <p>
          {data.people[plan.assigned_to] || plan.assigned_to} ·{' '}
          {S.roles[plan.assigned_role] || plan.assigned_role} · 起始日{' '}
          {plan.starts_on}
        </p>
        <p>联系依据　{plan.contact_basis || '未填写'}</p>
        <p>规则依据　{policy.reference}</p>
        {plan.close_reason && <p>关闭说明　{plan.close_reason}</p>}
        {draft && <Schedule rules={policy.rules} start={plan.starts_on} />}
        <details open={draft}>
          <summary>随访问题（{policy.rules.questions.length}）</summary>
          <Questions questions={policy.rules.questions} />
        </details>
        {draft &&
          source_valid &&
          c.can_manage &&
          policy.template &&
          !policy.template.customized && (
            <Button onClick={() => actions.guard(() => set('edit'))}>
              编辑计划草稿
            </Button>
          )}
      </ProCard>
      {tasks.length > 0 && (
        <ProCard
          size="small"
          title={`随访任务 · ${tasks.length}`}
          extra={
            <small>
              已完成 {done} · 待随访 {pending.length} · 逾期{' '}
              {pending.filter((t) => t.due_on < today).length}
            </small>
          }
          variant="outlined"
          styles={{ body: { padding: 0 } }}
        >
          {tasks.map((t) => (
            <button
              type="button"
              className={css.row}
              key={t.name}
              onClick={() => actions.go({ kind: 'Task', name: t.name })}
            >
              <strong>
                {t.due_on}
                {t.status === 'Pending' && t.due_on <= today && (
                  <small>{t.due_on === today ? '今日到期' : '已逾期'}</small>
                )}
              </strong>
              <div>
                {t.node_label}
                <small>{data.people[t.assigned_to] || t.assigned_to}</small>
              </div>
              <Status value={t.status} />
              <span>{t.status === 'Pending' ? '办理' : '查看'}</span>
            </button>
          ))}
        </ProCard>
      )}
      {draft && ready && !mode && (
        <Reason
          key="activate"
          actions={actions}
          title="确认并生成随访任务"
          hint="临床确认说明"
          confirm="已核对出院来源、执行人及计划，并确认有依据允许联系患者"
          onSubmit={(confirmation) =>
            actions.write('activate_plan', {
              ...S.version(plan),
              confirmation,
              contact_confirmed: 1,
            })
          }
        />
      )}
      {active &&
        ready &&
        !tasks.some((t) => t.status === 'Pending') &&
        !mode && (
          <Reason
            key="close"
            actions={actions}
            title="完成随访闭环"
            hint="随访总结"
            onSubmit={(reason) =>
              actions.write('close_plan', {
                ...S.version(plan),
                action: 'close',
                reason,
              })
            }
          />
        )}
      {(active || draft) && c.can_stop_contact && (
        <Space>
          <Button danger onClick={() => actions.guard(() => amend('withdraw'))}>
            {mode ? '取消操作' : '停止联系'}
          </Button>
        </Space>
      )}
      {mode === 'withdraw' && (
        <Reason
          key="withdraw"
          actions={actions}
          title="确认停止联系"
          hint="停止联系原因"
          danger
          confirm="将取消本计划待办、弃用未归档草稿，并停止本计划的复诊提醒"
          onSubmit={(reason) =>
            actions.write('close_plan', {
              ...S.version(plan),
              action: 'withdraw',
              reason,
            })
          }
        />
      )}
    </>
  );
}
