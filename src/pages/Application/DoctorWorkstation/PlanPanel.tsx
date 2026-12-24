import {
  ProCard,
  ProForm,
  ProFormDatePicker,
  ProFormDateTimePicker,
  ProFormDigit,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Button, Empty, Form, Space, Tag } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { confirmProps } from './ClinicalSurface';
import CourseJourney from './CourseJourney';
import GoalAnalysis from './GoalAnalysis';
import { HistoryButton, Indicator } from './GoalProgress';
import { diagnosisText } from './initial';
import styles from './Pathway.module.css';
import PlanBatch from './PlanBatch';
import PlanComparison, { DraftComparison } from './PlanComparison';
import PlanConsult from './PlanConsult';
import PlanControl, { History, planState } from './PlanControl';
import PlanEvidence from './PlanEvidence';
import PlanLibrary from './PlanLibrary';
import timing from './PlanLibrary.module.css';
import PlanProgress from './PlanProgress';
import PlanSchedule from './PlanSchedule';
import * as P from './pathway';
import { roles } from './planChanges';
import {
  capacity,
  display,
  expand,
  formatDay,
  offset,
  type Preset,
  pattern,
} from './planTiming';
import * as S from './service';

const required = [{ required: true, message: '请填写此项' }];
const choices = (mapping: Record<string, string>) =>
  Object.entries(mapping).map(([value, label]) => ({ label, value }));
function useWrite({ bound, data, onActivity, reload }: P.Actions) {
  const request = useRef<{ id: string; payload: string } | undefined>(
    undefined,
  );
  const locked = useRef(false);
  const { message } = App.useApp();
  const [error, setError] = useState('');
  const submit = async (values: Record<string, unknown>, notice: string) => {
    if (locked.current || !data.focus) return false;
    locked.current = true;
    onActivity('saving');
    setError('');
    const payload = JSON.stringify([bound, data.focus, values]);
    if (request.current?.payload !== payload)
      request.current = { id: crypto.randomUUID(), payload };
    try {
      const result = await P.change(
        bound,
        data.focus,
        request.current.id,
        values,
      );
      if (!result?.name) throw new Error('缺少保存回执');
      message.success({ key: 'plan-change', content: notice, duration: 3 });
      reload();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      onActivity('dirty');
      return false;
    } finally {
      locked.current = false;
    }
  };
  return {
    submit,
    warning: error ? <Alert type="error" title={error} showIcon /> : null,
  };
}

