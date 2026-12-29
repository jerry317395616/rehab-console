import {
  BookOutlined,
  CheckCircleOutlined,
  FileAddOutlined,
  HistoryOutlined,
  PaperClipOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SaveOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Drawer,
  Empty,
  Input,
  Modal,
  Radio,
  Segmented,
  Select,
  Space,
  Spin,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { MedicalPaper } from '../MedicalPaper';
import MedicalTemplates from '../MedicalTemplates';
import PatientOutcome from '../PatientOutcome';
import { sexLabel } from '../PatientRegistration/fields';
import { formatVisitTime } from '../PatientVisits/visitTime';
import css from './Chart.module.css';
import { confirmProps } from './ClinicalSurface';
import ui from './ClinicalSurface.module.css';
import * as S from './chartService';
import { useChartTemplates } from './chartTemplates';
import WriterFrame, { ReadOnly } from './WriterFrame';

type Activity = 'idle' | 'dirty' | 'saving';
type Props = S.Bound & { onActivityChange: (v: Activity) => void };
const kinds = {
  assessment: '评估结果',
  initial_report: '综合评定',
  progress: '疗效分析',
  order: '康复医嘱',
  session: '治疗记录',
};
const text = (s: string) =>
  s
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
const emptyDraft = (identity: S.Base): S.Draft => ({
  client_id: crypto.randomUUID().replaceAll('-', ''),
  title: identity.kind === 'inpatient' ? '住院康复病程记录' : '门诊康复病历',
  html: '<p></p>',
  refs: [],
});
function details(v: S.Base) {
  return [
    v.patient_name,
    sexLabel(v.sex),
    v.age != null ? `${v.age} 岁` : '',
    v.kind === 'inpatient' ? '住院' : '门诊',
    v.date?.slice(0, 10),
    v.department,
    v.practitioner_name && `接诊 ${v.practitioner_name}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export default function PhysicianChart({
  visitStatus,
  patient,
  encounter,
  onActivityChange,
}: {
  visitStatus?: string | null;
  patient: string;
  encounter: string;
  onActivityChange: Props['onActivityChange'];
}) {
  const [tab, setTab] = useState('chart');
  const [activity, report] = useState<Activity>('idle');
  const change = (value: Activity) => {
    report(value);
    onActivityChange(value);
  };
  return (
    <>
      <Tabs
        className={ui.tabs}
        activeKey={tab}
        size="small"
        items={[
          { key: 'chart', label: '病历书写', disabled: activity !== 'idle' },
          {
            key: 'other',
            label: '医患沟通与疗程小结',
            disabled: activity !== 'idle',
          },
        ]}
        onChange={setTab}
      />
      {tab === 'chart' ? (
        <Workspace
          key={encounter}
          bound={{ key: encounter, patient }}
          onActivityChange={change}
        />
      ) : (
        <PatientOutcome
          visitStatus={visitStatus}
          initialSection="chart"
          patient={patient}
          encounterKey={encounter}
          onActivityChange={change}
        />
      )}
    </>
  );
}

function Workspace({
  bound,
  onActivityChange,
}: {
  bound: S.Bound;
  onActivityChange: Props['onActivityChange'];
}) {
  const [state, setState] = useState<S.Workspace>();
  const [attempt, retry] = useState(0);
  const [error, fail] = useState('');
  const { patient, key } = bound;
  useEffect(() => {
    let live = true;
    fail('');
    S.load({ patient, key })
      .then((value) => {
        if (!live) return;
        if (
          value?.key !== key ||
          value.patient !== patient ||
          value.identity?.patient !== patient
        )
          throw new Error('就诊不匹配');
        setState(value);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e, '当前账号未取得病历书写权限。'));
      });
    return () => {
      live = false;
    };
  }, [patient, key, attempt]);
  if (error)
    return (
      <Alert
        type="warning"
        title={error}
        showIcon
        action={<Button onClick={() => retry((v) => v + 1)}>重试</Button>}
      />
    );
  if (!state) return <Spin />;
  return (
    <Chart bound={bound} initial={state} onActivityChange={onActivityChange} />
  );
}

function Chart({
  bound,
  initial,
  onActivityChange,
}: {
  bound: S.Bound;
  initial: S.Workspace;
  onActivityChange: Props['onActivityChange'];
}) {
  const { message, modal } = App.useApp();
  const [history, setHistory] = useState(initial.history);
  const [offset, setOffset] = useState(initial.next_offset);
  const [more, setMore] = useState(false);
  async function loadOlder() {
    if (!offset || more) return;
    setMore(true);
    try {
      const page = await S.older(bound, offset);
      setHistory((entries) => [
        ...entries,
        ...page.history.filter(
          (row) => !entries.some((old) => old.note_key === row.note_key),
        ),
      ]);
      setOffset(page.next_offset);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setMore(false);
    }
  }
  const [draft, setDraft] = useState(() => emptyDraft(initial.identity));
  const [selected, setSelected] = useState<S.Detail>();
  const [current, setCurrent] = useState<S.Header>();
  const [tab, setTab] = useState(
    initial.writable &&
      !initial.history.some(
        (row) => row.encounter_key === bound.key && row.status === 'Draft',
      )
      ? 'templates'
      : 'history',
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'loading' | 'saving' | 'completing'>();
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [epoch, reset] = useState(0);
  const [proof, showProof] = useState(false);
  const [template, choose] = useState<string>();
  const picker = useChartTemplates(initial);
  const [library, manage] = useState(false);
  const picked = picker.visible.find((r) => r.value === template);
  async function finishLibrary() {
    manage(false);
    try {
      const result = await S.load(bound);
      if (
        live.current &&
        result.key === bound.key &&
        result.patient === bound.patient
      ) {
        picker.refresh(result.templates);
        choose(undefined);
        picker.change('all');
      }
    } catch (e) {
      if (live.current) message.error(errorMessage(e));
    }
  }
  const [episode, link] = useState<string>();
  const [query, search] = useState('');
  const version = useRef(0);
  const saving = useRef(false);
  const revision = useRef(0);
  const changed = useRef(false);
  const live = useRef(true);
  const locked = busy !== undefined;
  const editable = initial.writable && !selected;
  const blocked =
    draft.refs.some((v) => v.unavailable || v.changed) || !draft.title.trim();
  const activity = locked ? 'saving' : dirty ? 'dirty' : 'idle';
  const report = useRef(onActivityChange);
  report.current = onActivityChange;
  useEffect(() => {
    report.current(activity);
  }, [activity]);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  function update(patch: Partial<S.Draft>) {
    version.current++;
    changed.current = true;
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setError('');
  }
  function start(row?: S.Detail, restore = false) {
    if (row && !row.client_id) return;
    setReady(false);
    reset((n) => n + 1);
    setSelected(undefined);
    setError('');
    choose(undefined);
    link(undefined);
    version.current++;
    changed.current = restore;
    setDirty(restore);
    revision.current = row?.versions[0].revision ?? 0;
    setCurrent(row ? { ...row, ...row.versions[0] } : undefined);
    setDraft(
      row
        ? {
            client_id: row.client_id as string,
            title: row.title,
            html: row.html,
            refs: row.refs,
            template: row.template,
          }
        : emptyDraft(initial.identity),
    );
    setTab('templates');
  }
  async function open(id: string, n?: number) {
    if (locked || changed.current || saving.current) return;
    const mark = version.current;
    setBusy('loading');
    setError('');
    try {
      const row = await S.detail(bound, id, n);
      if (!live.current || version.current !== mark) return;
      if (
        row.patient !== bound.patient ||
        row.note_key !== id ||
        row.identity.patient !== bound.patient
      )
        throw new Error('病历范围不一致');
      setSelected(row);
      setTab('history');
      setReady(false);
    } catch (e) {
      if (live.current) setError(errorMessage(e));
    } finally {
      if (live.current) setBusy(undefined);
    }
  }
  async function persist(complete = false, content = draft) {
    if (saving.current || busy || !editable || !ready || blocked) return;
    const mark = version.current;
    saving.current = true;
    setBusy(complete ? 'completing' : 'saving');
    setError('');
    try {
      const result = await S.save(bound, content, revision.current, complete);
      if (!live.current) return;
      if (
        result.patient !== bound.patient ||
        result.encounter_key !== bound.key ||
        !result.revision
      )
        throw new Error('保存结果与当前就诊不一致');
      revision.current = result.revision;
      setCurrent(result);
      setHistory((rows) => [
        { ...result, title: content.title },
        ...rows.filter((r) => r.note_key !== result.note_key),
      ]);
      if (mark === version.current) {
        changed.current = false;
        setDirty(false);
      }
      if (complete) {
        message.success('病历已完成并锁定');
        setSelected({
          ...result,
          title: content.title,
          html: content.html,
          refs: content.refs,
          identity: initial.identity,
          template: content.template ?? undefined,
          editable: false,
          versions: [result],
        });
        setTab('history');
        const row = await S.detail(bound, result.note_key);
        if (
          live.current &&
          row.patient === bound.patient &&
          row.note_key === result.note_key
        )
          setSelected(row);
      }
    } catch (e) {
      if (live.current)
        setError(
          errorMessage(
            e,
            '病历保存或读取失败，请核对患者、就诊和原始资料授权。',
          ),
        );
    } finally {
      saving.current = false;
      if (live.current) setBusy(undefined);
    }
  }
  const saveLatest = useRef(persist);
  saveLatest.current = persist;
  useEffect(() => {
    if (!dirty || blocked || !ready || busy || error || !editable) return;
    const timer = window.setTimeout(() => {
      void saveLatest.current();
    }, 1800);
    return () => clearTimeout(timer);
  }, [draft, editable, dirty, blocked, ready, busy, error]);
  async function applyTemplate() {
    const choice = picked;
    if (!choice || busy || saving.current) return;
    setBusy('loading');
    setError('');
    const mark = version.current;
    try {
      const result = await S.template(
        bound,
        choice.value,
        choice.kind,
        episode,
        draft.refs,
      );
      if (!live.current) return;
      if (mark !== version.current) {
        message.info('正文已变化，请重新套用。');
        return;
      }
      picker.remember(choice);
      update({ html: result.html, template: result.template });
      setReady(false);
      reset((n) => n + 1);
    } catch (e) {
      if (live.current) setError(errorMessage(e));
    } finally {
      if (live.current) setBusy(undefined);
    }
  }
  function confirmTemplate() {
    if (!text(draft.html)) {
      void applyTemplate();
      return;
    }
    modal.confirm({
      ...confirmProps,
      title: '用模板替换当前正文？',
      content: '保留引用资料及已保存的历史版本。',
      okText: '套用模板',
      cancelText: '继续编辑',
      onOk: applyTemplate,
    });
  }
  const base = selected?.identity ?? initial.identity;
  const title = selected?.title ?? draft.title;
  const refs = selected ? (selected.refs ?? []) : draft.refs;
  const metadata = selected ? selected.template : draft.template;
  const time = formatVisitTime(base.time);
  // Only the untemplated paper needs a generated header and citation blocks.
  // Never merge them into the Writer content or the saved clinical snapshot.
  const plainRecord = useMemo(() => {
    if (metadata || (!proof && !selected)) return;
    return {
      company: base.company,
      visitDetails: [
        base.department,
        [base.date?.slice(0, 10), time].filter(Boolean).join(' '),
        base.practitioner_name && `接诊医师 ${base.practitioner_name}`,
      ]
        .filter(Boolean)
        .join('　'),
      citations: refs.map((row) => {
        if (row.unavailable) return { label: '原资料已失效或无权查看' };
        if (row.changed) return { label: '原资料已变化，请重新核对' };
        return {
          label: [kinds[row.kind], row.title, row.name]
            .filter(Boolean)
            .join(' · '),
          body: row.body,
        };
      }),
    };
  }, [metadata, proof, selected, base, time, refs]);
  const pageContext = {
    name: base.patient_name,
    patient: base.patient,
    visit: base.name,
    title,
    watermark: selected?.status === 'Completed' ? undefined : '草稿',
    plainRecord,
  };
  const status =
    busy === 'saving'
      ? '保存中…'
      : busy === 'completing'
        ? '完成中…'
        : dirty
          ? '尚未保存'
          : current
            ? `已保存 · V${current.revision} · ${current.creation.slice(11, 19)}`
            : '输入后自动保存';
  async function confirmChart() {
    if (saving.current || busy || !editable || !ready || blocked) return;
    const mark = version.current;
    let checks: Awaited<ReturnType<typeof S.checkOutpatient>> | undefined;
    if (base.kind === 'outpatient') {
      saving.current = true;
      setBusy('loading');
      try {
        checks = await S.checkOutpatient(bound, draft.html);
        if (!live.current || mark !== version.current) return;
        if (checks.unresolved) {
          setError('请填写正文并处理未替换的模板字段，再完成病历。');
          return;
        }
      } catch (e) {
        if (live.current)
          setError(errorMessage(e, '请核对本次就诊与病历读取权限。'));
        return;
      } finally {
        saving.current = false;
        if (live.current) setBusy(undefined);
      }
    }
    modal.confirm({
      ...confirmProps,
      title: '确认完成并锁定本份病历？',
      content: (
        <>
          <p>
            {details(base)} · {base.name}
          </p>
          {checks && (
            <Alert
              type={checks.review.length ? 'warning' : 'info'}
              title={checks.phase + '病历核对'}
              description={
                <>
                  {checks.review.length > 0 && (
                    <p>
                      未识别到以下栏目内容，请核对原文，缺项请返回补写。
                      <br />
                      {checks.review.join('、')}
                    </p>
                  )}
                  请核对就诊时间、科室、病史、检查结果、诊断、处理意见与医师签名。
                </>
              }
            />
          )}
          <p>
            请核对正文与 {refs.length}{' '}
            条引用。完成后不可修改，未提交至医院病案系统。
          </p>
        </>
      ),
      okText: '核对并完成',
      cancelText: '继续编辑',
      onOk: () => {
        if (!live.current || version.current !== mark || saving.current) {
          message.warning('病历内容或保存状态已变化，请重新核对。');
          return;
        }
        return saveLatest.current(true);
      },
    });
  }
  const canLeave = !dirty && !locked;
  const back = () => {
    if (current?.status === 'Completed') {
      start();
      return;
    }
    setSelected(undefined);
    reset((n) => n + 1);
    setReady(false);
    setError('');
  };
  return (
    <div className={css.layout}>
      <section className={css.main} aria-label="康复病历正文">
        <div className={css.toolbar}>
          {editable ? (
            <Input
              aria-label="病历标题"
              placeholder="请输入病历标题"
              variant="borderless"
              value={title}
              maxLength={100}
              disabled={busy === 'completing' || busy === 'loading'}
              onChange={(e) => update({ title: e.target.value })}
            />
          ) : (
            <strong>{selected ? title : '就诊已关闭'}</strong>
          )}
          {editable ? (
            <>
              <small
                className={css.saveState}
                data-dirty={dirty}
                aria-live="polite"
              >
                {status}
              </small>
              <Button
                icon={<PrinterOutlined />}
                disabled={!ready || locked || !text(draft.html)}
                onClick={() => showProof(true)}
              >
                分页预览
              </Button>
              <Button
                icon={<SaveOutlined />}
                disabled={locked || !ready || blocked || !dirty}
                onClick={() => persist()}
              >
                保存草稿
              </Button>
              <Button
                type="primary"
                icon={<CheckCircleOutlined />}
                disabled={locked || blocked || !ready || !text(draft.html)}
                onClick={confirmChart}
              >
                完成病历
              </Button>
            </>
          ) : (
            selected && (
              <>
                <Tag
                  color={
                    selected.status === 'Completed' ? 'success' : 'processing'
                  }
                >
                  {selected.status === 'Completed' ? '已完成' : '草稿'}
                </Tag>
                <Select
                  aria-label="选择病历版本"
                  value={selected.revision}
                  disabled={locked}
                  style={{ width: 198 }}
                  options={selected.versions.map((v) => ({
                    value: v.revision,
                    label: `V${v.revision} · ${v.creation.slice(0, 16)}`,
                  }))}
                  onChange={(n) => open(selected.note_key, n)}
                />
                {selected.editable &&
                  (selected.revision === selected.versions[0].revision ? (
                    <Button
                      type="primary"
                      disabled={locked}
                      onClick={() => start(selected)}
                    >
                      继续书写
                    </Button>
                  ) : (
                    <Button
                      disabled={locked}
                      onClick={() =>
                        modal.confirm({
                          ...confirmProps,
                          title: '将该版本恢复为新草稿？',
                          content:
                            '保留所有已保存版本。保存时会再次核对引用资料。',
                          okText: '恢复为新版本',
                          onOk: () => start(selected, true),
                        })
                      }
                    >
                      恢复此版本
                    </Button>
                  ))}
                {initial.writable && (
                  <Button disabled={locked} onClick={back}>
                    返回书写
                  </Button>
                )}
              </>
            )
          )}
        </div>
        {proof && editable && (
          <Drawer
            open
            size="min(944px, 100vw)"
            title="病历分页预览"
            onClose={() => showProof(false)}
          >
            <MedicalPaper
              label="病历草稿分页预览"
              html={draft.html}
              context={pageContext}
            />
          </Drawer>
        )}
        {error && (
          <Alert
            showIcon
            type="error"
            title={error}
            description={
              dirty
                ? '本次编辑仍在当前窗口。请核对后点击「保存草稿」重试。'
                : undefined
            }
            closable
            onClose={() => setError('')}
          />
        )}
        {editable && !draft.title.trim() && (
          <Alert type="warning" title="填写标题后继续自动保存" />
        )}
        <div className={css.banner} data-history={Boolean(selected)}>
          {selected && (
            <strong>正在查阅已保存版本 · V{selected.revision}</strong>
          )}
          {selected ? (
            <>
              <b>{details(base)}</b>
              <span>
                {base.company} · 患者 {base.patient} · 来源就诊 {base.name}
                {time ? ` · ${time}` : ''}
              </span>
            </>
          ) : (
            <span>
              {[
                base.company,
                base.date?.slice(0, 10),
                time,
                base.practitioner_name && `接诊 ${base.practitioner_name}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
          {metadata && (
            <span>
              模板 · {metadata.title} V{metadata.revision}
              {metadata.episode ? ` · ${metadata.episode}` : ''}
            </span>
          )}
        </div>
        {selected ? (
          <>
            {selected.review ? (
              <Alert
                type={
                  selected.review.decision === '通过' ? 'success' : 'warning'
                }
                showIcon
                title={`审核意见 · ${selected.review.decision}`}
                description={
                  <>
                    {selected.review.comment}
                    <br />
                    {selected.review.reviewer} ·{' '}
                    {selected.review.creation.slice(0, 16)}
                  </>
                }
              />
            ) : (
              selected.can_review && (
                <ChartReview
                  key={selected.note_key + selected.revision}
                  bound={bound}
                  row={selected}
                  refresh={() => open(selected.note_key, selected.revision)}
                />
              )
            )}
            <ReadOnly html={selected.html} context={pageContext} />
          </>
        ) : editable ? (
          <WriterFrame
            key={epoch}
            initial={draft.html}
            disabled={busy === 'loading' || busy === 'completing'}
            onReady={setReady}
            onChange={(html) => update({ html })}
            onSave={(html) => {
              if (html !== draft.html) update({ html });
              void persist(false, { ...draft, html });
            }}
          />
        ) : (
          <Empty description="请从历史病历中选择记录查看" />
        )}
        {refs.length > 0 && (
          <section className={css.citations} aria-label="病历引用资料">
            <strong>
              <PaperClipOutlined /> 引用资料 · {refs.length}
            </strong>
            {refs.map((row, i) => (
              <div
                className={css.citation}
                key={row.unavailable ? `missing${i}` : row.name + row.kind}
              >
                <div>
                  {row.unavailable ? (
                    <Typography.Text type="warning">
                      原资料已失效或无权查看
                    </Typography.Text>
                  ) : (
                    <>
                      <b>
                        {i + 1}. {kinds[row.kind]} · {row.title}
                      </b>{' '}
                      <small>{row.name}</small>
                      {row.changed && <Tag color="warning">原资料已变化</Tag>}
                      <div>{row.body}</div>
                    </>
                  )}
                </div>
                {editable && (
                  <Button
                    size="small"
                    disabled={locked}
                    onClick={() =>
                      update({ refs: refs.filter((_, idx) => idx !== i) })
                    }
                  >
                    移除
                  </Button>
                )}
              </div>
            ))}
            {editable && blocked && (
              <small>保存前请移除或重新引用已变化的资料。</small>
            )}
          </section>
        )}
      </section>
      <ProCard
        className={css.side}
        styles={{ body: { padding: '0 14px 14px' } }}
      >
        <div className={css.sideTitle}>
          <strong>
            <BookOutlined /> 病历助手
          </strong>
          {initial.writable && (
            <Button
              size="small"
              disabled={!canLeave}
              icon={<FileAddOutlined />}
              onClick={() => start()}
            >
              新建病历
            </Button>
          )}
        </div>
        <Tabs
          size="small"
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: 'templates', label: '模板', disabled: !editable },
            { key: 'sources', label: '引用资料', disabled: !editable },
            { key: 'history', label: '历史病历' },
          ]}
        />
        {tab === 'templates' ? (
          <Space orientation="vertical" size={12} style={{ width: '100%' }}>
            {picker.rows && (
              <div>
                <Button
                  type="link"
                  size="small"
                  icon={<BookOutlined />}
                  disabled={locked}
                  onClick={() => manage(true)}
                >
                  我的模板与审核
                </Button>
                {library && (
                  <Drawer
                    open
                    title="病历模板管理"
                    onClose={finishLibrary}
                    size="100vw"
                    mask={{ closable: false }}
                  >
                    <MedicalTemplates personal />
                  </Drawer>
                )}
              </div>
            )}
            {picker.rows?.length ? (
              <>
                <Segmented
                  block
                  size="small"
                  value={picker.filter}
                  options={[
                    { value: 'all', label: '推荐优先' },
                    { value: 'stars', label: '收藏' },
                    { value: 'recent', label: '最近' },
                  ]}
                  onChange={(v) => {
                    picker.change(v);
                    choose(undefined);
                  }}
                />
                <Space.Compact style={{ width: '100%' }}>
                  <Select
                    aria-label="选择病历模板"
                    placeholder="搜索模板或分类"
                    allowClear
                    showSearch={{ optionFilterProp: 'label' }}
                    style={{ width: '100%', minWidth: 0 }}
                    disabled={locked}
                    notFoundContent="当前没有匹配模板"
                    options={picker.visible.map((t) => ({
                      value: t.value,
                      label: [t.star ? '★' : '', t.group, t.label, t.category]
                        .filter(Boolean)
                        .join(' · '),
                    }))}
                    value={picked?.value}
                    onChange={choose}
                  />
                  <Button
                    aria-label={picked?.star ? '取消收藏' : '收藏模板'}
                    disabled={!picked || locked}
                    icon={
                      picked?.star ? (
                        <StarFilled style={{ color: '#c78c18' }} />
                      ) : (
                        <StarOutlined />
                      )
                    }
                    onClick={() => {
                      if (picked) picker.remember(picked, true);
                    }}
                  />
                </Space.Compact>
                {picker.filter === 'all' && (
                  <Space wrap size={4}>
                    {picker.ranked
                      .filter((r) => r.reason && r.score > 0)
                      .slice(0, 2)
                      .map((r) => (
                        <Button
                          size="small"
                          key={r.value}
                          disabled={locked}
                          title={r.reason + ' · ' + r.label}
                          style={{ maxWidth: 210 }}
                          onClick={() => choose(r.value)}
                        >
                          <Typography.Text ellipsis>
                            {r.reason} · {r.label}
                          </Typography.Text>
                        </Button>
                      ))}
                  </Space>
                )}
                <Typography.Text type="secondary">
                  按本次就诊匹配已发布模板。明细表仅填入「引用资料」中已选的本次记录。
                </Typography.Text>
                {initial.episodes.length > 0 && (
                  <Select
                    allowClear
                    aria-label="关联疗程"
                    placeholder="模板含疗程编号时选择"
                    value={episode}
                    options={initial.episodes}
                    onChange={link}
                    style={{ width: '100%' }}
                  />
                )}
                <Button
                  block
                  type="primary"
                  ghost
                  disabled={locked || !ready || !picked}
                  onClick={confirmTemplate}
                >
                  套用模板
                </Button>
              </>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  picker.rows
                    ? '暂无已发布模板，可直接书写或在病历模板管理中发布。'
                    : '未取得模板读取权限，可直接书写。'
                }
              />
            )}
            <div className={css.hint}>
              草稿仅本人可见。完成后同机构有权访问原就诊和引用来源的医师可查阅。使用
              Ctrl / ⌘ + S 可随时保存。
            </div>
          </Space>
        ) : tab === 'sources' ? (
          <Sources
            bound={bound}
            refs={refs}
            disabled={locked || !ready || refs.length >= 30}
            add={(v) => update({ refs: [...refs, v] })}
          />
        ) : (
          <>
            <Input.Search
              placeholder="标题、就诊编号或医生"
              aria-label="搜索历史病历"
              value={query}
              allowClear
              onChange={(e) => search(e.target.value)}
            />
            {history.length === 0 && (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="该患者暂无可见病历"
              />
            )}
            {offset && (
              <Button type="link" loading={more} onClick={loadOlder}>
                加载更早的病历
              </Button>
            )}
            {dirty && <small>待草稿保存后即可查看其他版本。</small>}
            {history
              .filter((r) =>
                [r.title, r.encounter_key, r.author]
                  .join(' ')
                  .toLowerCase()
                  .includes(query.toLowerCase().trim()),
              )
              .map((r) => (
                <button
                  key={r.note_key}
                  className={css.item}
                  type="button"
                  aria-pressed={selected?.note_key === r.note_key}
                  disabled={!canLeave}
                  onClick={() => open(r.note_key)}
                >
                  <b>
                    <HistoryOutlined /> {r.title}
                  </b>
                  <small>
                    {r.status === 'Draft' ? '本人草稿' : '已完成'} · V
                    {r.revision} · {r.creation.slice(0, 16)}
                  </small>
                  <small>
                    {r.encounter_key === bound.key
                      ? '本次就诊'
                      : r.encounter_key.slice(3)}{' '}
                    · {r.author}
                  </small>
                </button>
              ))}
          </>
        )}
      </ProCard>
    </div>
  );
}

