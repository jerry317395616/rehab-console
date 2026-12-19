import {
  DeleteOutlined,
  FileTextOutlined,
  PlusOutlined,
  PrinterOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { post } from '../ChargeCatalog/service';
import ui from '../Evaluation.module.css';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import * as A from './initial';
import type { Activity } from './pathway';
import type { Context } from './service';

const fields = {
  request: '患者诉求',
  conclusion: '综合评定结论',
  recommendations: '康复建议',
  precautions: '风险与注意事项',
};
const blank: A.Content = {
  problems: [],
  request: '',
  conclusion: '',
  recommendations: '',
  precautions: '',
};
type Prepared = A.ReportState & { patient_name: string; company: string };

function PrintPreview({ data, close }: { data: Prepared; close: () => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  const print = () => {
    const frame = document.createElement('iframe');
    frame.title = '综合评定打印';
    frame.style.cssText = 'position:fixed;width:0;height:0;border:none';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win || !sheet.current) {
      frame.remove();
      return;
    }
    doc.body.appendChild(sheet.current.cloneNode(true));
    doc.title = '初期康复综合评定报告';
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 60000);
  };
  return (
    <Modal
      open
      title="打印预览"
      width={830}
      onCancel={close}
      cancelText="关闭"
      okText="打印 / 另存为 PDF"
      onOk={print}
    >
      <div
        ref={sheet}
        style={{
          padding: 24,
          color: '#182633',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          lineHeight: 1.7,
          fontSize: 14,
        }}
      >
        <h2 style={{ textAlign: 'center' }}>
          {data.company}　初期康复综合评定报告
        </h2>
        <p>
          {data.patient_name}　患者编号 {data.patient}　就诊 {data.key.slice(3)}
        </p>
        <p>
          报告 {data.number}　确认医师 {data.author}　
          {data.saved_at?.slice(0, 19)}
        </p>
        <hr />
        {data.rows.map((r) => (
          <p key={r.name} style={{ breakInside: 'avoid' }}>
            <b>
              {r.title}　{r.total_score ?? '—'} 分
            </b>
            　{r.assessed_at?.slice(0, 16)}　{r.submitted_by}　{r.name}
            <br />
            {r.conclusion}
          </p>
        ))}
        <h3>功能障碍清单</h3>
        {data.report?.problems.map((p) => (
          <p key={p.source + p.title}>
            {p.selected ? '☑' : '□'} {p.title}　{p.source}
            <br />
            {p.observation}
          </p>
        ))}
        {Object.entries(fields).map(([k, v]) => (
          <p key={k}>
            <b>{v}</b>　{data.report?.[k as keyof typeof fields] || '—'}
          </p>
        ))}
      </div>
    </Modal>
  );
}