export function Goals({
  actions,
  stage,
  focusGoal,
  source,
}: {
  actions: P.Actions;
  stage: P.Stage;
  focusGoal?: string;
  source?: string;
}) {
  const { data, activity, onActivity } = actions;
  const reports =
    P.status(data).submitted?.filter(
      (r) => r.stage === stage && (!source || source === r.name),
    ) ?? [];
  const { submit, warning } = useWrite(actions);
  const { modal } = App.useApp();
  const [selected, select] = useState<P.Goal | undefined>(() =>
    data.goals.find((g) => g.name === focusGoal),
  );
  const saving = activity === 'saving';
  function cancelEvaluation() {
    if (!source) {
      actions.panel(stage === 'Interim' ? 'plans' : 'closure');
      return;
    }
    const cancel = () => {
      select(undefined);
      onActivity('idle');
    };
    if (activity === 'dirty')
      modal.confirm({
        ...confirmProps,
        title: '放弃尚未保存的目标评价？',
        okText: '放弃评价',
        cancelText: '继续编辑',
        onOk: cancel,
      });
    else if (!saving) cancel();
  }
  if (!data.goals.length)
    return (
      <Alert
        type="info"
        title="当前疗程暂无可见目标"
        action={
          <Button onClick={() => actions.jump('course')}>疗程与目标</Button>
        }
      />
    );
  return (
    <ProCard
      variant="outlined"
      title={source ? '本次目标达成情况' : '目标达成情况'}
    >
      <div className={styles.body}>
        {data.goals
          .filter((g) => !focusGoal || g.name === focusGoal)
          .map((g) => (
            <div key={g.name}>
              <div className={styles.heading}>
                <strong>{g.title}</strong>
                <Space>
                  <Tag>
                    {g.evaluation_restricted
                      ? '评价待核对'
                      : g.outcome
                        ? P.decisions[g.outcome]
                        : '待评价'}
                  </Tag>
                  <HistoryButton
                    goal={g}
                    episode={data.focus}
                    bound={actions.bound}
                  />
                  {data.editable && reports.length > 0 && !selected && (
                    <Button onClick={() => select(g)}>评价目标</Button>
                  )}
                </Space>
              </div>
              <p>
                基线　{g.baseline_observation}　→　目标　{g.target} · {g.due_on}
              </p>
              <Indicator goal={g} />
              {g.initial_problem && (
                <div className={styles.meta}>
                  初评依据　
                  {[
                    diagnosisText(g.initial_problem),
                    g.initial_problem.title,
                    g.initial_problem.severity,
                  ]
                    .filter(Boolean)
                    .join(' · ')}{' '}
                  · {g.initial_problem.scale} {g.initial_problem.score} 分 ·{' '}
                  {g.initial_problem.date.slice(0, 10)} ·{' '}
                  {g.initial_problem.number} · 量表指纹{' '}
                  {g.initial_problem.version?.slice(0, 10) || '—'}
                </div>
              )}
              {g.evaluation && (
                <div className={styles.meta}>
                  {source ? '本次评价' : '最近评价'} ·{' '}
                  {g.evaluation.observed_at}　{g.evaluation.observation}　
                  {g.evaluation.reason}　{g.evaluation.recommendations}
                </div>
              )}
            </div>
          ))}
        {focusGoal && !reports.length && (
          <Alert
            type="info"
            showIcon
            title={
              stage === 'Interim'
                ? '暂无可引用的中期评估，请核对评估状态和疗程关联。'
                : `暂无可用于评价的已完成${P.stages[stage]}，请先完成评估。`
            }
          />
        )}
        {selected && reports.length > 0 && data.editable && (
          <ProForm
            key={selected.name}
            submitter={false}
            disabled={saving}
            onValuesChange={() => onActivity('dirty')}
            initialValues={{
              observed_at: data.now.slice(0, 19),
              assessment: reports.length === 1 ? reports[0].name : undefined,
            }}
            onFinish={(evaluation) =>
              submit(
                {
                  action: 'goal_evaluate',
                  name: selected.name,
                  modified: selected.modified,
                  evaluation,
                },
                '目标评价已保存',
              )
            }
          >
            <strong>
              {P.stages[stage]} · {selected.title}
            </strong>
            <ProFormSelect
              label="评价依据"
              name="assessment"
              disabled={!!source}
              rules={required}
              options={reports.map((r) => ({
                value: r.name,
                label: [
                  r.template_name_snapshot || r.assessment_template,
                  r.assessed_at?.slice(0, 16),
                  r.name,
                ].join(' · '),
              }))}
            />
            <div className={styles.grid}>
              <ProFormSelect
                label="达成情况"
                name="outcome"
                rules={required}
                options={choices(P.decisions)}
              />
              <ProFormDateTimePicker
                label="实际评价时间（医院时间）"
                name="observed_at"
                rules={required}
              />
            </div>
            {selected.metric && (
              <ProFormDigit
                label={`本次实测值（${selected.metric.label} · ${selected.metric.unit}）`}
                name="actual"
                rules={required}
                min={-1e9}
                max={1e9}
                fieldProps={{ precision: 6 }}
                extra="请根据本次评估填写。量化进度仅供参考，达成情况须独立判断。"
              />
            )}
            <ProFormTextArea
              label="实际评价发现"
              name="observation"
              rules={required}
              fieldProps={{ rows: 2 }}
            />
            <Form.Item noStyle shouldUpdate>
              {({ getFieldValue }) =>
                getFieldValue('outcome') !== 'Achieved' ? (
                  <ProFormText
                    label="未完全达成原因"
                    name="reason"
                    rules={required}
                  />
                ) : null
              }
            </Form.Item>
            <ProFormText
              label="后续建议"
              name="recommendations"
              rules={required}
            />
            {warning}
            <Space>
              <Button onClick={cancelEvaluation}>
                {source ? '取消评价' : '返回流程'}
              </Button>
              <Button type="primary" htmlType="submit" loading={saving}>
                保存目标评价
              </Button>
            </Space>
          </ProForm>
        )}
      </div>
    </ProCard>
  );
}

