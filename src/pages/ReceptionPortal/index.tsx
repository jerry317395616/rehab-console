import {
  CalendarOutlined,
  CheckCircleFilled,
  FullscreenOutlined,
  MedicineBoxFilled,
  SoundOutlined,
} from '@ant-design/icons';
import {
  ProCard,
  ProForm,
  ProFormCheckbox,
  ProFormRadio,
  ProFormText,
} from '@ant-design/pro-components';
import { Alert, Button, Result, Spin } from 'antd';
import { useEffect, useRef, useState } from 'react';
import css from './index.module.css';

type Panel = {
  kind: 'screen' | 'register' | 'arrive';
  company: string;
  department: string;
  day: string;
  updated?: string;
  tickets?: { number: string; at: string }[];
};
type FormValues = {
  first_name: string;
  dob?: string;
  sex?: string;
  confirm?: boolean;
};
type Receipt = { ticket?: string; number?: string };

async function request<T>(
  token: string,
  action: string,
  fields: object = {},
): Promise<T> {
  if (!/^[\w-]{43}$/.test(token)) throw Error('invalid');
  const response = await fetch('/api/method/rehab.intake_pass.portal', {
    method: 'POST',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ data: { token, action, ...fields } }),
  });
  if (!response.ok) throw Error(response.status === 403 ? 'invalid' : 'failed');
  const { message } = await response.json();
  if (!message) throw Error('failed');
  return message;
}

function Display({ panel }: { panel: Panel }) {
  const [current, ...previous] = panel.tickets || [];
  return (
    <main className={css.board}>
      <header>
        <div>
          <MedicineBoxFilled /> {panel.company} · {panel.department}
        </div>
        <div>
          {panel.updated?.slice(0, 16)}
          {document.fullscreenEnabled && (
            <Button
              type="text"
              aria-label="切换全屏"
              icon={<FullscreenOutlined />}
              onClick={() => {
                if (document.fullscreenElement) void document.exitFullscreen();
                else void document.documentElement.requestFullscreen();
              }}
            />
          )}
        </div>
      </header>
      <div className={css.hero}>
        <div>
          <SoundOutlined /> {current ? '请以下号码前往诊室' : '正在候诊'}
        </div>
        <strong>{current?.number || '—'}</strong>
        <div>
          {current ? '请携带就诊凭证，配合身份核对' : '请留意屏幕和现场叫号'}
        </div>
      </div>
      <section>
        <h2>近期叫号</h2>
        <div className={css.calls}>
          {previous.map((t) => (
            <div key={t.number}>
              <b>{t.number}</b>
              <small>{t.at.slice(11, 16)}</small>
            </div>
          ))}
          {!previous.length && <span>暂无其他叫号</span>}
        </div>
      </section>
      <footer>仅展示近 5 分钟内仍在呼叫的号码，过号请联系登记台</footer>
    </main>
  );
}

