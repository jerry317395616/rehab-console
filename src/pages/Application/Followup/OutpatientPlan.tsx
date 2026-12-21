import {
  ProCard,
  ProForm,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  DatePicker,
  Form,
  Space,
  Spin,
  Tag,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { confirmProps } from '../DoctorWorkstation/ClinicalSurface';
import type { Activity, Context } from '../PatientOutcome/service';
import * as S from './outpatient';
import {
  ContactFields,
  type ContactInput,
  contactValues,
  Home,
  methods,
  needs,
  people,
  resetContact,
} from './Record';
import { outcomes } from './service';
import css from './styles.module.css';

const required = [{ required: true, message: '请填写此项' }];
const submitLabels: Record<S.Action, string> = {
  ...S.actions,
  review: '确认处理提醒',
  contact: '确认归档随访记录',
  schedule: '确认安排',
  withdraw: '确认停止联系',
  close: '确认结束计划',
};
function historyEntry(row: S.Entry) {
  const v = row.values;
  return (
    <div className={css.event}>
      <Space wrap>
        <strong>{S.actions[row.action]}</strong>
        <small>
          {row.at} · {row.actor}
        </small>
      </Space>
      {row.title && (
        <p>
          {row.title} · {row.purpose}
          <br />
          联系依据　{row.basis}
        </p>
      )}
      {row.reason && <p>{row.reason}</p>}
      {v && (
        <>
          <p>
            {v.performed_at} · {methods[v.method || '']} ·{' '}
            {people[v.respondent || '']} · {outcomes[v.outcome || '']} ·{' '}
            {v.identity_confirmed ? '已核实身份' : '未核实身份'}　
            {v.relationship}
          </p>
          <p>{v.summary}</p>
          <p>{needs[v.needs_action || '']}</p>
          {v.early_reason && <p>提前原因　{v.early_reason}</p>}
          <Home data={v.home} />
          {v.action_plan && <p>后续处置　{v.action_plan}</p>}
          {v.revisit_on && <Tag>复诊提醒 {v.revisit_on}</Tag>}
        </>
      )}
      {row.reviewed_on && (
        <p>
          提醒日期 {row.reviewed_on} ·{' '}
          {row.visit_checked
            ? '已核对复诊接诊记录'
            : '已处理提醒，未关联复诊记录'}
        </p>
      )}
      {row.due_on && <Tag>计划联系 {row.due_on}</Tag>}
    </div>
  );
}

function fields(action: S.Action, data: S.Detail) {
  const today = dayjs(data.now).startOf('day');
  if (action === 'draft')
    return (
      <>
        <div className={css.grid}>
          <ProFormText
            label="随访名称"
            name="title"
            rules={required}
            fieldProps={{ maxLength: 140 }}
          />
          <Form.Item name="due_on" label="首次联系日期" rules={required}>
            <DatePicker minDate={today} />
          </Form.Item>
        </div>
        <ProFormTextArea
          label="随访重点"
          name="purpose"
          rules={required}
          fieldProps={{ maxLength: 2000, rows: 2 }}
          placeholder="需要了解的恢复情况、居家指导及复诊安排"
        />
        <ProFormTextArea
          label="允许联系的依据及授权记录"
          name="basis"
          rules={required}
          fieldProps={{ maxLength: 2000, rows: 2 }}
          placeholder="按实际取得的授权填写"
        />
        <small>保存为草稿，另行核对启用后才进入待办。</small>
      </>
    );
  if (action === 'activate')
    return (
      <Alert
        type="info"
        showIcon
        title="启用后由本次接诊医师随访，待办仅在医生站提醒。"
      />
    );
  if (action === 'contact')
    return (
      <>
        <ContactFields
          archive
          timezone={data.timezone}
          due={data.plan?.due_on || ''}
          revisit={data.plan?.revisit_on}
        />
        <Form.Item noStyle shouldUpdate>
          {({ getFieldValue }) =>
            ['Completed', 'NoAnswer'].includes(getFieldValue('outcome')) ? (
              <Form.Item
                name="next_on"
                label="下次联系日期（选填）"
                extra="成功联系后留空可结束本次待办。未接通且留空时保留原待办。"
              >
                <DatePicker minDate={today} />
              </Form.Item>
            ) : null
          }
        </Form.Item>
      </>
    );
  return (
    <>
      {action === 'schedule' && (
        <Form.Item name="due_on" label="下次联系日期" rules={required}>
          <DatePicker minDate={today} />
        </Form.Item>
      )}
      {action === 'review' && (
        <ProFormText
          name="encounter"
          label="已提交的复诊接诊编号（选填）"
          placeholder="仅核对实际联系后同一患者、同机构的门诊接诊"
          fieldProps={{ maxLength: 140 }}
          extra="留空只记录提醒处理结果，不代表患者已复诊。"
        />
      )}
      {action === 'withdraw' && (
        <Alert
          type="warning"
          showIcon
          title="停止后撤下本计划的待联系和复诊提醒，保留历史，不能再启用。"
        />
      )}
      <ProFormTextArea
        name="reason"
        label={
          action === 'review'
            ? '复诊提醒处理说明'
            : action === 'close'
              ? '随访总结'
              : action === 'withdraw'
                ? '停止联系原因'
                : '安排或调整原因'
        }
        rules={required}
        fieldProps={{ maxLength: 2000, rows: 3 }}
      />
    </>
  );
}

type Props = { scope: Context; report: (v: Activity) => void };
export default function OutpatientPlan(props: Props) {
  const { patient, encounter, episode } = props.scope;
  return (
    <Plan key={JSON.stringify([patient, encounter, episode])} {...props} />
  );
}
function Plan({ scope, report }: Props) {
  const { patient, encounter, episode } = scope;
  const { message, modal } = App.useApp();
  const [data, set] = useState<S.Detail>();
  const [error, fail] = useState('');
  const [tick, reload] = useState(0);
  const [mode, choose] = useState<S.Action>();
  const [activity, update] = useState<Activity>('idle');
  const [form] = Form.useForm();
  const sending = useRef(false);
  const last = useRef<{ body: string; id: string } | undefined>(undefined);
  const busy = activity === 'saving';
  function mark(v: Activity) {
    update(v);
    report(v);
  }
  function reset(action?: S.Action) {
    choose(action);
    fail('');
    mark('idle');
    last.current = undefined;
  }
  function guard(fn: () => void) {
    if (busy) return;
    if (activity === 'dirty')
      modal.confirm({
        ...confirmProps,
        title: '放弃尚未保存的随访内容？',
        okText: '放弃修改',
        cancelText: '继续填写',
        onOk: fn,
      });
    else fn();
  }
  function refresh() {
    guard(() => {
      reset();
      reload((x) => x + 1);
    });
  }
  useEffect(() => {
    let live = true;
    set(undefined);
    S.load({ patient, encounter, episode })
      .then((r) => {
        if (!live) return;
        if (!S.matches({ patient, encounter, episode }, r))
          throw new Error('疗程已变化，请重新核对。');
        set(r);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [patient, encounter, episode, tick]);
  if (!data)
    return error ? (
      <Alert
        showIcon
        type="warning"
        title="暂时无法办理门诊随访"
        description={error}
        action={<Button onClick={refresh}>重试</Button>}
      />
    ) : (
      <Spin />
    );
  const plan = data.plan;
  const editing = mode || (!plan ? 'draft' : undefined);
  const allowed: S.Action[] = !plan
    ? []
    : plan.status === 'Draft'
      ? ['activate', 'draft', 'withdraw']
      : plan.status === 'Active'
        ? [
            ...(plan.due_on ? ['contact' as const] : []),
            ...(plan.revisit_on ? ['review' as const] : []),
            'schedule',
            ...(!plan.due_on && !plan.revisit_on ? ['close' as const] : []),
            'withdraw',
          ]
        : [];
  async function send(
    input: ContactInput & {
      title: string;
      purpose: string;
      basis: string;
      due_on: dayjs.Dayjs;
      next_on?: dayjs.Dayjs;
      reason: string;
      encounter: string;
      confirmed: boolean;
    },
  ) {
    if (!data || !editing || sending.current) return;
    const fields =
      editing === 'draft'
        ? {
            title: input.title,
            purpose: input.purpose,
            basis: input.basis,
            due_on: input.due_on.format('YYYY-MM-DD'),
          }
        : editing === 'activate'
          ? { confirmed: input.confirmed }
          : editing === 'contact'
            ? {
                values: contactValues(input),
                confirmed: input.confirmed,
                next_on: ['Completed', 'NoAnswer'].includes(input.outcome || '')
                  ? input.next_on?.format('YYYY-MM-DD') || null
                  : null,
              }
            : {
                reason: input.reason,
                ...(editing === 'schedule'
                  ? { due_on: input.due_on.format('YYYY-MM-DD') }
                  : {}),
                ...(editing === 'review'
                  ? { encounter: input.encounter?.trim() || '' }
                  : {}),
              };
    const payload = {
      patient,
      encounter,
      episode,
      version: data.modified,
      expected: plan?.modified,
      action: editing,
      fields,
    };
    const body = JSON.stringify(payload);
    if (last.current?.body !== body)
      last.current = { body, id: crypto.randomUUID() };
    sending.current = true;
    fail('');
    mark('saving');
    try {
      const result = await S.change({ ...payload, request: last.current.id });
      if (
        !S.matches(scope, result) ||
        result.physician !== data.physician ||
        !result.plan
      )
        throw new Error('回执与当前患者或疗程不符。');
      set(result);
      reset();
      message.success('随访资料已保存');
    } catch (e) {
      fail(errorMessage(e));
      mark('dirty');
    } finally {
      sending.current = false;
    }
  }
  const label = (action: S.Action) =>
    action === 'draft'
      ? '修改草稿'
      : action === 'activate'
        ? '核对启用'
        : action === 'schedule' && plan?.due_on
          ? '调整日期'
          : S.actions[action];
  return (
    <div className={css.stack}>
      <div className={css.identity}>
        <div>
          <strong>{data.patient_name}</strong>　{patient} · {data.company}
          <br />
          {data.course} · {episode} · 接诊 {encounter.slice(3)}
        </div>
        <Space wrap>
          <Tag color={plan?.status === 'Active' ? 'cyan' : 'default'}>
            {plan ? S.status[plan.status] : '待建计划'}
          </Tag>
          <Button size="small" disabled={busy} onClick={refresh}>
            刷新计划
          </Button>
        </Space>
      </div>
      <small>
        本次接诊医师 {data.physician} · 结案 {data.closed_at.slice(0, 16)} ·
        医院时区 {data.timezone}
      </small>
      {plan && (
        <ProCard title={plan.title} variant="outlined" size="small">
          <Space wrap>
            {plan.due_on && (
              <Tag
                color={
                  plan.status === 'Active' &&
                  plan.due_on < data.now.slice(0, 10)
                    ? 'warning'
                    : 'processing'
                }
              >
                联系日期 {plan.due_on}
              </Tag>
            )}
            {plan.revisit_on && (
              <Tag color="orange">复诊提醒 {plan.revisit_on}</Tag>
            )}
          </Space>
          <p>随访重点　{plan.purpose}</p>
          <p>联系依据　{plan.basis}</p>
          {data.masked_phone && <p>登记电话（脱敏）　{data.masked_phone}</p>}
          <Space wrap>
            {allowed.map((a, i) => (
              <Button
                type={i === 0 ? 'primary' : 'default'}
                key={a}
                danger={a === 'withdraw'}
                disabled={busy || editing === a}
                onClick={() => guard(() => reset(a))}
              >
                {label(a)}
              </Button>
            ))}
          </Space>
        </ProCard>
      )}
      {editing && (
        <ProCard
          variant="outlined"
          size="small"
          title={editing === 'draft' ? '门诊随访计划' : label(editing)}
          extra={
            plan ? (
              <Button
                size="small"
                disabled={busy}
                onClick={() => guard(() => reset())}
              >
                取消操作
              </Button>
            ) : null
          }
        >
          <ProForm
            key={editing + tick}
            form={form}
            scrollToFirstError={{ block: 'center' }}
            preserve={false}
            clearOnDestroy
            submitter={false}
            disabled={busy}
            dateFormatter={false}
            initialValues={
              editing === 'draft'
                ? {
                    title: plan?.title || data.course + '随访',
                    purpose: plan?.purpose,
                    basis: plan?.basis,
                    due_on: plan?.due_on ? dayjs(plan.due_on) : null,
                  }
                : {}
            }
            onValuesChange={(changes) => {
              if (editing === 'contact') resetContact(changes, form);
              if (!('confirmed' in changes))
                form.setFieldValue('confirmed', false);
              mark('dirty');
            }}
            onFinish={async (v) => {
              await send(v);
              return false;
            }}
          >
            {fields(editing, data)}
            {editing !== 'draft' && (
              <Form.Item
                name="confirmed"
                valuePropName="checked"
                rules={[
                  {
                    validator: (_, v) =>
                      v === true
                        ? Promise.resolve()
                        : Promise.reject(new Error('请先完成核对')),
                  },
                ]}
              >
                <Checkbox>
                  {editing === 'activate'
                    ? '已核对本次接诊、随访计划和允许联系患者的依据'
                    : editing === 'contact'
                      ? '已核对本次联系及处置，归档后不可修改'
                      : '已核对患者、疗程及本次操作'}
                </Checkbox>
              </Form.Item>
            )}
            {error && (
              <Alert
                type="error"
                showIcon
                title={error}
                description="内容仍保留，请核对后重试。"
              />
            )}
            <div className={css.footer}>
              <Button
                type="primary"
                danger={editing === 'withdraw'}
                loading={busy}
                htmlType="submit"
              >
                {submitLabels[editing]}
              </Button>
            </div>
          </ProForm>
        </ProCard>
      )}
      {!!data.history.length && (
        <ProCard
          size="small"
          title={`随访历史 · ${data.history.length}`}
          variant="outlined"
        >
          {data.history.map((row) => (
            <div key={row.sequence}>{historyEntry(row)}</div>
          ))}
        </ProCard>
      )}
    </div>
  );
}
