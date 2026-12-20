import {
  ArrowLeftOutlined,
  CheckCircleFilled,
  FormOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Checkbox,
  ConfigProvider,
  Empty,
  Modal,
  Progress,
  Result,
  Spin,
  Tag,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import ui from './index.module.css';

type Row = {
  invitation: string;
  company: string;
  patient_name: string;
  due: string;
  title: string;
  status: 'invite' | 'return' | 'draft' | 'submitted';
};
type Home = { rows: Row[]; csrf_token: string };
type Sheet = Row & {
  version: string;
  notice: string;
  saved: string;
  reason?: string;
  ready: boolean;
  choices: (number | null)[];
  items: {
    index: number;
    title: string;
    labels: string[];
    required: boolean;
  }[];
};
type Write = Pick<Sheet, 'invitation' | 'version' | 'notice' | 'choices'> & {
  confirmed: true;
  submit: boolean;
  request_id: string;
};
const states = {
  invite: '待填写',
  draft: '继续填写',
  return: '请重新核对',
  submitted: '待医护核对',
};
const portal = '/rehab-patient';

// This route uses a patient-only session. Never redirect patients to the employee login.
async function request<T>(
  method: string,
  data?: Write,
  csrf?: string,
): Promise<T> {
  const response = await fetch(
    '/api/method/rehab.assessment_self.patient_' + method,
    {
      credentials: 'same-origin',
      cache: 'no-store',
      referrerPolicy: 'same-origin',
      signal: AbortSignal.timeout(25000),
      ...(data
        ? {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Frappe-CSRF-Token': csrf || '',
            },
            body: JSON.stringify({ data }),
          }
        : {}),
    },
  );
  if (!response.ok) throw response.status;
  const { message } = await response.json();
  if (!message) throw 502;
  return message;
}