function Sources({
  bound,
  refs,
  disabled,
  add,
}: {
  bound: S.Bound;
  refs: S.Citation[];
  disabled: boolean;
  add: (row: S.Ref) => void;
}) {
  const [kind, select] = useState<S.SourceKind>('assessment');
  const [list, setList] = useState<{ rows: S.Ref[]; truncated: boolean }>();
  const [query, search] = useState('');
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const { key, patient } = bound;
  useEffect(() => {
    let live = true;
    setList(undefined);
    setError('');
    S.references({ key, patient }, kind).then(
      (r) => {
        if (live) setList(r);
      },
      (e) => {
        if (live)
          setError(
            errorMessage(
              e,
              kind === 'session'
                ? '请核对本次就诊的治疗记录（Therapy Session）和关联医嘱读取权限。'
                : kind === 'order'
                  ? '请核对本次就诊的康复医嘱读取权限。'
                  : '请核对本次就诊的评估任务与结果读取权限。',
            ),
          );
      },
    );
    return () => {
      live = false;
    };
  }, [key, patient, kind, attempt]);
  const filtered = list?.rows.filter(
    (row) =>
      row.kind === kind &&
      [row.name, row.title, row.body]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <Space.Compact block>
        <Select
          aria-label="引用资料类型"
          value={kind}
          options={Object.entries(kinds).map(([value, label]) => ({
            value,
            label,
          }))}
          onChange={(v) => {
            select(v);
            search('');
          }}
          style={{ flex: 1 }}
        />
        <Button
          icon={<ReloadOutlined />}
          aria-label="刷新引用资料"
          onClick={() => retry((n) => n + 1)}
        />
      </Space.Compact>
      <Input.Search
        aria-label="搜索引用资料"
        placeholder="名称、编号或内容"
        allowClear
        value={query}
        onChange={(e) => search(e.target.value)}
        style={{ marginTop: 10 }}
      />
      <small>
        仅限本次就诊。点击后附在正文下方，随版本保存。
        {list?.truncated ? '显示最近 100 条。' : ''}
      </small>
      {error ? (
        <Alert type="warning" title={error} />
      ) : !list ? (
        <Spin />
      ) : !filtered?.length ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            kind === 'session'
              ? '未找到可引用的治疗记录。请核对记录是否已提交，且已授权读取该记录及关联医嘱。'
              : kind === 'order'
                ? '暂无已下达且可读取的康复医嘱。'
                : kind === 'initial_report'
                  ? '暂无您已确认且来源有效的本次综合评定。'
                  : '暂无已完成且有效的授权评估结果。'
          }
        />
      ) : (
        filtered.map((row) => {
          const included = refs.some(
            (ref) =>
              !ref.unavailable && ref.kind === kind && ref.name === row.name,
          );
          return (
            <button
              type="button"
              key={row.name}
              className={css.item}
              disabled={disabled || included}
              onClick={() => add(row)}
            >
              <b>
                {row.title} · {included ? '已引用' : '＋引用'}
              </b>
              <small>{row.name}</small>
              <span>{row.body}</span>
            </button>
          );
        })
      )}
    </>
  );
}
function ChartReview({
  bound,
  row,
  refresh,
}: {
  bound: S.Bound;
  row: S.Detail;
  refresh: () => void;
}) {
  const [visible, show] = useState(false);
  const [decision, choose] = useState('');
  const [comment, write] = useState('');
  const [error, fail] = useState('');
  const [busy, working] = useState(false);
  const { message } = App.useApp();
  async function submit() {
    if (!comment.trim() || !decision || busy) return;
    working(true);
    fail('');
    try {
      await S.review(bound, row, decision, comment);
      show(false);
      void message.success('审核意见已保存');
      refresh();
    } catch (error) {
      fail(errorMessage(error));
    } finally {
      working(false);
    }
  }
  return (
    <>
      <div>
        <Button type="primary" ghost onClick={() => show(true)}>
          审核此版病历
        </Button>
      </div>
      <Modal
        open={visible}
        title="病历审核"
        onCancel={() => show(false)}
        onOk={submit}
        okText="确认提交审核意见"
        okButtonProps={{ disabled: !decision || !comment.trim() }}
        cancelButtonProps={{ disabled: busy }}
        keyboard={!busy}
        confirmLoading={busy}
        closable={!busy}
        mask={{ closable: false }}
      >
        <Space orientation="vertical" style={{ width: '100%' }} size="middle">
          <Alert
            type="info"
            showIcon
            title={`${row.identity.patient_name} · ${row.title} · V${row.revision}`}
            description={`${row.identity.company} · ${row.encounter_key} · ${row.author}`}
          />
          <Radio.Group
            options={['通过', '需补充']}
            disabled={busy}
            value={decision}
            onChange={(e) => choose(e.target.value)}
          />
          <Input.TextArea
            aria-label="审核意见"
            placeholder="填写本版本审核意见"
            value={comment}
            onChange={(e) => write(e.target.value)}
            disabled={busy}
            maxLength={500}
            showCount
            rows={4}
          />
          <Typography.Text type="secondary">
            意见将与该版本永久关联，提交后不能修改。病历原文、完成状态和医嘱保持不变。
          </Typography.Text>
          {error && <Alert type="error" showIcon title={error} />}
        </Space>
      </Modal>
    </>
  );
}
