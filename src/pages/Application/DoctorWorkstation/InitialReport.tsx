import {
  CheckCircleFilled,
  ClockCircleOutlined,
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
import { Invite, Opinions } from '../AssessmentWorkstation/Coordination';
import { errorMessage } from '../ChargeCatalog/feedback';
import { post } from '../ChargeCatalog/service';
import ui from '../Evaluation.module.css';
import AssessmentHeader from './AssessmentHeader';
import { clinicalText } from './ClinicalOverview';
import * as A from './initial';
import type { Activity } from './pathway';
import { Changes, detail, Propose } from './ReportHistory';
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
          <div key={r.name} style={{ breakInside: 'avoid' }}>
            <b>
              {r.title}　{r.total_score ?? '—'} 分
            </b>
            　{r.assessed_at?.slice(0, 16)}　{r.submitted_by}　{r.name}
            <br />
            {r.purpose && (
              <>
                评估要求　{r.purpose}
                <br />
              </>
            )}
            {r.conclusion}　{r.recommendations}
            <br />
            {r.scale_version && '量表指纹 ' + r.scale_version.slice(0, 10)}　
            {r.rule_result?.grades?.total?.label}
            <br />
            {r.rule_result?.dimensions
              ?.map((d) => d.label + ' ' + d.score)
              .join('　')}
            <Opinions team={r.team} />
          </div>
        ))}
        <h3>功能障碍清单</h3>
        {data.report?.problems.map((p) => (
          <p key={p.source + p.title}>
            {p.selected ? '☑' : '□'} {p.title}　{p.source}
            <br />
            {p.observation}　{detail(p)}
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
  const [outstandingOnly, filterOutstanding] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  const [data, set] = useState<A.ReportState>();
  const [amending, amend] = useState(false);
  const [proposing, propose] = useState(false);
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
    amend(false);
    propose(false);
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
  const outstanding = (data?.rows.length ?? 0) - done.length;
  const canFilter = outstanding > 0 && done.length > 0;
  const results =
    canFilter && outstandingOnly
      ? data?.rows.filter((row) => row.status !== 'Completed')
      : data?.rows;
  function firstGap() {
    if (!data?.rows.length) return { reason: '请先开立初评任务' };
    if (data.checks?.length) return { reason: '请处理报告中的核对提示' };
    if (outstanding) return { reason: '还有 ' + outstanding + ' 项初评未完成' };
    if (!content.problems.length)
      return { reason: '请添加功能问题', field: '添加功能问题' };
    for (const [index, p] of content.problems.entries()) {
      const n = index + 1;
      if (!p.title.trim())
        return {
          reason: '请填写第 ' + n + ' 项功能问题',
          field: '功能问题 ' + n,
        };
      if (!p.observation.trim())
        return {
          reason: '请补充第 ' + n + ' 项基线表现',
          field: '基线表现 ' + n,
        };
      if (p.diagnosis_code?.trim() && !p.rehab_diagnosis?.trim())
        return {
          reason: '请补充第 ' + n + ' 项康复诊断或清空编码',
          field: '康复诊断 ' + n,
        };
    }
    if (!selected.length)
      return { reason: '请勾选至少一项功能问题', field: '纳入目标 1' };
    if (!content.conclusion.trim())
      return { reason: '请填写综合评定结论', field: fields.conclusion };
    return undefined;
  }
  const gap = firstGap();
  const ready = !gap;
  const locate = () => {
    const field = reportRef.current?.querySelector<HTMLElement>(
      `[aria-label="${gap?.field}"]`,
    );
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  };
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
  const readonly =
    (!!data?.confirmed && !amending) || !context.can_open || busy;
  const cancelAmend = () => {
    if (data?.report) {
      edit(data.report);
      identify(data.report.problems.map(() => crypto.randomUUID()));
    }
    mark(false);
    fail('');
    amend(false);
    onActivity('idle');
  };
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
      <div className={ui.screen} ref={reportRef}>
        <AssessmentHeader context={context} />
        {error && <Alert title={error} type="error" showIcon />}
        {!data && !error && <Spin />}
        {preview && (
          <PrintPreview data={preview} close={() => show(undefined)} />
        )}
        {data && (
          <>
            {proposing && (
              <Propose
                state={data}
                content={content}
                close={() => propose(false)}
                done={() => {
                  propose(false);
                  cancelAmend();
                  message.success('更正申请已提交，可在版本记录查看处理情况');
                  reload((n) => n + 1);
                }}
              />
            )}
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
                <Space wrap>
                  <Changes
                    state={data}
                    refresh={() => reload((n) => n + 1)}
                    disabled={busy || dirty}
                  />
                  {data.confirmed && !amending && context.can_open && (
                    <Button
                      disabled={busy || !!data.checks?.length}
                      onClick={() => amend(true)}
                    >
                      申请更正
                    </Button>
                  )}
                  {data.confirmed && !amending && (
                    <Button
                      icon={<PrinterOutlined />}
                      onClick={prepare}
                      loading={busy}
                    >
                      打印预览 / 导出 PDF
                    </Button>
                  )}
                </Space>
              </div>
            </div>
            {data.stale && (
              <Alert
                showIcon
                type="warning"
                title="初评来源已变化，旧版不再作为当前基线。请重新核对量表和评定内容。"
              />
            )}
            <div className={ui.two + ' ' + ui.report}>
              <section className={ui.pane}>
                {amending && (
                  <Alert
                    type="info"
                    showIcon
                    title="更正编辑中 · 原评定继续生效"
                    description="仅更正综合意见与功能问题。原始量表评分保持锁定，提交后须由其他获授权的医师审核。"
                  />
                )}
                {!!data.checks?.length && (
                  <Alert
                    showIcon
                    type="warning"
                    title="确认前需处理"
                    description={data.checks.map((t) => <div key={t}>{t}</div>)}
                  />
                )}
                <ProCard
                  title="量表评定结果"
                  extra={
                    <Space wrap size={4}>
                      {canFilter && (
                        <Button
                          size="small"
                          type="text"
                          aria-pressed={outstandingOnly}
                          onClick={() => filterOutstanding((value) => !value)}
                        >
                          {outstandingOnly
                            ? '查看全部'
                            : '只看未完成（' + outstanding + '）'}
                        </Button>
                      )}
                      <Tag color="cyan">
                        {done.length} / {data.rows.length} 项已完成
                      </Tag>
                    </Space>
                  }
                  headerBordered
                >
                  {!data.rows.length && (
                    <Empty description="本次就诊尚无初评任务，请先开立初期评估。" />
                  )}
                  {results?.map((r) => (
                    <div
                      key={r.name}
                      className={ui.reportResult}
                      data-complete={r.status === 'Completed'}
                    >
                      <div className={ui.resultHead}>
                        {r.status === 'Completed' ? (
                          <CheckCircleFilled aria-label="已完成" />
                        ) : (
                          <ClockCircleOutlined aria-hidden />
                        )}
                        <div>
                          <strong>{r.title}</strong>
                          <small>
                            {r.status === 'Completed'
                              ? [
                                  r.name,
                                  r.assessed_at?.slice(0, 16),
                                  r.submitted_by,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')
                              : r.name}
                          </small>
                        </div>
                        {r.status === 'Completed' ? (
                          <Space>
                            <b>
                              {r.total_score == null
                                ? '—'
                                : r.total_score + ' 分'}
                            </b>
                            {inspect && (
                              <Button
                                type="link"
                                size="small"
                                onClick={() => inspect(r.name)}
                              >
                                查看详情
                              </Button>
                            )}
                          </Space>
                        ) : (
                          <Tag color="gold">
                            {r.status === 'Assigned' ? '待评估' : '填写中'}
                          </Tag>
                        )}
                      </div>
                      {r.purpose && (
                        <div className={ui.note}>评估要求　{r.purpose}</div>
                      )}
                      {r.status === 'Completed' && r.rule_result && (
                        <div>
                          {r.rule_result.grades?.total?.label}　
                          {r.rule_result.dimensions
                            ?.map((d) => d.label + ' ' + d.score)
                            .join('　')}
                        </div>
                      )}
                      <Invite
                        data={data}
                        row={r}
                        disabled={dirty || readonly}
                        refresh={() => reload((n) => n + 1)}
                      />
                      {r.status === 'Completed' && (
                        <details>
                          <summary>查看结论与建议</summary>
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
                    每项关联已完成的初评。勾选后可将功能问题与康复诊断带入目标，保留就诊原诊断。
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
                          label: [
                            r.title,
                            r.total_score == null ? '—' : r.total_score + ' 分',
                            r.name,
                          ].join(' · '),
                          value: r.name,
                        }))}
                      />
                      <div className={ui.compare}>
                        <label htmlFor={'diagnosis' + problemIds[i]}>
                          <small>康复诊断</small>
                          <Input
                            id={'diagnosis' + problemIds[i]}
                            aria-label={'康复诊断 ' + (i + 1)}
                            maxLength={160}
                            placeholder={
                              readonly ? '未记录' : '选填，由医师确认'
                            }
                            readOnly={readonly}
                            value={p.rehab_diagnosis || ''}
                            status={
                              p.diagnosis_code?.trim() &&
                              !p.rehab_diagnosis?.trim()
                                ? 'error'
                                : undefined
                            }
                            onChange={(e) =>
                              problem(i, { rehab_diagnosis: e.target.value })
                            }
                          />
                        </label>
                        <label htmlFor={'diagnosisCode' + problemIds[i]}>
                          <small>院内诊断编码</small>
                          <Input
                            id={'diagnosisCode' + problemIds[i]}
                            aria-label={'院内诊断编码 ' + (i + 1)}
                            maxLength={40}
                            placeholder={
                              readonly ? '未记录' : '选填，按院内目录填写'
                            }
                            readOnly={readonly}
                            value={p.diagnosis_code || ''}
                            onChange={(e) =>
                              problem(i, { diagnosis_code: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      {p.diagnosis_code?.trim() &&
                        !p.rehab_diagnosis?.trim() && (
                          <div role="alert">
                            确认前请补充康复诊断名称或清空编码。
                          </div>
                        )}
                      {!readonly &&
                        i > 0 &&
                        !p.rehab_diagnosis &&
                        !p.diagnosis_code &&
                        content.problems[i - 1].rehab_diagnosis?.trim() && (
                          <Button
                            size="small"
                            type="link"
                            onClick={() => {
                              const prev = content.problems[i - 1];
                              problem(i, {
                                rehab_diagnosis: prev.rehab_diagnosis,
                                diagnosis_code: prev.diagnosis_code,
                              });
                            }}
                          >
                            沿用上一项康复诊断
                          </Button>
                        )}
                      <div className={ui.problemFields}>
                        {(
                          [
                            [
                              'domain',
                              '功能分类',
                              [
                                '运动功能',
                                '平衡功能',
                                '日常生活',
                                '认知沟通',
                                '言语吞咽',
                                '活动与参与',
                                '环境因素',
                                '其他',
                              ],
                            ],
                            [
                              'severity',
                              '障碍程度',
                              ['轻度', '中度', '重度', '完全受限', '待评定'],
                            ],
                            ['priority', '优先级', ['高', '中', '低']],
                          ] as const
                        ).map(([field, label, options]) => (
                          <label key={field} htmlFor={field + problemIds[i]}>
                            <small>{label}</small>
                            <Select
                              id={field + problemIds[i]}
                              aria-label={label + ' ' + (i + 1)}
                              placeholder="请选择"
                              disabled={readonly}
                              value={p[field]}
                              allowClear
                              onChange={(v) => problem(i, { [field]: v })}
                              options={options.map((v) => ({
                                label: v,
                                value: v,
                              }))}
                            />
                          </label>
                        ))}
                      </div>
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
                      <div className={ui.compare}>
                        {(
                          [
                            ['demand', '患者及家属诉求'],
                            ['followup', '后续改善与跟踪安排'],
                          ] as const
                        ).map(([field, label]) => (
                          <label key={field} htmlFor={field + problemIds[i]}>
                            <small>{label}</small>
                            <Input.TextArea
                              readOnly={readonly}
                              maxLength={500}
                              id={field + problemIds[i]}
                              aria-label={label + ' ' + (i + 1)}
                              placeholder="选填"
                              value={p[field]}
                              autoSize={{ minRows: 1, maxRows: 5 }}
                              onChange={(e) =>
                                problem(i, { [field]: e.target.value })
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </ProCard>
              </section>
              <aside className={ui.pane}>
                <ProCard title="本次就诊参考" headerBordered>
                  <div className={ui.reference}>
                    <span>就诊诊断</span>
                    {clinicalText(context.visit.values?.diagnosis) ||
                      '暂无可见诊断'}
                  </div>
                  <div className={ui.reference}>
                    <span>就诊原因</span>
                    {clinicalText(context.visit.values?.rehab_visit_reason) ||
                      clinicalText(context.visit.values?.symptoms) ||
                      '—'}
                  </div>
                  <div className={ui.reference}>
                    <span>过敏信息</span>
                    {context.allergy?.state === 'recorded'
                      ? context.allergy.text || '请核对原记录'
                      : '暂无可见记录，请另行核对'}
                  </div>
                  <small>
                    供本次评定核对，需写入报告的内容请在下方确认填写。
                  </small>
                </ProCard>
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
                {gap && (!data.confirmed || amending) && (
                  <>
                    <span className={ui.gap}>{gap.reason}</span>
                    {gap.field && !readonly && (
                      <Button type="link" size="small" onClick={locate}>
                        去填写
                      </Button>
                    )}
                  </>
                )}
              </span>
              {amending ? (
                <Space>
                  <Popconfirm
                    title="放弃本次更正内容？"
                    disabled={!dirty}
                    onConfirm={cancelAmend}
                  >
                    <Button
                      onClick={() => {
                        if (!dirty) cancelAmend();
                      }}
                    >
                      取消更正
                    </Button>
                  </Popconfirm>
                  <Button
                    type="primary"
                    disabled={!ready || !dirty || readonly}
                    onClick={() => propose(true)}
                  >
                    提交更正申请
                  </Button>
                </Space>
              ) : data.confirmed ? (
                <Button
                  type="primary"
                  onClick={goals}
                  disabled={!context.can_open || busy || !!data.checks?.length}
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
