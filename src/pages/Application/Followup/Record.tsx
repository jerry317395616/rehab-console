import {
  ProCard,
  ProForm,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  Alert,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  Space,
  Tag,
} from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import * as S from './service';
import { Identity, Questions, Reason, Status } from './shared';
import css from './styles.module.css';

export const methods: Record<string, string> = {
  Telephone: '电话',
  InPerson: '当面',
  Video: '视频',
  Other: '其他',
};
export const people: Record<string, string> = {
  Patient: '患者本人',
  Guardian: '监护人',
  Other: '其他',
  NotReached: '未接通',
};
export const needs: Record<string, string> = {
  Yes: '需要后续处置',
  No: '无需后续处置',
  NotAssessed: '未评估',
};
const choices = (list: Record<string, string>) =>
  Object.entries(list).map(([value, label]) => ({ value, label }));
function Answer({ question: q }: { question: S.Question }) {
  if (q.kind === 'Text') return <Input.TextArea rows={2} maxLength={4000} />;
  if (q.kind === 'YesNo')
    return (
      <Radio.Group
        options={[
          { value: true, label: '是' },
          { value: false, label: '否' },
        ]}
      />
    );
  if (q.scale)
    return (
      <InputNumber
        min={q.scale.minimum}
        max={q.scale.maximum}
        step={q.scale.step}
        suffix={q.scale.unit}
      />
    );
  return (
    <Select
      mode={q.kind === 'MultiChoice' ? 'multiple' : undefined}
      allowClear
      options={q.choices.map((value) => ({ value, label: value }))}
    />
  );
}
export function Home({ data }: { data?: S.Values['home'] }) {
  return data ? (
    <div className={css.guidance}>
      <strong>居家康复指导</strong>
      <p>实际指导内容　{data.program}</p>
      <p>注意事项　{data.precautions}</p>
      {data.feedback && <p>执行反馈　{data.feedback}</p>}
    </div>
  ) : null;
}
export function RecordView({
  actions,
  data,
  review,
}: {
  actions: S.Actions;
  data: S.Attempt;
  review?: boolean;
}) {
  const { record: r, values: v, snapshot, revisit_review: log } = data;
  const [encounter, setEncounter] = useState('');
  return (
    <>
      <Identity
        name={data.current_patient_name}
        patient={r.patient}
        company={r.company}
        extra={<Status value={r.status} />}
      />
      <ProCard
        title={S.outcomes[r.outcome] || '联系记录'}
        variant="outlined"
        size="small"
      >
        <p>
          {r.performed_at} · {methods[v.method || '']} ·{' '}
          {people[v.respondent || '']} {v.relationship} ·{' '}
          {v.identity_confirmed ? '已核实身份' : '未核实身份'}
        </p>
        <p>记录人　{data.people[r.recorded_by] || r.recorded_by}</p>
        {r.outcome === 'Completed' && (
          <Questions questions={snapshot.questions} answers={v.answers} />
        )}
        <p>记录摘要　{v.summary}</p>
        {v.early_reason && <p>提前原因　{v.early_reason}</p>}
        <p>
          {needs[v.needs_action || '']}　{v.action_plan}
        </p>
        <Home data={v.home} />
        {log?.visit_checked && <Tag color="cyan">已核对复诊接诊记录</Tag>}
        {v.revisit_on && <Tag color="blue">复诊日期 {v.revisit_on}</Tag>}
        {log && (
          <p>
            提醒已处理 · {log.event_time} ·{' '}
            {data.people[log.actor] || log.actor}　{log.reason}
          </p>
        )}
      </ProCard>
      {review &&
        !log &&
        v.revisit_on &&
        r.status === 'Submitted' &&
        r.recorded_by === actions.options.actor && (
          <Reason
            title="标记提醒已处理"
            hint="实际处理情况"
            actions={actions}
            onSubmit={(reason) =>
              actions.write(
                'resolve_revisit',
                {
                  ...S.version(r),
                  reason,
                  ...(encounter.trim() ? { encounter: encounter.trim() } : {}),
                },
                () => undefined,
              )
            }
          >
            <Form.Item label="已提交的复诊接诊编号（选填）" name="encounter">
              <Input
                maxLength={140}
                onChange={(e) => setEncounter(e.target.value)}
                placeholder="有权查阅时，填写同机构实际复诊接诊编号"
              />
            </Form.Item>
            <Alert
              showIcon
              type="info"
              title="只记录本次提醒的处理情况，不会登记患者已复诊或发送消息。"
            />
          </Reason>
        )}
    </>
  );
}

