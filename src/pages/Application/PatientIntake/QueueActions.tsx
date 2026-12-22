import { ScheduleOutlined } from '@ant-design/icons';
import {
  ModalForm,
  ProFormCheckbox,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Button, Dropdown, Space, Tag } from 'antd';
import { useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { post } from '../ChargeCatalog/service';
import { references } from '../PatientVisits/service';
import { ClinicalTitle } from './ClinicalSection';
import { PatientIdentity } from './PatientIdentity';

export type Flow = {
  ticket?: string;
  version?: string;
  arrival?: string;
  called?: string;
  event?: string;
  at?: string;
};
export type QueuePatient = {
  key: string;
  name: string;
  patient: string;
  patient_name: string;
  company: string;
  department?: string;
  practitioner_name?: string;
  modified: string;
  flow?: Flow;
  actions?: string[];
  kind: 'outpatient' | 'inpatient';
  date: string;
  time?: string;
};
export const queueActions: Record<string, string> = {
  arrive: '确认签到',
  call: '叫号',
  recall: '再次叫号',
  priority: '优先安排',
  tail: '移至队尾',
  miss: '过号',
  absent: '标记未到',
  requeue: '重新排队',
  withdraw: '退诊',
  redirect: '调整医生',
  redirect_signed: '调整医生',
  ward_accept: '接收住院康复',
};
const notes: Record<string, string> = {
  arrive: '请现场核对患者身份及本次门诊，确认患者已到达。',
  call: '将在护士和医生的候诊队列标记已叫号，请现场呼叫患者。',
  recall: '更新呼叫时间，请再次现场呼叫患者。',
  priority: '将该患者排在普通候诊患者之前。',
  tail: '保留签到记录，按本次操作时间排至队尾。',
  miss: '患者未响应叫号，重新排队前无法开始接诊。',
  absent: '患者尚未到达。当天到达后可重新排队。',
  requeue: '请核实患者在场。将按当前时间排到队尾。',
  withdraw:
    '仅撤回尚未接诊的登记。原记录和操作原因会保留，不处理退费，退诊后须重新登记。',
  redirect: '将按新医生的科室更新接诊安排。已签到的患者保留到诊记录。',
  ward_accept:
    '只记录本次住院康复接收方式。不会办理入出院、创建医嘱或产生费用。',
};
function localVoice() {
  return window.speechSynthesis
    ?.getVoices()
    .find((v) => v.localService && /^zh(-|_)/i.test(v.lang));
}

function announce(ticket: string, fallback: () => void) {
  try {
    const voice = localVoice();
    if (!voice || !/^[0-9]+$/.test(ticket) || window.speechSynthesis.speaking)
      return fallback();
    const speech = new SpeechSynthesisUtterance(
      `请 ${ticket.split('').join(' ')} 号患者到诊室就诊`,
    );
    speech.voice = voice;
    speech.lang = voice.lang;
    speech.onerror = fallback;
    window.speechSynthesis.speak(speech);
  } catch {
    fallback();
  }
}

type Values = {
  speak?: boolean;
  reason?: string;
  doctor?: string;
  mode?: string;
};
export default function QueueActions({
  row,
  done,
  compact,
  disabled,
  modes,
}: {
  row: QueuePatient;
  done: () => void;
  compact?: boolean;
  disabled?: boolean;
  modes?: string[];
}) {
  const [op, setOp] = useState<{
    name: string;
    row: QueuePatient;
    id: string;
  }>();
  const [error, fail] = useState('');
  const writing = useRef(false);
  const { message } = App.useApp();
  const actions = row.actions || [];
  const first = actions[0];
  function start(name: string) {
    fail('');
    setOp({ name, row, id: crypto.randomUUID() });
  }
  const request = async (v: Values) => {
    if (!op || writing.current) return false;
    const { row: r, name, id } = op;
    writing.current = true;
    fail('');
    try {
      const target = {
        key: r.key,
        modified: r.modified,
        patient: r.patient,
        request_id: id,
      };
      const receipt = await post<{
        key: string;
        ticket?: string;
        replayed?: boolean;
      }>(
        modes ? 'ward_intake' : 'outpatient_queue',
        modes ? 'receive' : 'change',
        modes
          ? { ...target, mode: v.mode, reason: v.reason }
          : {
              ...target,
              action: name,
              version: r.flow?.version || '',
              reason: v.reason || '',
              doctor: v.doctor || '',
            },
      );
      if (receipt.key !== r.key) throw new Error('回执与就诊不一致');
      const ticket = receipt.ticket;
      message.success(
        ticket
          ? `${queueActions[name]}已办理 · 候诊号 ${ticket}`
          : `${queueActions[name]}已办理`,
      );
      if (
        v.speak &&
        (name === 'call' || name === 'recall') &&
        ticket &&
        !receipt.replayed
      ) {
        announce(ticket, () =>
          message.warning('本机未能播报，请现场呼叫候诊号。'),
        );
      }
      setOp(undefined);
      done();
      return true;
    } catch (e) {
      fail(errorMessage(e));
      return false;
    } finally {
      writing.current = false;
    }
  };
  const menu = (compact ? actions : actions.slice(1)).map((name) => ({
    key: name,
    label: queueActions[name],
    danger: name === 'withdraw',
    onClick: () => start(name),
  }));
  if (!first && !op) return null;
  return (
    <>
      {!compact && first && (
        <Button
          size="small"
          disabled={disabled}
          type={
            ['arrive', 'call', 'ward_accept'].includes(first)
              ? 'primary'
              : 'default'
          }
          onClick={() => start(first)}
        >
          {queueActions[first]}
        </Button>
      )}
      {menu.length > 0 && (
        <Dropdown trigger={['click']} menu={{ items: menu }}>
          <Button
            disabled={disabled}
            type="link"
            size="small"
            aria-label={`候诊操作 ${row.name}`}
          >
            {compact ? '候诊' : '更多'}
          </Button>
        </Dropdown>
      )}
      {op && (
        <ModalForm<Values>
          key={op.id}
          title={
            <ClinicalTitle icon={<ScheduleOutlined />}>
              {' '}
              {queueActions[op.name]}
            </ClinicalTitle>
          }
          width={510}
          open
          modalProps={{ destroyOnHidden: true, mask: { closable: false } }}
          onOpenChange={(open) => {
            if (!open && !writing.current) setOp(undefined);
          }}
          submitter={{
            searchConfig: { submitText: queueActions[op.name] },
            submitButtonProps: { danger: op.name === 'withdraw' },
          }}
          onFinish={request}
        >
          <PatientIdentity
            name={op.row.patient_name}
            patient={op.row.patient}
            kind={op.row.kind}
            visit={op.row.name}
            spaced
          />
          <Space wrap style={{ marginBottom: 12 }}>
            {op.row.flow?.ticket && (
              <Tag color="cyan">候诊号 {op.row.flow.ticket}</Tag>
            )}
            <Tag>{op.row.company}</Tag>
            {op.row.department} · {op.row.practitioner_name} · {op.row.date}{' '}
            {op.row.time?.slice(0, 5)}
          </Space>
          <Alert
            type={op.name === 'withdraw' ? 'warning' : 'info'}
            showIcon
            title={notes[op.name]}
            style={{ marginBottom: 14 }}
          />
          {['call', 'recall'].includes(op.name) &&
            op.row.flow?.ticket &&
            localVoice() && (
              <ProFormCheckbox name="speak">
                本机朗读候诊号（不含姓名）
              </ProFormCheckbox>
            )}
          {op.name === 'redirect' && (
            <ProFormSelect
              name="doctor"
              label="改派接诊医生"
              showSearch
              request={async ({ keyWords }) =>
                (
                  await references('practitioner', {
                    patient: op.row.patient,
                    company: op.row.company,
                    keyword: keyWords || '',
                  })
                ).map((d) => ({
                  ...d,
                  label: [d.label, d.department].filter(Boolean).join(' · '),
                }))
              }
              rules={[{ required: true }]}
            />
          )}
          {modes && (
            <ProFormSelect
              name="mode"
              label="康复方式"
              options={modes}
              rules={[{ required: true }]}
            />
          )}
          {!['arrive', 'call', 'recall'].includes(op.name) && (
            <ProFormTextArea
              name="reason"
              label={modes ? '接收说明' : '办理原因'}
              rules={[{ required: true, whitespace: true }]}
              fieldProps={{ rows: 3, maxLength: 500, showCount: true }}
            />
          )}
          {error && (
            <Alert
              type="error"
              showIcon
              title={error}
              description="请核对办理条件。如其他人员已处理，请关闭后刷新列表。"
            />
          )}
        </ModalForm>
      )}
    </>
  );
}