export default function ReceptionPortal() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [panel, show] = useState<Panel>();
  const [issue, fail] = useState('');
  const [receipt, finish] = useState<Receipt>();
  const [attempt, retry] = useState(0);
  const writing = useRef(false);
  useEffect(() => {
    if (window.location.hash)
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname,
      );
    let live = true;
    let timer: number | undefined;
    async function load() {
      if (document.hidden || !live) return;
      try {
        const next = await request<Panel>(token, 'open');
        if (!live) return;
        show(next);
        fail('');
        if (next.kind === 'screen') timer = window.setTimeout(load, 5000);
      } catch (e) {
        if (!live) return;
        show(undefined);
        const invalid = e instanceof Error && e.message === 'invalid';
        fail(
          invalid
            ? '服务码已失效，请联系登记台重新生成'
            : '暂时无法连接，请稍后重试',
        );
        if (!invalid) timer = window.setTimeout(load, 10000);
      }
    }
    void load();
    const visibility = () => {
      window.clearTimeout(timer);
      if (!document.hidden) retry((i) => i + 1);
      else show(undefined);
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      live = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [token, attempt]);
  useEffect(() => {
    if (!receipt) return;
    const clear = () => window.location.replace(window.location.pathname);
    const timer = window.setTimeout(clear, 90000);
    return () => window.clearTimeout(timer);
  }, [receipt]);
  if (panel?.kind === 'screen') return <Display panel={panel} />;
  const registering = panel?.kind === 'register';
  return (
    <main className={css.page}>
      <div className={css.shell}>
        <div className={css.brand}>
          <MedicineBoxFilled /> {panel?.company || '康复门诊'}
        </div>
        <ProCard className={css.card}>
          {receipt ? (
            <Result
              icon={<CheckCircleFilled style={{ color: '#19796e' }} />}
              title={receipt.ticket ? '签到成功' : '预登记已提交'}
              subTitle={
                <>
                  {receipt.ticket ? '您的候诊号' : '您的核对码'}
                  <strong className={css.number}>
                    {receipt.ticket || receipt.number}
                  </strong>
                  {receipt.ticket
                    ? '请留意现场叫号。'
                    : '请到登记台出示核对码，完成身份核验和正式登记。'}
                </>
              }
              extra={
                <Button
                  onClick={() =>
                    window.location.replace(window.location.pathname)
                  }
                >
                  清除本次信息
                </Button>
              }
            />
          ) : !panel ? (
            issue ? (
              <Result
                status="warning"
                title={issue}
                extra={
                  <Button onClick={() => retry((v) => v + 1)}>重试</Button>
                }
              />
            ) : (
              <Spin />
            )
          ) : (
            <>
              <h1>{registering ? '自助预登记' : '门诊签到'}</h1>
              <p className={css.context}>
                <CalendarOutlined /> {panel.day}　{panel.department}
              </p>
              <ProForm<FormValues>
                submitter={{
                  resetButtonProps: false,
                  searchConfig: {
                    submitText: registering ? '提交预登记' : '确认到诊',
                  },
                  submitButtonProps: { block: true, size: 'large' },
                }}
                onFinish={async (v) => {
                  if (writing.current || !v.confirm) return false;
                  writing.current = true;
                  fail('');
                  try {
                    const first_name = v.first_name.trim();
                    const answer = await request<Receipt>(token, panel.kind, {
                      confirm: true,
                      ...(registering
                        ? { profile: { first_name, sex: v.sex, dob: v.dob } }
                        : { name: first_name }),
                    });
                    if (registering ? !answer.number : !answer.ticket)
                      throw Error('failed');
                    finish(answer);
                    return true;
                  } catch {
                    fail(
                      '未能确认办理结果，请核对资料。若已提交或服务码失效，请联系登记台核对。',
                    );
                    return false;
                  } finally {
                    writing.current = false;
                  }
                }}
              >
                <ProFormText
                  name="first_name"
                  label="患者姓名"
                  placeholder="请输入患者真实姓名"
                  fieldProps={{
                    autoComplete: 'off',
                    maxLength: 80,
                    size: 'large',
                  }}
                  rules={[
                    {
                      required: true,
                      whitespace: true,
                      message: '请填写患者姓名',
                    },
                  ]}
                />
                {registering && (
                  <>
                    <ProFormRadio.Group
                      name="sex"
                      label="性别"
                      options={[
                        { value: 'Male', label: '男' },
                        { value: 'Female', label: '女' },
                        { value: 'Other', label: '其他' },
                      ]}
                      rules={[{ required: true, message: '请选择性别' }]}
                    />
                    <ProFormText
                      name="dob"
                      label="出生日期"
                      fieldProps={{
                        type: 'date',
                        max: panel.day,
                        size: 'large',
                        autoComplete: 'off',
                      }}
                      rules={[{ required: true, message: '请填写出生日期' }]}
                    />
                  </>
                )}
                <ProFormCheckbox
                  name="confirm"
                  rules={[
                    {
                      validator: (_, checked) =>
                        checked
                          ? Promise.resolve()
                          : Promise.reject(new Error('请先核对并确认')),
                    },
                  ]}
                >
                  {registering
                    ? '本人或监护人已核对资料，同意本院用于本次门诊登记。待核对资料暂存 2 小时。'
                    : '本人或监护人确认患者已到达本次就诊科室。'}
                </ProFormCheckbox>
                {issue && (
                  <Alert
                    type="warning"
                    title={issue}
                    style={{ marginBottom: 12 }}
                  />
                )}
              </ProForm>
            </>
          )}
        </ProCard>
        <p className={css.foot}>
          {receipt
            ? '本页将在 90 秒后清除办理结果'
            : '如需帮助，请联系现场登记人员'}
        </p>
      </div>
    </main>
  );
}