export type ContactInput = Omit<S.Values, 'performed_at' | 'revisit_on'> & {
  performed_at?: dayjs.Dayjs;
  revisit_on?: dayjs.Dayjs;
};
export function contactValues(f: ContactInput): S.Values {
  const completed = f.outcome === 'Completed',
    missed = f.outcome === 'NoAnswer';
  const needsAction = completed && f.needs_action === 'Yes';
  const home = f.home;
  const includeHome =
    completed &&
    f.identity_confirmed === true &&
    ['Patient', 'Guardian', 'Other'].includes(f.respondent || '') &&
    home &&
    [home.program, home.precautions, home.feedback].some((value) =>
      value?.trim(),
    );
  return {
    ...(includeHome
      ? {
          home: {
            program: home.program || '',
            precautions: home.precautions || '',
            feedback: home.feedback || '',
          },
        }
      : {}),
    performed_at: f.performed_at?.format('YYYY-MM-DD HH:mm:ss') || null,
    method: f.method || '',
    outcome: f.outcome || '',
    respondent: missed ? 'NotReached' : f.respondent || '',
    relationship:
      !missed && ['Other', 'Guardian'].includes(f.respondent || '')
        ? f.relationship || ''
        : '',
    identity_confirmed: missed ? false : (f.identity_confirmed ?? null),
    answers: completed ? f.answers || {} : {},
    summary: f.summary || '',
    needs_action: completed ? f.needs_action || '' : 'NotAssessed',
    action_plan: needsAction ? f.action_plan || '' : '',
    early_reason: f.early_reason || '',
    ...(needsAction && f.revisit_on
      ? { revisit_on: f.revisit_on.format('YYYY-MM-DD') }
      : {}),
  };
}
export function resetContact(
  changes: Record<string, unknown>,
  form: ReturnType<typeof Form.useForm>[0],
) {
  if ('outcome' in changes || 'respondent' in changes) {
    form.setFieldsValue({
      identity_confirmed: null,
      relationship: '',
      home: { program: '', precautions: '', feedback: '' },
    });
    form.setFieldValue('answers', {});
    if ('outcome' in changes)
      form.setFieldsValue({
        respondent: null,
        needs_action: null,
        action_plan: '',
        revisit_on: null,
        next_on: null,
      });
  }
  if ('identity_confirmed' in changes && !changes.identity_confirmed)
    form.setFieldValue('home', undefined);
  if ('needs_action' in changes && changes.needs_action !== 'Yes')
    form.setFieldsValue({ action_plan: '', revisit_on: null });
}
export function ContactFields({
  timezone,
  due,
  questions = [],
  archive = false,
  revisit,
}: {
  timezone: string;
  due: string;
  questions?: S.Question[];
  archive?: boolean;
  revisit?: string | null;
}) {
  const form = Form.useFormInstance();
  const verified = Form.useWatch('identity_confirmed', form);
  const result = Form.useWatch('outcome', form);
  const connected = result === 'Completed';
  const respondent = Form.useWatch('respondent', form);
  const follow = Form.useWatch('needs_action', form) === 'Yes';
  const time = Form.useWatch('performed_at', form);
  const home = Form.useWatch('home', form);
  const mandatory = archive
    ? [{ required: true, message: '归档前请填写此项' }]
    : undefined;
  const guidance = [home?.program, home?.precautions, home?.feedback].some(
    (v) => v?.trim(),
  )
    ? mandatory
    : undefined;
  return (
    <>
      <div className={css.grid}>
        <Form.Item
          label={`实际联系时间 · ${timezone}`}
          name="performed_at"
          rules={mandatory}
        >
          <DatePicker
            showTime
            format="YYYY-MM-DD HH:mm:ss"
            placeholder="按实际发生时间填写"
          />
        </Form.Item>
        <Form.Item label="联系渠道" name="method" rules={mandatory}>
          <Select options={choices(methods)} />
        </Form.Item>
      </div>
      <Form.Item label="联系结果" name="outcome" rules={mandatory}>
        <Radio.Group options={choices(S.outcomes)} />
      </Form.Item>
      {time && time.format('YYYY-MM-DD') < due && (
        <ProFormText
          name="early_reason"
          rules={mandatory}
          label="提前随访原因"
          fieldProps={{ maxLength: 2000 }}
        />
      )}
      {result === 'NoAnswer' ? (
        <Alert type="info" title="未接通将保留本次尝试，归档后任务仍待随访。" />
      ) : (
        result && (
          <>
            <div className={css.grid}>
              <Form.Item label="联系对象" name="respondent" rules={mandatory}>
                <Select
                  options={choices(people).filter(
                    (o) => !connected || o.value !== 'NotReached',
                  )}
                />
              </Form.Item>
              <Form.Item
                label="已核实对象身份"
                name="identity_confirmed"
                rules={
                  archive && connected
                    ? [
                        {
                          validator: (_, v) =>
                            v === true
                              ? Promise.resolve()
                              : Promise.reject(
                                  new Error('成功联系须核实对象身份'),
                                ),
                        },
                      ]
                    : mandatory
                }
              >
                <Radio.Group
                  options={[
                    { label: '是', value: true },
                    { label: '否', value: false },
                  ]}
                />
              </Form.Item>
            </div>
            {['Other', 'Guardian'].includes(respondent) && (
              <ProFormText
                name="relationship"
                rules={mandatory}
                label="与患者关系"
                fieldProps={{ maxLength: 200 }}
              />
            )}
            {!connected && (
              <Alert
                type="warning"
                title="归档后此节点将作为未完成关闭，后续可在计划内安排补访。"
              />
            )}
          </>
        )
      )}
      {connected &&
        questions.map((q) => (
          <Form.Item
            name={['answers', q.key]}
            key={q.key}
            label={q.label}
            required={q.required}
            extra={
              q.scale
                ? `${q.scale.minimum} ${q.scale.lower_label} — ${q.scale.maximum} ${q.scale.upper_label}，步长 ${q.scale.step}`
                : undefined
            }
          >
            {Answer({ question: q })}
          </Form.Item>
        ))}
      <ProFormTextArea
        name="summary"
        rules={mandatory}
        label={connected ? '随访结论' : '联系情况或未完成原因'}
        fieldProps={{ maxLength: 4000, rows: 2 }}
      />
      {connected && (
        <>
          <Form.Item name="needs_action" rules={mandatory} label="后续处置">
            <Radio.Group
              options={choices(needs).filter((x) => x.value !== 'NotAssessed')}
            />
          </Form.Item>
          {verified &&
            ['Patient', 'Guardian', 'Other'].includes(respondent) && (
              <div className={css.guidance}>
                <strong>居家康复指导</strong>
                <p>按实际沟通填写。登记指导时请同时记录内容与注意事项。</p>
                <div className={css.grid}>
                  <ProFormTextArea
                    name={['home', 'program']}
                    rules={guidance}
                    label="实际指导内容"
                    fieldProps={{ rows: 2, maxLength: 2000 }}
                  />
                  <ProFormTextArea
                    name={['home', 'precautions']}
                    rules={guidance}
                    label="注意事项"
                    fieldProps={{ rows: 2, maxLength: 2000 }}
                  />
                </div>
                <ProFormTextArea
                  name={['home', 'feedback']}
                  label="执行反馈"
                  fieldProps={{ rows: 2, maxLength: 2000 }}
                />
              </div>
            )}
          {follow && (
            <>
              <ProFormTextArea
                name="action_plan"
                rules={mandatory}
                label="后续处置安排"
                fieldProps={{ maxLength: 4000, rows: 2 }}
              />
              {revisit ? (
                <Alert
                  type="info"
                  title="已有待核对的复诊提醒，请先办理原提醒。"
                />
              ) : (
                <Form.Item
                  label="复诊提醒日期（选填）"
                  name="revisit_on"
                  extra="归档后进入本人站内待办，不自动预约或通知患者。"
                >
                  <DatePicker minDate={time || undefined} />
                </Form.Item>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
function AttemptForm({ data, actions }: { data: S.Task; actions: S.Actions }) {
  const { task: t, draft, snapshot } = data;
  const [form] = Form.useForm();
  const [changed, mark] = useState(false);
  const [discard, toggle] = useState(false);
  const v = draft?.values;
  const goRecord = (receipt: S.Receipt): S.Target => ({
    kind: 'Record',
    name: receipt.target_name,
  });
  return (
    <>
      <ProCard
        title={draft ? '继续填写记录草稿' : '登记实际联系'}
        size="small"
        variant="outlined"
      >
        <ProForm
          submitter={false}
          dateFormatter={false}
          form={form}
          disabled={actions.busy || discard}
          initialValues={{
            ...v,
            performed_at: v?.performed_at ? dayjs(v.performed_at) : null,
            revisit_on: v?.revisit_on ? dayjs(v.revisit_on) : null,
          }}
          onValuesChange={(changes) => {
            resetContact(changes, form);
            mark(true);
            actions.dirty();
          }}
          onFinish={async (f) => {
            const values = contactValues(f);
            await actions.write('save_record', {
              followup_task: t.name,
              values,
              ...(draft ? S.version(draft.record) : {}),
            });
            return false;
          }}
        >
          <ContactFields
            timezone={actions.options.timezone}
            due={t.due_on}
            questions={snapshot.questions}
          />
          <div className={css.footer}>
            {draft && (
              <Button danger disabled={changed} onClick={() => toggle(true)}>
                弃用草稿
              </Button>
            )}
            <Button
              htmlType="submit"
              loading={actions.busy}
              type={changed || !draft ? 'primary' : 'default'}
            >
              保存记录草稿
            </Button>
          </div>
        </ProForm>
      </ProCard>
      {draft && discard && (
        <Reason
          danger
          title="确认弃用"
          hint="弃用理由"
          actions={actions}
          onSubmit={(reason) =>
            actions.write('discard_record', {
              ...S.version(draft.record),
              reason,
            })
          }
        >
          <Button onClick={() => actions.guard(() => toggle(false))}>
            取消弃用
          </Button>
        </Reason>
      )}
      {draft && !changed && !discard && (
        <div className={css.footer}>
          <small>归档后无法修改，请核对实际联系结果。</small>
          <Button
            type="primary"
            disabled={actions.busy}
            onClick={() =>
              actions.write(
                'submit_record',
                S.version(draft.record),
                draft.record.outcome === 'NoAnswer' ? undefined : goRecord,
              )
            }
          >
            确认归档
          </Button>
        </div>
      )}
    </>
  );
}
export function TaskView({
  data,
  actions,
}: {
  data: S.Task;
  actions: S.Actions;
}) {
  const { task: t, capabilities: c, plan } = data;
  const [date, set] = useState<dayjs.Dayjs | null>(null);
  const [change, show] = useState(false);
  const reopen = t.status === 'Not Completed';
  const adjust =
    plan.status === 'Active' &&
    data.source_valid &&
    !data.draft &&
    ((t.status === 'Pending' && (c.can_manage || c.can_record)) ||
      (reopen && c.can_manage));
  return (
    <>
      <Identity
        name={data.current_patient_name}
        patient={t.patient}
        company={t.company}
        source={data.inpatient_record}
        extra={<Status value={t.status} />}
      />
      <ProCard
        size="small"
        title={t.node_label}
        extra={
          adjust ? (
            <Button onClick={() => actions.guard(() => show(!change))}>
              {change ? '返回任务' : reopen ? '安排补访' : '延期'}
            </Button>
          ) : null
        }
        variant="outlined"
      >
        <p>
          {t.due_on} · {plan.title} ·{' '}
          {data.people[t.assigned_to] || t.assigned_to}
        </p>
        {c.can_record && (
          <>
            <p>联系依据　{plan.contact_basis}</p>
            <p>
              授权可见电话　
              {data.contact.mobile || data.contact.phone || '暂无'}
            </p>
          </>
        )}
        {t.closed_reason && <p>{t.closed_reason}</p>}
        {!data.source_valid && (
          <Alert type="warning" title={data.source_error || '请核对出院来源'} />
        )}
        {data.history.length > 0 && (
          <Space wrap>
            <small>联系历史</small>
            {data.history
              .filter((x) => x.status !== 'Draft')
              .map((h) => (
                <Button
                  size="small"
                  key={h.name}
                  onClick={() => actions.go({ kind: 'Record', name: h.name })}
                >
                  {h.performed_at?.slice(0, 16)} ·{' '}
                  {h.status === 'Discarded' ? '已弃用' : S.outcomes[h.outcome]}
                </Button>
              ))}
          </Space>
        )}
        {data.history_has_more && <small>更多历史请在随访记录中查询。</small>}
      </ProCard>
      {change && adjust && (
        <Reason
          title={reopen ? '确认补访' : '确认延期'}
          hint="调整原因"
          actions={actions}
          onSubmit={(reason) =>
            actions.write('change_task', {
              ...S.version(t),
              action: reopen ? 'reopen' : 'reschedule',
              due_on: date?.format('YYYY-MM-DD'),
              reason,
            })
          }
        >
          <Form.Item label="调整日期" name="date" rules={[{ required: true }]}>
            <DatePicker
              minDate={dayjs(actions.options.server_time)}
              onChange={(v) => set(v)}
            />
          </Form.Item>
        </Reason>
      )}
      {c.can_record && !change && (
        <div>
          <AttemptForm data={data} actions={actions} />
        </div>
      )}
    </>
  );
}