type Mode = {
  kind: 'new' | 'edit' | 'revise' | 'send' | 'review';
  plan?: P.Plan;
  reason?: string;
  report?: string;
  chosen?: { template: Preset; date: string };
};
function EditPlan({
  actions,
  mode,
  projects,
  back,
}: {
  actions: P.Actions;
  mode: Mode;
  projects: S.Choice[];
  back: () => void;
}) {
  const { data, activity, onActivity } = actions;
  const { plan, kind } = mode;
  const { course, submitted } = P.status(data);
  const revision = kind === 'revise' || !!plan?.previous;
  const previous =
    kind === 'revise'
      ? plan
      : data.plans.find((p) => p.name === plan?.previous);
  const [draft, preview] = useState<P.PlanForm>();
  const { submit, warning } = useWrite(actions);
  const saving = activity === 'saving';
  const { message: modalMessage } = App.useApp();
  const [form] = Form.useForm<P.PlanForm>();
  const goalIds = Form.useWatch('goals', form) as string[] | undefined;
  const [source, selectSource] = useState<Preset | undefined>(
    mode.chosen?.template,
  );
  const start = formatDay(Form.useWatch('starts_on', form));
  const end = formatDay(Form.useWatch('ends_on', form));
  const lines = Form.useWatch('items', form) as P.PlanLine[] | undefined;
  const span = offset(end, start);
  const total = (lines || []).reduce((n, r) => n + (r?.sessions || 0), 0);
  const origin = source || plan?.content.preset_origin;
  const empty = {
    goal_ids: data.goals.length === 1 ? [data.goals[0].name] : [],
    team:
      course?.responsible_team ||
      (data.teams.length === 1 ? data.teams[0].value : undefined),
    responsible_role: 'Rehab Therapist',
    schedule: { period_kind: 'Calendar' as const, period_days: 1 },
  };
  const initialValues = plan
    ? {
        ...plan.content,
        assessment: mode.report || plan.content.assessment,
        reason: kind === 'revise' ? mode.reason || '' : plan.content.reason,
        items: plan.content.items.map((item) => ({
          ...item,
          goal_ids:
            item.goal_ids ??
            (plan.content.goals.length === 1 ? plan.content.goals : []),
          starts_on:
            item.starts_on === plan.content.starts_on
              ? undefined
              : item.starts_on,
          ends_on:
            item.ends_on === plan.content.ends_on ? undefined : item.ends_on,
        })),
      }
    : {
        title: course?.title,
        assessment:
          submitted?.filter((r) => r.stage === 'Initial').length === 1
            ? submitted.find((r) => r.stage === 'Initial')?.name
            : undefined,
        goals: data.goals.length === 1 ? [data.goals[0].name] : [],
        starts_on: course?.starts_on || data.now.slice(0, 10),
        ends_on: course?.ends_on,
        items: [empty],
        ...(mode.chosen?.template.body
          ? expand(
              mode.chosen.template.body,
              mode.chosen.date,
              projects,
              empty.team,
              empty.goal_ids,
            )
          : {}),
      };
  return (
    <ProForm<P.PlanForm>
      form={form}
      submitter={false}
      disabled={saving}
      initialValues={initialValues}
      scrollToFirstError
      onValuesChange={() => onActivity('dirty')}
      onFinish={async (fields) => {
        const { preset_origin: _origin, ...input } = fields;
        const items = fields.items.map(
          ({ linked: _linked, schedule, ...item }) => ({
            ...item,
            ...(schedule ? { schedule, frequency: display(schedule) } : {}),
            goal_ids: item.goal_ids?.length
              ? item.goal_ids
              : fields.goals.length === 1
                ? fields.goals
                : [],
            starts_on: item.starts_on || fields.starts_on,
            ends_on: item.ends_on || fields.ends_on,
          }),
        );
        if (
          fields.starts_on > fields.ends_on ||
          fields.review_on < fields.starts_on ||
          fields.review_on > fields.ends_on ||
          (course?.starts_on && fields.starts_on < course.starts_on) ||
          (course?.ends_on && fields.ends_on > course.ends_on)
        ) {
          modalMessage.warning('方案日期须在疗程内，复评日期须在方案周期内。');
          return false;
        }
        for (const [i, line] of items.entries()) {
          if (
            line.starts_on < fields.starts_on ||
            line.ends_on > fields.ends_on ||
            line.ends_on < line.starts_on ||
            (line.review_on &&
              (line.review_on < line.starts_on ||
                line.review_on > line.ends_on))
          ) {
            modalMessage.warning(`请核对第 ${i + 1} 项的起止日期和复评节点。`);
            return false;
          }
          const s = line.schedule;
          if (s) {
            const limits = projects.find(
              (p) => p.value === line.therapy_type,
            )?.duration_defaults;
            if (
              !limits ||
              s.planned_duration < limits.duration_min ||
              s.planned_duration > limits.duration_max ||
              line.sessions > capacity(offset(line.ends_on, line.starts_on), s)
            ) {
              modalMessage.warning(
                `请核对第 ${i + 1} 项的时长、频次和计划次数。`,
              );
              return false;
            }
          }
        }
        if (
          fields.goals.some(
            (g) => !items.some((item) => item.goal_ids.includes(g)),
          ) ||
          items.some(
            (item) =>
              !item.goal_ids.length ||
              item.goal_ids.some((g) => !fields.goals.includes(g)),
          )
        ) {
          modalMessage.warning(
            '请检查各治疗项目对应的目标，每个已选目标都应至少关联一个项目。',
          );
          return false;
        }
        return submit(
          {
            action: 'plan_save',
            plan: { ...input, items },
            ...(source
              ? { preset: { id: source.id, version: source.version } }
              : {}),
            ...(plan
              ? {
                  modified: plan.modified,
                  [kind === 'revise' ? 'previous' : 'name']: plan.name,
                }
              : {}),
          },
          '方案草稿已保存，请核对后提交复核',
        );
      }}
    >
      <ProCard
        title={revision ? '调整治疗方案' : '制定治疗方案'}
        variant="outlined"
        extra={
          <PlanLibrary
            visit={actions.bound.key}
            projects={projects}
            busy={saving}
            start={start || course?.starts_on || data.now.slice(0, 10)}
            earliest={course?.starts_on}
            until={course?.ends_on}
            collect={() => pattern(form.getFieldsValue(true), projects)}
            dirty={activity === 'dirty' || !!plan}
            apply={
              plan
                ? undefined
                : (preset, anchor) => {
                    if (!preset.body) return;
                    const values = expand(
                      preset.body,
                      anchor,
                      projects,
                      empty.team,
                      goalIds,
                    );
                    form.setFieldValue('items', values.items);
                    form.setFieldsValue({
                      starts_on: values.starts_on,
                      ends_on: values.ends_on,
                      review_on: values.review_on,
                    });
                    selectSource(preset);
                    onActivity('dirty');
                  }
            }
          />
        }
      >
        <div className={timing.summary}>
          <span>
            周期 <b>{span > 0 ? span : '—'}</b> 天
          </span>
          <span>
            项目 <b>{lines?.length || 0}</b> 项
          </span>
          <span>
            计划 <b>{total}</b> 次
          </span>
          <span>
            关联目标 <b>{goalIds?.length || 0}</b> 项
          </span>
        </div>
        {origin && (
          <Alert
            type="info"
            showIcon
            title={`来源模板 · ${origin.title} V${origin.version}`}
            description="请核对本次目标、治疗周期、执行团队及临床目的。"
          />
        )}
        <div className={styles.grid}>
          <ProFormText
            label="方案名称"
            name="title"
            rules={required}
            fieldProps={{ maxLength: 160 }}
          />
          <ProFormSelect
            label="本次评估依据"
            name="assessment"
            disabled={!!mode.report}
            extra={
              mode.report
                ? '已带入所选中评。请核对复评日期、项目周期和调整原因。'
                : undefined
            }
            showSearch
            options={submitted?.map((r) => ({
              label: [
                P.stages[r.stage],
                r.template_name_snapshot || r.assessment_template,
                r.name,
              ].join(' · '),
              value: r.name,
            }))}
          />
        </div>
        <ProFormSelect
          label="关联康复目标"
          name="goals"
          mode="multiple"
          rules={required}
          options={data.goals.map((g) => ({
            label: `${g.title} · ${g.target}`,
            value: g.name,
          }))}
        />
        <div className={styles.dates}>
          <ProFormDatePicker
            label="开始日期"
            name="starts_on"
            rules={required}
          />
          <ProFormDatePicker label="结束日期" name="ends_on" rules={required} />
          <ProFormDatePicker
            label="复评日期"
            name="review_on"
            rules={required}
          />
        </div>
        {revision &&
          plan?.content.items.some(
            (line) => line.linked || line.reuse_order,
          ) && (
            <Alert
              showIcon
              type="warning"
              title="原方案已有医嘱，修订不会停嘱或改约。"
              description="请先核对原医嘱和预约。新版本生效后，仅对需要补开的项目开立医嘱。"
            />
          )}
        {revision && (
          <ProFormTextArea
            label="方案调整原因"
            name="reason"
            rules={required}
            fieldProps={{ rows: 2, maxLength: 2000 }}
          />
        )}
        <ProFormTextArea
          label="方案说明"
          name="clinical_note"
          fieldProps={{ rows: 2, maxLength: 10000 }}
        />
      </ProCard>
      <Form.List name="items">
        {(fields, { add, remove }) => (
          <>
            {fields.map(({ name: i, key }) => (
              <ProCard
                key={key}
                variant="outlined"
                title={`治疗项目 ${i + 1}`}
                extra={
                  fields.length > 1 ? (
                    <Button
                      danger
                      type="text"
                      disabled={saving}
                      onClick={() => {
                        remove(i);
                        onActivity('dirty');
                      }}
                    >
                      移除
                    </Button>
                  ) : null
                }
              >
                <ProFormSelect
                  name={[i, 'goal_ids']}
                  label="本项对应目标"
                  mode="multiple"
                  placeholder="请先在方案中关联康复目标"
                  rules={(goalIds?.length || 0) > 1 ? required : []}
                  options={data.goals
                    .filter((g) => goalIds?.includes(g.name))
                    .map((g) => ({
                      value: g.name,
                      label: g.title + ' · ' + g.target,
                    }))}
                  extra={
                    goalIds?.length === 1
                      ? '未单独指定时，关联方案中唯一的目标。'
                      : undefined
                  }
                />
                <PlanEvidence
                  goals={data.goals}
                  ids={lines?.[i]?.goal_ids}
                  selected={goalIds || []}
                />
                <div className={styles.grid}>
                  <ProFormSelect
                    name={[i, 'therapy_type']}
                    label="治疗项目"
                    rules={required}
                    showSearch
                    options={projects}
                    fieldProps={{
                      onChange: (v) => {
                        const current = projects.find((p) => p.value === v);
                        form.setFieldValue(
                          ['items', i, 'responsible_role'],
                          current?.execution_role || 'Rehab Therapist',
                        );
                        if (
                          form.getFieldValue(['items', i, 'schedule']) ||
                          !form.getFieldValue(['items', i, 'frequency'])
                        ) {
                          form.setFieldValue(
                            ['items', i, 'schedule', 'planned_duration'],
                            current?.duration_defaults?.planned_duration,
                          );
                        }
                      },
                    }}
                  />
                  <ProFormText
                    name={[i, 'purpose']}
                    label="临床目的"
                    rules={required}
                  />
                  <ProFormDigit
                    name={[i, 'sessions']}
                    label="计划次数"
                    min={1}
                    max={10000}
                    rules={required}
                    fieldProps={{ precision: 0 }}
                  />
                  <ProFormSelect
                    name={[i, 'team']}
                    label="责任团队"
                    showSearch
                    rules={required}
                    options={data.teams}
                  />
                  <ProFormSelect
                    name={[i, 'responsible_role']}
                    label="执行岗位"
                    disabled={
                      !!projects.find(
                        (p) => p.value === lines?.[i]?.therapy_type,
                      )?.execution_role && !!lines?.[i]?.schedule
                    }
                    rules={required}
                    options={choices(roles)}
                  />
                  <ProFormText
                    name={[i, 'resource']}
                    label="资源与资质要求"
                    rules={required}
                  />
                </div>
                <PlanSchedule
                  index={i}
                  projects={projects}
                  dirty={() => onActivity('dirty')}
                />
                <div className={styles.dates}>
                  <ProFormDatePicker
                    name={[i, 'starts_on']}
                    label="项目开始"
                    placeholder="同方案开始日"
                  />
                  <ProFormDatePicker
                    name={[i, 'ends_on']}
                    label="项目结束"
                    placeholder="同方案结束日"
                  />
                  <ProFormDatePicker
                    name={[i, 'review_on']}
                    label="项目复评"
                    placeholder="可选"
                  />
                </div>
                {plan?.content.items[i]?.reuse_order && (
                  <ProFormText
                    name={[i, 'reuse_order']}
                    label="原关联医嘱"
                    readonly
                  />
                )}
              </ProCard>
            ))}
            <Button
              type="dashed"
              block
              disabled={saving || fields.length >= 50}
              onClick={() => {
                add({
                  ...empty,
                  goal_ids: goalIds?.length === 1 ? goalIds : [],
                });
                onActivity('dirty');
              }}
            >
              ＋ 添加治疗项目
            </Button>
          </>
        )}
      </Form.List>
      {warning}
      <div className={styles.footer}>
        <Button onClick={back} disabled={saving}>
          取消
        </Button>
        {revision && previous && (
          <Button
            disabled={saving}
            onClick={async () => {
              try {
                const fields = await form.validateFields();
                preview(fields);
              } catch {
                modalMessage.warning('请先补齐方案必填项。');
              }
            }}
          >
            预览调整
          </Button>
        )}
        {draft && previous && (
          <DraftComparison
            data={data}
            projects={projects}
            plan={previous}
            after={draft}
            close={() => preview(undefined)}
          />
        )}
        <Button type="primary" htmlType="submit" loading={saving}>
          保存方案草稿
        </Button>
      </div>
    </ProForm>
  );
}
function Decision({
  plan,
  actions,
  review,
  back,
}: {
  plan: P.Plan;
  actions: P.Actions;
  review: boolean;
  back: () => void;
}) {
  const { data, bound, activity, onActivity } = actions;
  const { submit, warning } = useWrite(actions);
  const [impact, setImpact] = useState<Awaited<ReturnType<typeof P.impact>>>();
  const [error, setError] = useState('');
  const preview = !review && !!plan.previous;
  const saving = activity === 'saving';
  const { patient, key } = bound;
  useEffect(() => {
    if (!preview || !data.focus) return;
    let active = true;
    P.impact({ patient, key }, data.focus, plan.name)
      .then((result) => {
        if (!active) return;
        if (result.modified === plan.modified) setImpact(result);
        else setError('方案已变化，请关闭并刷新进程。');
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [patient, key, data.focus, plan.name, plan.modified, preview]);
  return (
    <ProForm
      submitter={false}
      disabled={saving}
      onValuesChange={() => onActivity('dirty')}
      onFinish={(fields) =>
        submit(
          {
            action: review ? 'plan_review' : 'plan_submit',
            name: plan.name,
            modified: plan.modified,
            ...fields,
            token: impact?.token,
          },
          review
            ? fields.decision === 'approve'
              ? '方案复核通过'
              : '已退回方案'
            : '已提交独立复核',
        )
      }
    >
      {review ? (
        <ProFormSelect
          name="decision"
          label="复核结论"
          rules={required}
          options={choices({ approve: '同意并生效', return: '退回修改' })}
        />
      ) : (
        <>
          {preview && (
            <Alert
              showIcon
              type={error ? 'error' : 'info'}
              title="调整影响核对"
              description={
                error || impact?.notice || '正在核对原版本和治疗任务…'
              }
            />
          )}
          <ProFormSelect
            name="reviewer"
            label="独立复核医师"
            showSearch
            rules={required}
            debounceTime={350}
            extra="标有「仅复核本方案」的医师只会看到本版方案、目标和初评摘要，不会取得本次接诊权限。"
            fieldProps={{
              notFoundContent:
                '暂无匹配医师，请核对姓名、机构复核授权、有效期和资料范围。',
            }}
            request={async ({ keyWords }) => {
              try {
                const rows = await P.reviewers(
                  bound,
                  data.focus || '',
                  plan.name,
                  keyWords,
                );
                setError('');
                return rows;
              } catch (e) {
                setError(errorMessage(e));
                return [];
              }
            }}
          />
        </>
      )}
      <ProFormTextArea
        name="note"
        label={review ? '复核意见' : '送审说明'}
        rules={review ? required : []}
        fieldProps={{ maxLength: 2000, rows: 2 }}
      />
      {error && !preview && <Alert type="warning" title={error} />}
      {warning}
      <div className={styles.footer}>
        <Button disabled={saving} onClick={back}>
          取消
        </Button>
        <Button
          type="primary"
          htmlType="submit"
          loading={saving}
          disabled={preview && !impact}
        >
          {review ? '确认复核' : preview ? '已核对影响并送审' : '提交复核'}
        </Button>
      </div>
    </ProForm>
  );
}

function fromReview(data: P.Pathway, seed?: P.Revision): Mode | undefined {
  if (
    !seed ||
    seed.patient !== data.patient ||
    seed.key !== data.key ||
    seed.episode !== data.focus ||
    !data.interim?.reports.includes(seed.report)
  )
    return;
  const plan = data.plans.find(
    (p) => p.name === seed.plan && p.modified === seed.modified,
  );
  if (plan && P.canRevise(data, plan))
    return { kind: 'revise', plan, report: seed.report };
  return undefined;
}
export default function PlanPanel({
  context,
  actions,
  revision,
}: {
  context: S.Context;
  actions: P.Actions;
  revision?: P.Revision;
}) {
  const { bound, data, activity, jump, onActivity } = actions;
  const [mode, setMode] = useState<Mode | undefined>(() =>
    fromReview(data, revision),
  );
  const [choicesByCare, setChoices] =
    useState<{ care: string; choice: S.Choice[] }[]>();
  const [error, setError] = useState('');
  const { modal, message } = App.useApp();
  const inpatient = context.visit.row.kind === 'inpatient';
  useEffect(() => {
    let live = true;
    Promise.all(
      (inpatient ? ['Inpatient', 'Bedside'] : ['Outpatient']).map(
        async (care) => ({
          care,
          choice: (await S.picker(bound.key, care)).projects,
        }),
      ),
    )
      .then((rows) => {
        if (live) setChoices(rows);
      })
      .catch((e) => {
        if (live) setError(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [bound.key, inpatient]);
  const projects = Array.from(
    new Map(
      choicesByCare?.flatMap((c) => c.choice).map((c) => [c.value, c]),
    ).values(),
  );
  function back() {
    if (activity === 'saving') return;
    const close = () => {
      onActivity('idle');
      setMode(undefined);
    };
    if (activity === 'dirty')
      modal.confirm({
        ...confirmProps,
        title: '放弃未保存的填写内容？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: close,
      });
    else close();
  }
  const canWrite = data.editable && !!data.goals.length;
  const { course } = P.status(data);
  const open = async (plan: P.Plan, lines: P.PlanLine[], care: string) => {
    if (activity === 'saving') return;
    onActivity('saving');
    try {
      const current = await P.workspace(bound, data.focus);
      if (
        current.patient !== bound.patient ||
        current.key !== bound.key ||
        current.focus !== data.focus ||
        !current.editable ||
        !current.plans.some(
          (p) =>
            p.name === plan.name &&
            p.modified === plan.modified &&
            p.status === 'Effective',
        )
      ) {
        message.warning('方案已变化，请刷新后再试。');
        return;
      }
      const catalog = (await S.picker(bound.key, care)).projects;
      const latest = current.plans.find((p) => p.name === plan.name);
      const seeds: P.Seed[] = [];
      for (const line of lines) {
        const index = plan.content.items.indexOf(line);
        const fresh = latest?.content.items[index];
        const choice = catalog.find((c) => c.value === line.therapy_type);
        if (
          !choice ||
          !fresh ||
          !current.focus ||
          fresh.linked ||
          fresh.reuse_order ||
          fresh.therapy_type !== line.therapy_type ||
          fresh.ends_on < current.now.slice(0, 10)
        ) {
          message.warning(
            `第 ${index + 1} 项已过期、不可用或已有医嘱，请刷新方案。`,
          );
          return;
        }
        seeds.push({
          choice,
          line: fresh,
          care,
          title: plan.title,
          ref: {
            plan: plan.name,
            episode: current.focus,
            line: index + 1,
            modified: plan.modified,
          },
        });
      }
      const [first, ...rest] = seeds;
      onActivity('idle');
      jump('Treatment', { ...first, rest });
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      onActivity('idle');
    }
  };
  const editing = mode && mode.kind !== 'send' && mode.kind !== 'review';
  return (
    <>
      {error && <Alert type="warning" title={error} />}
      {canWrite &&
        (!data.teams.length || (choicesByCare && !projects.length)) && (
          <Alert
            showIcon
            type="warning"
            title={
              !data.teams.length
                ? '本机构、科室下暂无可选的治疗组，请联系科室负责人核对。'
                : '当前就诊场景下暂无可开立的治疗项目，请核对项目配置和权限。'
            }
          />
        )}
      {editing ? (
        <EditPlan
          mode={mode}
          projects={projects}
          back={back}
          actions={actions}
        />
      ) : (
        <>
          {!mode && (
            <div className={styles.heading}>
              <strong>方案版本 · {data.plans.length}</strong>
              <Space wrap>
                {data.editable && (
                  <PlanLibrary
                    visit={bound.key}
                    projects={projects}
                    start={course?.starts_on || data.now.slice(0, 10)}
                    earliest={course?.starts_on}
                    until={course?.ends_on}
                    apply={
                      canWrite && projects.length && data.teams.length
                        ? (template, date) => {
                            setMode({
                              kind: 'new',
                              chosen: { template, date },
                            });
                            onActivity('dirty');
                          }
                        : undefined
                    }
                    busy={activity === 'saving'}
                  />
                )}
                {data.focus && course && (
                  <CourseJourney
                    bound={bound}
                    episode={course}
                    context={context}
                    onAssess={actions.assess}
                  />
                )}
                <Button onClick={() => jump('course')}>疗程与目标</Button>
                {canWrite && (
                  <Button
                    type="primary"
                    disabled={!projects.length || !data.teams.length}
                    onClick={() => setMode({ kind: 'new' })}
                  >
                    制定方案
                  </Button>
                )}
              </Space>
            </div>
          )}
          {!data.focus || (!data.goals.length && data.editable) ? (
            <Alert
              type="info"
              showIcon
              title="请先建立疗程，并用已完成的评估制定康复目标。"
            />
          ) : (
            <Alert
              type="info"
              showIcon
              title="复核通过后方案生效。医嘱需另行下达，已有预约和执行记录保持不变。"
            />
          )}
          {!data.plans.length && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="当前疗程暂无可见方案"
            />
          )}
          {data.plans
            .filter((p) => !mode || mode.plan?.name === p.name)
            .map((p) => {
              const c = p.content;
              const effective = p.status === 'Effective';
              const superseded = p.status === 'Superseded';
              const changed = P.hasSuccessor(data, p);
              return (
                <ProCard
                  key={p.name}
                  variant="outlined"
                  title={p.title}
                  extra={
                    <Tag
                      color={
                        effective
                          ? 'success'
                          : p.reviewable
                            ? 'orange'
                            : 'default'
                      }
                    >
                      {p.reviewable
                        ? '待我复核'
                        : superseded
                          ? '历史版本'
                          : planState(p.status)}
                    </Tag>
                  }
                >
                  <div className={styles.body}>
                    <div className={styles.meta}>
                      {p.name} · 第 {p.revision} 版 · {p.author}{' '}
                      {p.reviewer && ` · 复核 ${p.reviewer}`}
                    </div>
                    <PlanComparison
                      key={[p.name, p.modified, mode?.kind].join(':')}
                      data={data}
                      plan={p}
                      projects={projects}
                      decision={!!mode}
                    />
                    <div>
                      {c.starts_on} 至 {c.ends_on}　复评{' '}
                      {c.review_on || '未设置'}
                    </div>
                    <div>
                      康复目标　
                      {c.goals
                        ?.map(
                          (g) =>
                            data.goals.find((o) => o.name === g)?.title || g,
                        )
                        .join('、')}
                    </div>
                    {c.assessment && (
                      <Button
                        type="link"
                        onClick={() =>
                          c.assessment && actions.assess(c.assessment)
                        }
                      >
                        查看评估依据 · {c.assessment}
                      </Button>
                    )}
                    {c.preset_origin && (
                      <div className={styles.meta}>
                        来源模板　{c.preset_origin.title} · V
                        {c.preset_origin.version}
                      </div>
                    )}
                    {!mode && (
                      <PlanProgress
                        key={p.modified}
                        actions={actions}
                        plan={p}
                        projects={projects}
                      />
                    )}
                    {c.clinical_note && <div>{c.clinical_note}</div>}
                    {c.reason && !mode && <div>调整原因　{c.reason}</div>}
                    {p.decision_note && <div>复核意见　{p.decision_note}</div>}
                    {!mode &&
                      effective &&
                      data.editable &&
                      context.can_open &&
                      choicesByCare?.map(({ choice, care }) => (
                        <PlanBatch
                          key={[p.name, p.modified, care].join(':')}
                          plan={p}
                          choices={choice}
                          today={data.now.slice(0, 10)}
                          records={context.records}
                          care={care}
                          busy={activity === 'saving'}
                          issue={(lines) => open(p, lines, care)}
                        />
                      ))}
                    {c.items.some((line) => !line.goal_ids?.length) && (
                      <PlanEvidence goals={data.goals} ids={c.goals} planOnly />
                    )}
                    {c.items
                      .map((line, i) => ({
                        line,
                        id: p.name + '-' + String(i + 1),
                      }))
                      .map(({ line, id }) => {
                        const carers = choicesByCare?.filter((v) =>
                          v.choice.some((o) => o.value === line.therapy_type),
                        );
                        return (
                          <section key={id} className={styles.entry}>
                            <div className={styles.heading}>
                              <strong>
                                {projects.find(
                                  (o) => o.value === line.therapy_type,
                                )?.label || line.therapy_type}
                              </strong>
                              <span>
                                {line.frequency} · {line.sessions} 次
                                {line.schedule &&
                                  ` · ${line.schedule.planned_duration} 分钟/次`}
                              </span>
                            </div>
                            <p>
                              {line.purpose}　{line.starts_on} 至 {line.ends_on}{' '}
                              {line.review_on && ` · 复评 ${line.review_on}`}
                            </p>
                            <div className={styles.meta}>
                              {data.teams.find((t) => t.value === line.team)
                                ?.label || line.team}{' '}
                              · {roles[line.responsible_role]} · {line.resource}
                            </div>
                            <PlanEvidence
                              goals={data.goals}
                              ids={line.goal_ids}
                            />
                            {line.linked ? (
                              <div>
                                {line.linked.restricted ? (
                                  '已有医嘱，当前无权查阅。'
                                ) : (
                                  <Tag color="cyan">
                                    已关联 {line.linked.name} ·{' '}
                                    {line.linked.stop_state === 'Stopped'
                                      ? '已停止'
                                      : planState(line.linked.status || '')}
                                  </Tag>
                                )}
                              </div>
                            ) : line.reuse_order ? (
                              <div>复用医嘱　{line.reuse_order}</div>
                            ) : (
                              effective &&
                              data.editable &&
                              context.can_open &&
                              !mode && (
                                <Space wrap>
                                  {line.ends_on < data.now.slice(0, 10)
                                    ? '项目已到期，请核对方案日期'
                                    : carers?.length === 0
                                      ? '当前场景不可开立，请核对项目配置'
                                      : carers?.map((o) => (
                                          <Button
                                            key={o.care}
                                            disabled={activity === 'saving'}
                                            onClick={() =>
                                              open(p, [line], o.care)
                                            }
                                          >
                                            {o.care === 'Bedside'
                                              ? '开立床旁医嘱'
                                              : o.care === 'Inpatient'
                                                ? '开立住院医嘱'
                                                : '按项目开医嘱'}
                                          </Button>
                                        ))}
                                </Space>
                              )
                            )}
                          </section>
                        );
                      })}
                    <History plan={p} />
                    {!mode && course && (
                      <Space wrap>
                        <GoalAnalysis
                          scope={`${p.title} · V${p.revision} 关联目标`}
                          today={data.now.slice(0, 10)}
                          goals={data.goals.filter((g) =>
                            c.goals.includes(g.name),
                          )}
                          missing={
                            c.goals.filter(
                              (id) => !data.goals.some((g) => g.name === id),
                            ).length
                          }
                        />
                        {[
                          'Effective',
                          'Suspended',
                          'Superseded',
                          'Completed',
                          'Exited',
                        ].includes(p.status) && (
                          <PlanConsult
                            disabled={activity === 'saving'}
                            target={{
                              scope: {
                                ...bound,
                                episode: course.name,
                                plan: p.name,
                              },
                              patientName: context.visit.row.patient_name,
                              plan: p,
                              canOpen:
                                data.editable &&
                                p.own &&
                                (effective || p.status === 'Suspended'),
                              revise: P.canRevise(data, p)
                                ? (reason) =>
                                    setMode({
                                      kind: 'revise',
                                      plan: p,
                                      reason,
                                    })
                                : undefined,
                            }}
                          />
                        )}
                      </Space>
                    )}
                    {mode ? (
                      <Decision
                        plan={p}
                        actions={actions}
                        review={mode.kind === 'review'}
                        back={back}
                      />
                    ) : (
                      data.editable && (
                        <Space wrap>
                          <PlanControl
                            plan={p}
                            ctx={actions}
                            disabled={activity === 'saving'}
                            revising={changed}
                          />
                          {p.editable && (
                            <>
                              <Button
                                onClick={() =>
                                  setMode({ kind: 'edit', plan: p })
                                }
                              >
                                编辑草稿
                              </Button>
                              <Button
                                type="primary"
                                onClick={() =>
                                  setMode({ kind: 'send', plan: p })
                                }
                              >
                                核对送审
                              </Button>
                            </>
                          )}
                          {p.reviewable && (
                            <Button
                              type="primary"
                              onClick={() =>
                                setMode({ kind: 'review', plan: p })
                              }
                            >
                              复核方案
                            </Button>
                          )}
                          {P.canRevise(data, p) && (
                            <Button
                              onClick={() =>
                                setMode({ kind: 'revise', plan: p })
                              }
                            >
                              调整方案
                            </Button>
                          )}
                        </Space>
                      )
                    )}
                  </div>
                </ProCard>
              );
            })}
        </>
      )}
    </>
  );
}
