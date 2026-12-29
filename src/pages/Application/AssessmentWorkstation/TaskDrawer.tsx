import {
  AuditOutlined,
  DesktopOutlined,
  FormOutlined,
  ReadOutlined,
  ReloadOutlined,
  TabletOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Progress,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { TaskActions } from '../AssessmentWorkstation/Coordination';
import { errorMessage } from '../ChargeCatalog/feedback';
import ui from '../Evaluation.module.css';
import {
  ClinicalSection,
  ClinicalTitle,
} from '../PatientIntake/ClinicalSection';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import { sexLabel } from '../PatientRegistration/fields';
import DeviceCapture, { pendingCapture } from './DeviceCapture';
import { activeSelf, SelfReview } from './SelfReview';
import * as S from './service';
import touch from './touch.module.css';

function matchesTask(result: S.TaskResult, name: string, patient: string) {
  return (
    result?.task?.name === name &&
    Boolean(patient) &&
    result.task.patient === patient &&
    Boolean(result.task.modified) &&
    Array.isArray(result.task.responses) &&
    typeof result.capabilities?.can_edit === 'boolean' &&
    typeof result.capabilities.can_submit === 'boolean'
  );
}

export default function TaskDrawer({
  name,
  patient,
  close,
  saved,
}: {
  name: string;
  patient: string;
  close: () => void;
  saved: () => void;
}) {
  const [target, setTarget] = useState(name);
  const [tablet, mode] = useState(
    () =>
      window.matchMedia?.(
        '(max-width: 600px), (pointer: coarse) and (max-width: 1400px)',
      ).matches || false,
  );
  const [data, setData] = useState<S.Workspace>();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, reload] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [modal, holder] = Modal.useModal();
  useEffect(() => {
    let current = true;
    setError('');
    setNotice('');
    setData(undefined);
    S.workspace(target)
      .then((value) => {
        if (!current) return;
        if (
          !matchesTask(value, target, patient) ||
          value.identity?.name !== patient
        ) {
          setError('无法核对评估任务、患者或操作权限，请重新载入。');
          return;
        }
        try {
          value.task.responses.forEach(S.scoreOptions);
          setData(value);
        } catch {
          setError('冻结的量表选项无法读取，请核对量表版本。');
        }
      })
      .catch((reason) => {
        if (current) setError(errorMessage(reason));
      });
    return () => {
      current = false;
    };
  }, [target, patient, revision]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const leave = (action: () => void) => {
    if (busy) return;
    if (!dirty) {
      action();
      return;
    }
    setLeaving(true);
    modal.confirm({
      onCancel: () => setLeaving(false),
      title: '放弃未保存的评估内容？',
      okText: '放弃修改',
      cancelText: '继续填写',
      onOk: () => {
        setLeaving(false);
        setDirty(false);
        action();
      },
    });
  };
  return (
    <Drawer
      open
      size="100vw"
      styles={{
        body: {
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          background: '#f3f7f9',
        },
      }}
      title={
        <ClinicalTitle icon={<AuditOutlined />}>
          <span className={ui.taskPrefix}>评估工作站　/　</span>量表填写
        </ClinicalTitle>
      }
      onClose={() => leave(close)}
      keyboard={!busy}
      extra={
        <Space wrap>
          <Button
            icon={
              tablet ? (
                <DesktopOutlined aria-hidden />
              ) : (
                <TabletOutlined aria-hidden />
              )
            }
            aria-label={tablet ? '标准模式' : '平板模式'}
            title={tablet ? '标准模式' : '平板模式'}
            aria-pressed={tablet}
            onClick={() => mode(!tablet)}
          >
            <span className={ui.taskAction}>
              {tablet ? '标准模式' : '平板模式'}
            </span>
          </Button>
          <Button
            disabled={busy}
            title="重新载入"
            aria-label="重新载入"
            icon={<ReloadOutlined aria-hidden />}
            onClick={() => leave(() => reload((v) => v + 1))}
          >
            <span className={ui.taskAction}>重新载入</span>
          </Button>
        </Space>
      }
    >
      {holder}
      {error && <Alert showIcon type="error" title={error} />}

      {!error && !data && <Spin />}
      {data && (
        <AssessmentForm
          key={data.task.name}
          tablet={tablet}
          sync={() => {
            reload((v) => v + 1);
            saved();
          }}
          switchTo={(id) => leave(() => setTarget(id))}
          notice={notice}
          data={data}
          busy={busy}
          setBusy={setBusy}
          dirty={dirty && !leaving}
          setDirty={setDirty}
          completed={(result, keep, next) => {
            if (next && !keep && result.task.status === 'Completed') {
              setDirty(false);
              saved();
              setTarget(next);
              return;
            }
            setData({ ...data, ...result });
            setDirty(keep);
            setNotice(
              result.task.status === 'Completed'
                ? '评估已提交'
                : '评估草稿已保存',
            );
            saved();
          }}
        />
      )}
    </Drawer>
  );
}

type FormProps = {
  tablet: boolean;
  data: S.Workspace;
  busy: boolean;
  setBusy: (v: boolean) => void;
  dirty: boolean;
  setDirty: (v: boolean) => void;
  sync: () => void;
  switchTo: (id: string) => void;
  notice: string;
  completed: (result: S.TaskResult, keep: boolean, next?: string) => void;
};

function AssessmentForm({
  tablet,
  data,
  busy,
  setBusy,
  dirty,
  setDirty,
  completed,
  notice,
  switchTo,
  sync,
}: FormProps) {
  const { task, capabilities, identity } = data;
  const fieldPrefix = useId();
  const [scores, setScores] = useState(() => S.initialScores(task.responses));
  const [assessed, setAssessed] = useState(task.assessed_at || '');
  const [conclusion, setConclusion] = useState(task.conclusion || '');
  const [recommendations, setRecommendations] = useState(
    task.recommendations || '',
  );
  const [error, setError] = useState('');
  const [ruleError, setRuleError] = useState('');
  const [preview, setPreview] = useState<{
    answers: S.Answer[];
    result: S.RuleResult;
  }>();
  const pending = useRef(false);
  const [review, stage] = useState(false);
  const reviewing = tablet && review;
  const waiting = activeSelf(data.self_report);
  const capturing = pendingCapture(data.capture_status);
  const editable =
    capabilities.can_edit &&
    !data.coordination?.transfer &&
    !waiting &&
    !capturing;
  const advanced = !!task.rule_context;
  const answers = useMemo(
    () => S.answerRows(task.responses, scores),
    [task.responses, scores],
  );
  useEffect(() => {
    if (!editable || !advanced) return;
    let current = true;
    setRuleError('');
    const timer = window.setTimeout(() => {
      S.previewRules(task.name, task.modified, answers)
        .then((result) => {
          if (!current) return;
          const cleared = S.answerRows(task.responses, scores, result);
          if (cleared.some((row, i) => row.score !== answers[i].score)) {
            setScores(
              Object.fromEntries(cleared.map((row) => [row.idx, row.score])),
            );
          } else setPreview({ answers, result });
        })
        .catch((reason) => {
          if (current) setRuleError(errorMessage(reason));
        });
    }, 200);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [
    editable,
    advanced,
    task.name,
    task.modified,
    task.responses,
    answers,
    scores,
  ]);
  const rule = editable
    ? preview?.answers === answers
      ? preview.result
      : undefined
    : task.rule_result;
  const score = !editable
    ? task.total_score
    : advanced
      ? rule?.total
      : answers.reduce((sum, row) => sum + (row.score ?? 0), 0);
  const ready = advanced
    ? rule?.ready
    : answers.length > 0 && answers.every((row) => row.answered);
  const activeCount = rule?.active ?? task.responses.length;
  const answeredCount =
    rule?.answered ?? answers.filter((row) => row.answered).length;
  const displayScore = editable && !answeredCount ? '—' : (score ?? '—');
  const unanswered = advanced
    ? (rule?.trace.filter(
        (row) => row.required && row.state === 'Unanswered',
      ) ?? [])
    : answers.filter((row) => !row.answered);
  const missing = unanswered[0]?.idx;
  function focusField(field: string) {
    requestAnimationFrame(() => {
      const element = document.getElementById(`${fieldPrefix}-${field}`);
      element?.scrollIntoView({ block: 'center' });
      element?.focus({ preventScroll: true });
    });
  }
  const [auto, setAuto] = useState(false);
  const [cursor, setCursor] = useState(task.responses[0]?.idx);
  const changes = useRef(0);
  const locked = !editable || (busy && !auto);
  const mark = () => {
    ++changes.current;
    setDirty(true);
    setError('');
  };
  const outpatientDate =
    task.stage === 'Initial' && identity.episode?.kind === 'Patient Encounter'
      ? identity.episode.starts_at?.slice(0, 10)
      : undefined;
  const nextTask = data.related_tasks?.find(
    (r) =>
      r.name !== task.name &&
      r.can_edit &&
      ['Assigned', 'In Progress'].includes(r.status),
  );
  const canArchive = !!(
    capabilities.can_submit &&
    ready &&
    assessed &&
    conclusion.trim()
  );
  const save = async (submit: boolean, automatic = false, next?: string) => {
    if (
      pending.current ||
      !editable ||
      (advanced && !rule) ||
      (submit && data.coordination?.issue)
    )
      return;
    if (submit && !canArchive) {
      setError('请完成量表要求的作答，并填写实际评估时间和评估结论。');
      if (missing != null) {
        stage(false);
        setCursor(missing);
        focusField(String(missing));
      } else if (!assessed) focusField('time');
      else if (!conclusion.trim()) focusField('conclusion');
      return;
    }
    const version = changes.current;
    setAuto(automatic);
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await S.writeAssessment(submit, {
        name: task.name,
        expected_modified: task.modified,
        responses: S.answerRows(task.responses, scores, rule),
        assessed_at: assessed,
        conclusion: conclusion.trim(),
        recommendations: recommendations.trim(),
      });
      if (!matchesTask(result, task.name, identity.name)) {
        setError(
          '无法核对保存结果，已保留本次填写内容。请重新载入并核实最新状态。',
        );
        return;
      }
      completed(result, changes.current !== version, next);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setAuto(false);
      pending.current = false;
      setBusy(false);
    }
  };
  const attempt = useRef(save);
  useEffect(() => {
    attempt.current = save;
  });
  useEffect(() => {
    if (
      !editable ||
      busy ||
      !dirty ||
      error ||
      ruleError ||
      (advanced && !rule)
    )
      return;
    const timer = window.setTimeout(
      () => void attempt.current(false, true),
      4000,
    );
    return () => window.clearTimeout(timer);
  }, [
    editable,
    busy,
    dirty,
    error,
    ruleError,
    advanced,
    rule,
    scores,
    assessed,
    conclusion,
    recommendations,
  ]);
  const tasks = data.related_tasks?.some((r) => r.name === task.name)
    ? data.related_tasks
    : [task];
  const done = tasks.filter(
    (t) => (t.name === task.name ? task : t).status === 'Completed',
  ).length;
  const percent = activeCount
    ? Math.round((answeredCount * 100) / activeCount)
    : 0;
  const nextMissing = unanswered.find((q) => q.idx > cursor)?.idx ?? missing;
  const jump = (idx: number) => {
    setCursor(idx);
    stage(false);
    if (!tablet) focusField(String(idx));
  };
  const navigationRule = rule ?? preview?.result ?? task.rule_result;
  const traceByIndex = new Map(
    navigationRule?.trace.map((row) => [row.idx, row]),
  );
  const sequence = task.responses.filter(
    (q) => traceByIndex.get(q.idx)?.state !== 'Skipped',
  );
  const activeQuestion = sequence.find((q) => q.idx >= cursor) ?? sequence[0];
  const step = sequence.indexOf(activeQuestion);
  const selecting = tablet && !review;
  const stepsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!selecting || !activeQuestion) return;
    const steps = stepsRef.current;
    steps
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    steps?.parentElement?.querySelector('form')?.scrollTo(0, 0);
  }, [selecting, activeQuestion]);
  const showSelf =
    !!data.self_report &&
    ((capabilities.can_edit && task.status === 'Assigned') ||
      data.self_report.status === 'adopt');
  return (
    <div className={ui.screen + ' ' + (tablet ? touch.screen : '')}>
      <PatientIdentity
        name={identity.patient_name}
        patient={identity.name}
        extra={
          <Tag color={editable ? 'processing' : 'default'}>
            {S.statuses[task.status] || task.status}
          </Tag>
        }
      >
        <DeviceCapture
          data={data}
          disabled={busy || dirty || waiting || !!data.coordination?.transfer}
          sync={sync}
        />
        {showSelf && (
          <SelfReview
            data={data}
            disabled={
              busy || dirty || capturing || !!data.coordination?.transfer
            }
            sync={sync}
          />
        )}
        {capabilities.can_edit && (
          <TaskActions
            name={task.name}
            title={identity.name + ' · ' + task.assessment_template}
            refresh={sync}
            disabled={dirty || busy}
          />
        )}
        <Tag>{S.stages[task.stage] || task.stage}</Tag>
        <span>{S.visitCaption(data)}</span>
        <span>
          {sexLabel(identity.sex)}{' '}
          {identity.age != null ? String(identity.age) + ' 岁' : ''}
        </span>
        <small>评估任务 {task.name}</small>
        {task.due_date && <small>要求完成 {task.due_date}</small>}
      </PatientIdentity>
      {capturing && (
        <Alert
          type={data.capture_status === 'isolated' ? 'warning' : 'info'}
          showIcon
          title="设备采集尚未办结。请打开上方设备入口核对结果，或结束接收后继续手工评估。"
        />
      )}
      {waiting && (
        <Alert
          type="info"
          showIcon
          title={
            data.self_report?.status === 'submitted'
              ? '患者已提交，请打开「自评待核对」办理。'
              : '已发起患者自评，专业评分暂时只读。可刷新状态或撤回邀请。'
          }
        />
      )}
      {error && <Alert showIcon type="error" title={error} />}
      {data.coordination?.transfer ? (
        <Alert
          type="warning"
          showIcon
          title="正在改派，暂时只读。接收或撤回后请重新载入。"
        />
      ) : data.coordination?.issue ? (
        <Alert
          type="warning"
          showIcon
          title={
            data.coordination.issue +
            ' · 可继续保存草稿，请先在「协作与异常」解除异常再提交。'
          }
        />
      ) : data.coordination?.consult ? (
        <Alert
          type="info"
          showIcon
          title="有待回复的专业意见，请在「协作与异常」办理。"
        />
      ) : null}
      {ruleError && <Alert showIcon type="error" title={ruleError} />}

      {tablet && (
        <div className={touch.bar}>
          <Button
            size="large"
            type={selecting ? 'primary' : 'default'}
            onClick={() => stage(false)}
          >
            逐题填写
          </Button>
          <Button
            size="large"
            type={reviewing ? 'primary' : 'default'}
            onClick={() => stage(true)}
          >
            核对与提交
          </Button>
          <span>
            已答 {answeredCount} / {activeCount} 题 ·{' '}
            {displayScore === '—' ? '待评分' : displayScore + ' 分'}
          </span>
          {tasks.length > 1 && (
            <Select
              size="large"
              aria-label="切换量表"
              style={{ maxWidth: 240 }}
              value={task.name}
              options={tasks.map((t) => ({
                value: t.name,
                label: t.assessment_template,
              }))}
              disabled={busy}
              onChange={switchTo}
            />
          )}
          {nextMissing != null && editable && (
            <Button size="large" onClick={() => jump(nextMissing)}>
              定位未答
            </Button>
          )}
        </div>
      )}
      <div
        className={ui.grid + ' ' + (tablet ? touch.board : '')}
        data-review={reviewing}
      >
        <aside className={ui.pane}>
          <ProCard
            title={'本次' + (S.stages[task.stage] || task.stage)}
            extra={done + ' / ' + tasks.length}
            headerBordered
          >
            {tasks.map((t) => (
              <button
                type="button"
                className={ui.item}
                disabled={busy}
                key={t.name}
                aria-current={task.name === t.name}
                onClick={() => t.name !== task.name && switchTo(t.name)}
              >
                <b>{t.assessment_template}</b>
                <small>
                  {S.statuses[(t.name === task.name ? task : t).status]}
                </small>
              </button>
            ))}
            <h4>题目导航 · 共 {task.responses.length} 项</h4>
            <div className={ui.numbers}>
              {task.responses.map((q) => {
                const skipped = traceByIndex.get(q.idx)?.state === 'Skipped';
                const done = !skipped && scores[q.idx] != null;
                const state = skipped ? '已跳过' : done ? '已答' : '未答';
                return (
                  <button
                    type="button"
                    key={q.idx}
                    title={q.parameter + ' · ' + state}
                    aria-label={
                      '第' + q.idx + '题 ' + q.parameter + ' ' + state
                    }
                    disabled={skipped}
                    data-done={done}
                    aria-current={q.idx === activeQuestion?.idx}
                    onClick={() => jump(q.idx)}
                  >
                    {String(q.idx).padStart(2, '0')}
                  </button>
                );
              })}
            </div>
            <div className={ui.legend}>
              <span>已答 {answeredCount}</span>
              <span>未答 {activeCount - answeredCount}</span>
              {sequence.length < task.responses.length && (
                <span>跳过 {task.responses.length - sequence.length}</span>
              )}
            </div>
            {nextMissing != null && editable && (
              <Button
                block
                aria-label="定位未答必填题"
                onClick={() => jump(nextMissing)}
              >
                定位未答必填题 · {unanswered.length}
              </Button>
            )}
            {task.remarks && (
              <p className={ui.note}>
                医嘱说明
                <br />
                {task.remarks}
              </p>
            )}
          </ProCard>
        </aside>
        <section className={ui.main}>
          {selecting && (
            <nav
              ref={stepsRef}
              className={touch.steps}
              aria-label="平板题目导航"
            >
              {sequence.map((q) => (
                <button
                  key={q.idx}
                  type="button"
                  aria-label={'跳转到第' + q.idx + '题'}
                  aria-current={q.idx === activeQuestion?.idx}
                  data-done={scores[q.idx] != null}
                  onClick={() => jump(q.idx)}
                >
                  {q.idx}
                  {scores[q.idx] != null ? ' ✓' : ''}
                </button>
              ))}
            </nav>
          )}
          <div className={ui.head}>
            <div className={ui.row}>
              <h2>
                <ReadOutlined aria-hidden />{' '}
                {task.template_name_snapshot || task.assessment_template}
              </h2>
              <Space wrap>
                {task.template_description && (
                  <Button
                    type="text"
                    size="small"
                    onClick={() =>
                      Modal.info({
                        title: '量表说明',
                        content: (
                          <div className={ui.note}>
                            {task.template_description}
                          </div>
                        ),
                        okText: '知道了',
                      })
                    }
                  >
                    量表说明
                  </Button>
                )}
                {selecting ? (
                  editable &&
                  activeQuestion && (
                    <Button
                      type="text"
                      disabled={locked || scores[activeQuestion.idx] == null}
                      onClick={() => {
                        setScores((previous) => ({
                          ...previous,
                          [activeQuestion.idx]: null,
                        }));
                        mark();
                      }}
                    >
                      清除本题作答
                    </Button>
                  )
                ) : (
                  <span>
                    已作答 {answeredCount} / {activeCount}
                  </span>
                )}
              </Space>
            </div>
            <Progress
              percent={percent}
              showInfo={false}
              size="small"
              strokeColor="#107c72"
            />
          </div>
          {selecting && task.remarks && (
            <details className={touch.remarks}>
              <summary>医嘱说明</summary>
              {task.remarks}
            </details>
          )}
          <Form
            layout="vertical"
            disabled={locked}
            className={ui.questions + ' ' + (tablet ? touch.questions : '')}
          >
            {task.responses.map((question) => {
              if (tablet && question.idx !== activeQuestion?.idx) return null;
              const trace = traceByIndex.get(question.idx);
              const skipped = trace?.state === 'Skipped';
              const options = S.scoreOptions(question);
              const label = `${question.idx}. ${question.parameter}`;
              const update = (value: number | null | undefined) => {
                if (locked) return;
                setScores((previous) => ({
                  ...previous,
                  [question.idx]: value ?? null,
                }));
                mark();
              };

              const tiles = options.length
                ? options
                : question.maximum_score - question.minimum_score <=
                      (tablet ? 10 : 5) &&
                    question.maximum_score >= question.minimum_score
                  ? Array.from(
                      {
                        length:
                          question.maximum_score - question.minimum_score + 1,
                      },
                      (_, i) => ({
                        value: question.minimum_score + i,
                        label: question.minimum_score + i + ' 分',
                      }),
                    )
                  : [];
              const id = fieldPrefix + '-' + question.idx;
              return (
                <section
                  key={question.idx}
                  className={ui.question}
                  data-active={activeQuestion?.idx === question.idx}
                  data-skipped={skipped}
                  onFocus={() => setCursor(question.idx)}
                >
                  <Form.Item
                    htmlFor={id}
                    label={
                      <span className={ui.questionLabel}>
                        <span>{label}</span>
                        {!tablet && !skipped && (
                          <small
                            data-answered={scores[question.idx] != null}
                            aria-hidden
                          >
                            {scores[question.idx] != null
                              ? scores[question.idx] + ' 分'
                              : advanced && !trace?.required
                                ? '选答'
                                : '未答'}
                          </small>
                        )}
                      </span>
                    }
                    required={editable && (advanced ? trace?.required : true)}
                    extra={question.description}
                  >
                    {skipped ? (
                      <Typography.Text id={id} tabIndex={-1} type="secondary">
                        按量表规则跳过
                      </Typography.Text>
                    ) : (
                      <>
                        {tiles.length > 0 && (tablet || tiles.length <= 6) && (
                          <div className={ui.tiles}>
                            {tiles.map((o, i) => (
                              <button
                                type="button"
                                id={
                                  (tablet || options.length) && i === 0
                                    ? id
                                    : undefined
                                }
                                key={o.value}
                                disabled={locked}
                                aria-label={o.label}
                                aria-pressed={scores[question.idx] === o.value}
                                onClick={() =>
                                  update(
                                    !tablet && scores[question.idx] === o.value
                                      ? null
                                      : o.value,
                                  )
                                }
                              >
                                {o.label}
                              </button>
                            ))}
                          </div>
                        )}
                        {options.length > 6 && !tablet ? (
                          <Select
                            id={id}
                            aria-label={label}
                            placeholder="选择评分"
                            value={scores[question.idx] ?? undefined}
                            options={options}
                            allowClear
                            onChange={update}
                          />
                        ) : (
                          !options.length &&
                          (!tablet || !tiles.length) && (
                            <InputNumber
                              size={tablet ? 'large' : undefined}
                              id={`${fieldPrefix}-${question.idx}`}
                              aria-label={label}
                              placeholder={`${question.minimum_score}～${question.maximum_score} 分`}
                              value={scores[question.idx]}
                              min={question.minimum_score}
                              max={question.maximum_score}
                              precision={0}
                              style={{ width: '100%' }}
                              onChange={update}
                            />
                          )
                        )}
                      </>
                    )}
                  </Form.Item>
                </section>
              );
            })}
          </Form>
          <div className={ui.foot}>
            <Button
              disabled={step <= 0 || !!(advanced && !rule && editable)}
              onClick={() => jump(sequence[step - 1].idx)}
            >
              上一题
            </Button>
            <span>
              {tablet ? '进度 ' : '第 '}
              {step + 1} / {sequence.length} 题
            </span>
            <Button
              type={tablet ? 'primary' : 'default'}
              disabled={
                (!tablet && step + 1 >= sequence.length) ||
                !!(advanced && !rule && editable)
              }
              onClick={() =>
                step + 1 >= sequence.length
                  ? stage(true)
                  : jump(sequence[step + 1].idx)
              }
            >
              {tablet && step + 1 >= sequence.length ? '核对结果' : '下一题'}
            </Button>
          </div>
        </section>
        <aside className={ui.pane}>
          {reviewing && (
            <ProCard title="核对本次作答" headerBordered>
              <div className={touch.checks}>
                {sequence.map((q) => (
                  <button type="button" key={q.idx} onClick={() => jump(q.idx)}>
                    <span>
                      {q.idx}. {q.parameter}
                    </span>
                    <b>
                      {S.scoreOptions(q).find((o) => o.value === scores[q.idx])
                        ?.label ??
                        (scores[q.idx] != null
                          ? scores[q.idx] + ' 分'
                          : '未作答')}
                    </b>
                  </button>
                ))}
              </div>
            </ProCard>
          )}
          <ProCard title={editable ? '实时评分' : '量表结果'} headerBordered>
            <div className={ui.total}>
              <Progress
                type="circle"
                size={96}
                percent={percent}
                strokeColor="#107c72"
                format={() => String(displayScore)}
              />
              <Space orientation="vertical" size={4}>
                <strong>
                  {!editable ? '评估得分' : ready ? '当前得分' : '已答小计'}{' '}
                  {displayScore}
                </strong>
                {ready && rule?.grades?.total?.label}
                {ready && rule?.norm?.status === 'Matched' && (
                  <span>标准分 {rule.norm.value}</span>
                )}
                {rule?.dimensions.map((row) => (
                  <span key={row.label}>
                    {row.label} {row.score}
                  </span>
                ))}
                {editable && advanced && !rule && !ruleError && (
                  <Spin size="small" />
                )}
              </Space>
            </div>
            <small>
              {advanced && editable && !rule
                ? ruleError
                  ? '评分规则待核对'
                  : '正在核对评分规则'
                : ready
                  ? '已满足作答要求'
                  : '还有 ' + unanswered.length + ' 道必填题未答'}
              　 · 圆环显示作答进度
            </small>
          </ProCard>
          <Form layout="vertical" disabled={locked}>
            <ClinicalSection title="评估记录" icon={<FormOutlined />}>
              <Form.Item
                label={`实际评估时间（${data.timezone}）`}
                extra={
                  outpatientDate
                    ? '本次门诊初评日期 ' + outpatientDate
                    : undefined
                }
                required={editable}
              >
                <Input
                  id={`${fieldPrefix}-time`}
                  aria-label="实际评估时间"
                  type="datetime-local"
                  min={
                    outpatientDate ? outpatientDate + 'T00:00:00' : undefined
                  }
                  max={
                    outpatientDate ? outpatientDate + 'T23:59:59' : undefined
                  }
                  step={1}
                  value={assessed.slice(0, 19).replace(' ', 'T')}
                  onChange={(e) => {
                    setAssessed(e.target.value.replace('T', ' '));
                    mark();
                  }}
                />
              </Form.Item>
              <Form.Item label="评估结论" required={editable}>
                <Input.TextArea
                  id={`${fieldPrefix}-conclusion`}
                  aria-label="评估结论"
                  placeholder="记录主要功能表现及受限情况"
                  autoSize={{ minRows: 3, maxRows: 9 }}
                  value={conclusion}
                  onChange={(e) => {
                    setConclusion(e.target.value);
                    mark();
                  }}
                />
              </Form.Item>
              <Form.Item label="康复建议">
                <Input.TextArea
                  aria-label="康复建议"
                  placeholder="记录后续训练建议或注意事项"
                  autoSize={{ minRows: 3, maxRows: 9 }}
                  value={recommendations}
                  onChange={(e) => {
                    setRecommendations(e.target.value);
                    mark();
                  }}
                />
              </Form.Item>
            </ClinicalSection>
          </Form>
        </aside>
      </div>
      <div className={ui.foot}>
        <span role="status">
          {busy
            ? '正在保存…'
            : dirty
              ? error || ruleError
                ? '尚未保存，请核对后重试'
                : '有未保存修改 · 停止输入后自动保存'
              : notice || '已载入任务'}
        </span>
        {editable && (
          <Space wrap>
            <Button
              disabled={!dirty || busy || (advanced && !rule)}
              onClick={() => save(false)}
            >
              保存草稿
            </Button>
            {!selecting && capabilities.can_submit && nextTask && (
              <Popconfirm
                disabled={!canArchive}
                title="提交本项并打开下一张量表？"
                description={
                  identity.patient_name +
                  ' · ' +
                  identity.name +
                  ' · 下一项 ' +
                  nextTask.assessment_template
                }
                okText="确认并继续"
                cancelText="继续填写"
                onConfirm={() => save(true, false, nextTask.name)}
              >
                <Button
                  onClick={canArchive ? undefined : () => void save(true)}
                  disabled={
                    !!data.coordination?.issue || busy || (advanced && !rule)
                  }
                >
                  提交并下一项
                </Button>
              </Popconfirm>
            )}
            {!selecting && capabilities.can_submit && (
              <Popconfirm
                disabled={!canArchive}
                title="提交并归档本次评估？"
                description={
                  <div
                    style={{
                      maxWidth: 'min(320px,65vw)',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    <strong>
                      {identity.patient_name} · {identity.name}
                    </strong>
                    <div>
                      {task.assessment_template} ·{' '}
                      {S.stages[task.stage] || task.stage}
                    </div>
                    提交后评分与结论将锁定。
                  </div>
                }
                okText="确认提交"
                cancelText="继续填写"
                onConfirm={() => save(true)}
              >
                <Button
                  type="primary"
                  onClick={canArchive ? undefined : () => void save(true)}
                  loading={busy}
                  disabled={!!data.coordination?.issue || (advanced && !rule)}
                >
                  提交评估
                </Button>
              </Popconfirm>
            )}
          </Space>
        )}
      </div>
    </div>
  );
}