export default function InitialReport({
  context,
  onActivity,
  close,
  goals,
  inspect,
}: {
  inspect?: (id: string) => void;
  context: Context;
  onActivity: (a: Activity) => void;
  close: () => void;
  goals: () => void;
}) {
  const { message } = App.useApp();
  const { patient, key } = context.context;
  const visit = context.visit.row;
  const [data, set] = useState<A.ReportState>();
  const [preview, show] = useState<Prepared>();
  const [problemIds, identify] = useState<string[]>([]);
  const [content, edit] = useState<A.Content>(blank);
  const [error, fail] = useState('');
  const [busy, lock] = useState(false);
  const [dirty, mark] = useState(false);
  const [tick, reload] = useState(0);
  const retry = useRef<{ body: string; id: string } | undefined>(undefined);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail('');
    A.report({ patient, key })
      .then((value) => {
        if (live) {
          set(value);
          identify(value.report?.problems.map(() => crypto.randomUUID()) || []);
          edit(value.report || blank);
          mark(false);
          onActivity('idle');
        }
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [patient, key, tick, onActivity]);
  const done = data?.rows.filter((r) => r.status === 'Completed') || [];
  const selected = content.problems.filter((p) => p.selected);
  const ready =
    !!data?.rows.length &&
    done.length === data.rows.length &&
    !!content.conclusion.trim() &&
    selected.length > 0 &&
    content.problems.every((p) => p.title.trim() && p.observation.trim());
  const change = (patch: Partial<A.Content>) => {
    if (patch.problems && patch.problems.length !== content.problems.length) {
      identify(
        patch.problems.map(
          (p) => problemIds[content.problems.indexOf(p)] || crypto.randomUUID(),
        ),
      );
    }
    edit({ ...content, ...patch });
    mark(true);
    fail('');
    onActivity('dirty');
  };
  const problem = (index: number, patch: Partial<A.Problem>) =>
    change({
      problems: content.problems.map((p, i) =>
        i === index ? { ...p, ...patch } : p,
      ),
    });
  const save = async (confirm: boolean) => {
    if (!data || busy || data.confirmed) return;
    const payload = {
      patient,
      key,
      version: data.version,
      report: content,
      confirm,
    };
    const body = JSON.stringify(payload);
    if (retry.current?.body !== body)
      retry.current = { body, id: crypto.randomUUID() };
    lock(true);
    onActivity('saving');
    fail('');
    try {
      const next = A.verify(
        await A.saveReport({ ...payload, request_id: retry.current.id }),
        { patient, key },
      );
      if (!next.report || next.confirmed !== confirm)
        throw Error('未能核对保存结果，请重新载入');
      set(next);
      edit(next.report);
      mark(false);
      onActivity('idle');
      message.success(
        confirm
          ? '综合评定已确认，请在疗程中选择功能问题制定目标'
          : '综合评定草稿已保存',
      );
      if (confirm) goals();
    } catch (e) {
      fail(errorMessage(e));
      onActivity(dirty ? 'dirty' : 'idle');
    } finally {
      lock(false);
    }
  };
  const prepare = async () => {
    if (busy || !data?.confirmed) return;
    lock(true);
    onActivity('saving');
    fail('');
    try {
      const printed = await post<Prepared>(
        'initial_assessment',
        'prepare_print',
        {
          patient,
          key,
          version: data.version,
          request_id: crypto.randomUUID(),
        },
      );
      A.verify(printed, { patient, key });
      if (printed.version !== data.version || !printed.confirmed)
        throw Error('打印版本不匹配');
      show(printed);
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      lock(false);
      onActivity('idle');
    }
  };
  const readonly = !!data?.confirmed || !context.can_open || busy;
  const refresh = (
    <Button
      disabled={busy}
      onClick={() => {
        if (!dirty) reload((n) => n + 1);
      }}
    >
      重新载入
    </Button>
  );
  return (
    <Drawer
      open
      size="100vw"
      title={
        <Space>
          <FileTextOutlined />
          综合评定报告
        </Space>
      }
      styles={{
        body: { padding: 0, display: 'flex', flexDirection: 'column' },
      }}
      onClose={close}
      keyboard={!busy}
      closable={!busy}
      extra={
        dirty ? (
          <Popconfirm
            title="放弃未保存内容并重新载入？"
            onConfirm={() => reload((n) => n + 1)}
          >
            {refresh}
          </Popconfirm>
        ) : (
          refresh
        )
      }
    >
      <div className={ui.screen}>
        <PatientIdentity
          name={visit.patient_name}
          patient={patient}
          visit={visit.name}
          kind={visit.kind}
        >
          <span>
            {visit.department}　{visit.practitioner_name}　{visit.date}
          </span>
        </PatientIdentity>
        {error && <Alert title={error} type="error" showIcon />}
        {!data && !error && <Spin />}
        {preview && (
          <PrintPreview data={preview} close={() => show(undefined)} />
        )}
        {data && (
          <>
            <div className={ui.head}>
              <div className={ui.row}>
                <div>
                  <Space wrap>
                    <h2>初期康复综合评定报告</h2>
                    <Tag color={data.confirmed ? 'green' : 'orange'}>
                      {data.confirmed ? '已确认' : '待医师确认'}
                    </Tag>
                  </Space>
                  <div>
                    <small>
                      {data.number || '未保存'}　{data.author}　
                      {data.saved_at?.slice(0, 19)}
                    </small>
                  </div>
                </div>
                {data.confirmed && (
                  <Button
                    icon={<PrinterOutlined />}
                    onClick={prepare}
                    loading={busy}
                  >
                    打印预览 / 导出 PDF
                  </Button>
                )}
              </div>
            </div>
            {data.stale && (
              <Alert
                showIcon
                type="warning"
                title="初评来源已变化，旧版不再作为当前基线。请重新核对量表和评定内容。"
              />
            )}
            <div className={ui.two}>
              <section className={ui.pane}>
                <ProCard
                  title="量表评定结果"
                  extra={
                    <Tag color="cyan">
                      {done.length} / {data.rows.length} 项已完成
                    </Tag>
                  }
                  headerBordered
                >
                  {!data.rows.length && (
                    <Empty description="本次就诊尚无初评任务，请先开立初期评估。" />
                  )}
                  {data.rows.map((r) => (
                    <div key={r.name} className={ui.line}>
                      <div className={ui.row}>
                        <strong>{r.title}</strong>
                        {r.status === 'Completed' ? (
                          <>
                            <b>{r.total_score ?? '—'} 分</b>
                            <span>
                              {r.assessed_at?.slice(0, 16)}　{r.submitted_by}
                            </span>
                            {inspect && (
                              <Button
                                type="link"
                                size="small"
                                onClick={() => inspect(r.name)}
                              >
                                查看详情
                              </Button>
                            )}
                          </>
                        ) : (
                          <Tag>
                            {r.status === 'Assigned' ? '待评估' : '填写中'}
                          </Tag>
                        )}
                      </div>
                      <small>{r.name}</small>
                      {r.status === 'Completed' && (
                        <details>
                          <summary
                            style={{ cursor: 'pointer', color: '#107c72' }}
                          >
                            查看结论与建议
                          </summary>
                          <div className={ui.note}>
                            {r.conclusion}
                            <br />
                            {r.recommendations}
                          </div>
                        </details>
                      )}
                    </div>
                  ))}
                </ProCard>
                <ProCard
                  title={'功能障碍清单 · ' + content.problems.length}
                  extra={
                    !readonly && (
                      <Button
                        aria-label="添加功能问题"
                        icon={<PlusOutlined aria-hidden />}
                        disabled={!done.length || content.problems.length >= 30}
                        onClick={() =>
                          change({
                            problems: [
                              ...content.problems,
                              {
                                source: done[0].name,
                                title: '',
                                observation: '',
                                selected: true,
                              },
                            ],
                          })
                        }
                      >
                        添加功能问题
                      </Button>
                    )
                  }
                  headerBordered
                >
                  <small>
                    每项问题关联一份已完成的初评，勾选后可带入康复目标。
                  </small>
                  {content.problems.map((p, i) => (
                    <div key={problemIds[i]} className={ui.line}>
                      <Space.Compact block>
                        <Checkbox
                          disabled={readonly}
                          checked={p.selected}
                          aria-label={'纳入目标 ' + (i + 1)}
                          style={{ marginRight: 8 }}
                          onChange={(e) =>
                            problem(i, { selected: e.target.checked })
                          }
                        />
                        <Input
                          readOnly={readonly}
                          placeholder="填写功能问题"
                          aria-label={'功能问题 ' + (i + 1)}
                          maxLength={160}
                          value={p.title}
                          onChange={(e) =>
                            problem(i, { title: e.target.value })
                          }
                        />
                        {!readonly && (
                          <Button
                            aria-label={'移除功能问题 ' + (i + 1)}
                            icon={<DeleteOutlined />}
                            onClick={() =>
                              change({
                                problems: content.problems.filter(
                                  (_, j) => i !== j,
                                ),
                              })
                            }
                          />
                        )}
                      </Space.Compact>
                      <Select
                        style={{ width: '100%', marginBlock: 8 }}
                        disabled={readonly}
                        aria-label={'问题基线 ' + (i + 1)}
                        value={p.source}
                        onChange={(source) => problem(i, { source })}
                        options={done.map((r) => ({
                          label:
                            r.title + ' · ' + r.total_score + ' 分 · ' + r.name,
                          value: r.name,
                        }))}
                      />
                      <Input.TextArea
                        readOnly={readonly}
                        placeholder="记录该问题的具体基线表现"
                        aria-label={'基线表现 ' + (i + 1)}
                        maxLength={4000}
                        autoSize={{ minRows: 2, maxRows: 6 }}
                        value={p.observation}
                        onChange={(e) =>
                          problem(i, { observation: e.target.value })
                        }
                      />
                    </div>
                  ))}
                </ProCard>
              </section>
              <aside className={ui.pane}>
                <ProCard title="综合评定意见" headerBordered>
                  <Form layout="vertical">
                    {(Object.keys(fields) as (keyof typeof fields)[]).map(
                      (field) => (
                        <Form.Item
                          label={fields[field]}
                          key={field}
                          required={field === 'conclusion'}
                        >
                          <Input.TextArea
                            readOnly={readonly}
                            aria-label={fields[field]}
                            maxLength={4000}
                            autoSize={{
                              minRows: field === 'conclusion' ? 5 : 3,
                              maxRows: 10,
                            }}
                            value={content[field]}
                            onChange={(e) =>
                              change({ [field]: e.target.value })
                            }
                            placeholder={'填写' + fields[field]}
                          />
                        </Form.Item>
                      ),
                    )}
                  </Form>
                </ProCard>
              </aside>
            </div>
            <div className={ui.foot}>
              <span>
                已选 {selected.length} 项功能问题　
                {!ready && !data.confirmed
                  ? '确认前请完成全部初评、综合结论并勾选至少一项已填写基线的功能问题。'
                  : ''}
              </span>
              {data.confirmed ? (
                <Button
                  type="primary"
                  onClick={goals}
                  disabled={!context.can_open || busy}
                >
                  制定康复目标
                </Button>
              ) : (
                <Space>
                  <Button
                    disabled={!dirty || readonly || !data.rows.length}
                    onClick={() => save(false)}
                  >
                    保存草稿
                  </Button>
                  <Popconfirm
                    title="确认后本版综合评定将锁定，继续制定目标？"
                    description={
                      visit.patient_name + ' · ' + patient + ' · ' + visit.name
                    }
                    okText="确认评定"
                    onConfirm={() => save(true)}
                  >
                    <Button type="primary" disabled={!ready || readonly}>
                      确认评定并制定目标
                    </Button>
                  </Popconfirm>
                </Space>
              )}
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