function SelfAssessment() {
  const [rows, list] = useState<Row[]>([]);
  const [sheet, update] = useState<Sheet>();
  const [current, go] = useState<number>();
  const [accepted, consent] = useState(false);
  const [review, check] = useState(false);
  const [confirm, ask] = useState(false);
  const [busy, loading] = useState(true);
  const [error, fail] = useState('');
  const [retry, hold] = useState<Write>();
  const token = useRef('');
  const serial = useRef(0);
  const sending = useRef(false);
  const home = async () => {
    const key = ++serial.current;
    loading(true);
    fail('');
    update(undefined);
    list([]);
    hold(undefined);
    consent(false);
    ask(false);
    check(false);
    try {
      const out = await request<Home>('home');
      if (serial.current !== key) return;
      token.current = out.csrf_token;
      list(out.rows);
    } catch (e) {
      if (serial.current === key) reject(e);
    } finally {
      if (serial.current === key) loading(false);
    }
  };
  const reject = (e: unknown, pending?: Write) => {
    if (e === 401 || e === 403 || e === 400) {
      update(undefined);
      list([]);
      hold(undefined);
      token.current = '';
      fail('登录或本人授权已失效，请返回「我的康复」重新登录并核对授权。');
      return;
    }
    if (e === 409 || e === 417 || e === 404 || e === 422) {
      update(undefined);
      list([]);
      hold(undefined);
      fail(
        '任务、答案或有效期已变化，请重新加载并核对。如仍无法填写，请联系医护人员。',
      );
      return;
    }
    hold(pending);
    fail(
      pending
        ? '未能确认本次保存结果，请检查网络后重试。'
        : '暂时无法读取自评，请检查网络后重试。',
    );
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: initialize once per portal mount
  useEffect(() => {
    void home();
    return () => {
      serial.current++;
    };
  }, []);
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => {
      if (sending.current || retry) e.preventDefault();
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('beforeunload', guard);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('beforeunload', guard);
      window.removeEventListener('pageshow', restore);
    };
  }, [retry]);
  const open = async (r: Row) => {
    const key = ++serial.current;
    loading(true);
    fail('');
    try {
      const out = await request<Sheet>(
        'form?invitation=' + encodeURIComponent(r.invitation),
      );
      if (serial.current !== key) return;
      update(out);
      go(
        out.items?.find((i) => out.choices[i.index] === null)?.index ??
          out.items?.[0]?.index,
      );
    } catch (e) {
      if (serial.current === key) reject(e);
    } finally {
      if (serial.current === key) loading(false);
    }
  };
  const save = async (data: Write) => {
    if (sending.current || !accepted) return;
    const key = ++serial.current;
    sending.current = true;
    loading(true);
    fail('');
    ask(false);
    try {
      const out = await request<Sheet>('save', data, token.current);
      if (serial.current !== key) return;
      update(out);
      hold(undefined);
      if (
        out.status !== 'submitted' &&
        !out.items.some((i) => i.index === current)
      )
        go(out.items[0]?.index);
    } catch (e) {
      if (serial.current === key) reject(e, data);
    } finally {
      sending.current = false;
      if (serial.current === key) loading(false);
    }
  };
  const send = (submit: boolean, choices = sheet?.choices) => {
    if (sheet && choices && !busy && !retry)
      void save({
        invitation: sheet.invitation,
        version: sheet.version,
        notice: sheet.notice,
        confirmed: true,
        choices,
        submit,
        request_id: crypto.randomUUID(),
      });
  };
  const items = sheet?.items || [];
  const picked = retry?.choices || sheet?.choices || [];
  const idx = items.findIndex((i) => i.index === current);
  const item = items[idx];
  const done = items.filter((i) => picked[i.index] != null).length;
  const blocked = busy || !!retry;
  const change = (index?: number) => {
    check(index === undefined);
    go(index);
    window.scrollTo(0, 0);
  };
  return (
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      theme={{
        token: {
          colorPrimary: '#08766a',
          borderRadius: 10,
          fontSize: 16,
          controlHeight: 46,
        },
      }}
    >
      <div className={ui.page}>
        <header>
          <a href={portal}>
            <ArrowLeftOutlined aria-hidden /> 我的康复
          </a>
          <strong>我的自评</strong>
          {sheet ? (
            <Button type="text" disabled={blocked} onClick={home}>
              返回列表
            </Button>
          ) : (
            <Button
              type="text"
              icon={<ReloadOutlined />}
              disabled={busy}
              onClick={home}
            >
              刷新
            </Button>
          )}
        </header>
        <main>
          {error && (
            <Alert
              showIcon
              type="error"
              title={error}
              action={
                <Button
                  onClick={() => (retry ? save(retry) : home())}
                  disabled={busy}
                >
                  {retry ? '重试保存' : '重新加载'}
                </Button>
              }
            />
          )}
          {!sheet ? (
            busy ? (
              <div className={ui.empty}>
                <Spin /> 正在读取自评
              </div>
            ) : (
              !error && (
                <>
                  <h1>我的自评任务</h1>
                  {rows.length === 0 ? (
                    <div className={ui.empty}>
                      <Empty description="暂无可填写或待核对的自评" />
                      <p>收到医护人员的邀请后，在这里填写。</p>
                    </div>
                  ) : (
                    rows.map((r) => (
                      <section key={r.invitation}>
                        <Tag color={r.status === 'return' ? 'orange' : 'cyan'}>
                          {states[r.status]}
                        </Tag>
                        <h2>{r.title}</h2>
                        <p>
                          {r.patient_name} · {r.company} · 截止 {r.due}
                        </p>
                        <Button type="primary" onClick={() => open(r)}>
                          {r.status === 'submitted'
                            ? '查看状态'
                            : r.status === 'draft'
                              ? '继续填写'
                              : '查看并填写'}
                        </Button>
                      </section>
                    ))
                  )}
                </>
              )
            )
          ) : (
            <>
              <div className={ui.meta}>
                <FormOutlined aria-hidden /> {sheet.company} ·{' '}
                {sheet.patient_name} · 截止 {sheet.due}
              </div>
              <h1>{sheet.title}</h1>
              {sheet.status === 'submitted' ? (
                <section>
                  <Result
                    status="success"
                    title="已提交，等待医护人员核对"
                    subTitle={
                      '提交时间 ' +
                      sheet.saved.slice(0, 16) +
                      '。如需修改，请联系医护人员。'
                    }
                    extra={
                      <Button type="primary" onClick={home}>
                        查看其他任务
                      </Button>
                    }
                  />
                </section>
              ) : (
                <>
                  {sheet.reason && (
                    <Alert
                      showIcon
                      type="warning"
                      title="医护人员请您重新核对"
                      description={sheet.reason}
                    />
                  )}
                  {!accepted ? (
                    <section>
                      <h2>填写前请确认</h2>
                      <p>{sheet.notice}</p>
                      <Checkbox
                        checked={confirm}
                        onChange={(e) => ask(e.target.checked)}
                      >
                        我已阅读并同意以上内容
                      </Checkbox>
                      <Button
                        type="primary"
                        block
                        disabled={!confirm}
                        onClick={() => {
                          ask(false);
                          consent(true);
                        }}
                      >
                        进入填写
                      </Button>
                    </section>
                  ) : (
                    <>
                      <section>
                        <div className={ui.line}>
                          <strong>
                            {review
                              ? '核对答案'
                              : '第 ' +
                                (idx + 1) +
                                ' / ' +
                                items.length +
                                ' 题'}
                          </strong>
                          <span role="status">
                            {busy
                              ? '保存中…'
                              : retry
                                ? '保存未确认'
                                : sheet.status === 'draft'
                                  ? '草稿已保存'
                                  : '已答 ' + done + ' 题'}
                          </span>
                        </div>
                        <Progress
                          percent={Math.round(
                            (100 * done) / Math.max(1, items.length),
                          )}
                          showInfo={false}
                          strokeColor="#08766a"
                        />
                        {review ? (
                          <>
                            <p>
                              已答 {done} / {items.length}{' '}
                              题。点选题目可以修改。
                            </p>
                            {items.map((q, n) => (
                              <button
                                type="button"
                                className={ui.row}
                                key={q.index}
                                disabled={blocked}
                                onClick={() => change(q.index)}
                              >
                                <span>
                                  {n + 1}. {q.title}
                                </span>
                                <b>
                                  {q.labels[picked[q.index] ?? -1] ??
                                    (q.required ? '必填，尚未作答' : '未作答')}
                                </b>
                              </button>
                            ))}
                            {!sheet.ready && (
                              <Alert
                                type="warning"
                                showIcon
                                title="尚未达到提交要求，请补充未答题目。"
                              />
                            )}
                            <div className={ui.actions}>
                              <Button
                                disabled={blocked}
                                onClick={() => change(items[0]?.index)}
                              >
                                返回填写
                              </Button>
                              <Button
                                disabled={blocked || !sheet.ready}
                                type="primary"
                                onClick={() => ask(true)}
                              >
                                提交自评
                              </Button>
                            </div>
                            <Modal
                              title="确认提交本次自评？"
                              open={confirm}
                              onCancel={() => ask(false)}
                              onOk={() => send(true)}
                              okText="确认提交"
                              cancelText="再核对一下"
                            >
                              <p>
                                {sheet.patient_name} · {sheet.title}
                              </p>
                              提交后由负责本次评估的医护人员核对，您将不能自行修改。
                            </Modal>
                          </>
                        ) : (
                          item && (
                            <>
                              <h2>{item.title}</h2>
                              <p>
                                请选择一项 · {item.required ? '必填' : '可跳过'}
                              </p>
                              {item.labels.map((label, i) => {
                                const selected = picked[item.index] === i;
                                return (
                                  <button
                                    type="button"
                                    key={label}
                                    className={ui.option}
                                    aria-pressed={selected}
                                    disabled={blocked}
                                    onClick={() => {
                                      if (selected && item.required) return;
                                      const choices = picked.slice();
                                      choices[item.index] = selected ? null : i;
                                      send(false, choices);
                                    }}
                                  >
                                    {selected ? (
                                      <CheckCircleFilled aria-hidden />
                                    ) : (
                                      <i />
                                    )}
                                    {label}
                                  </button>
                                );
                              })}
                              <div className={ui.actions}>
                                <Button
                                  disabled={!idx || blocked}
                                  onClick={() => change(items[idx - 1]?.index)}
                                >
                                  上一题
                                </Button>
                                <Button
                                  type="primary"
                                  disabled={
                                    blocked ||
                                    (item.required &&
                                      picked[item.index] == null)
                                  }
                                  onClick={() => change(items[idx + 1]?.index)}
                                >
                                  {idx === items.length - 1
                                    ? '核对答案'
                                    : '下一题'}
                                </Button>
                              </div>
                            </>
                          )
                        )}
                      </section>
                      {!review && (
                        <Button
                          block
                          type="text"
                          disabled={blocked}
                          onClick={() => change()}
                        >
                          查看全部答案
                        </Button>
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </main>
      </div>
    </ConfigProvider>
  );
}
export default SelfAssessment;
