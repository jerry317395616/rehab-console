import {
  BranchesOutlined,
  CalendarOutlined,
  FlagOutlined,
  FormOutlined,
  LinkOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Checkbox,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Tag,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import ui from '../DoctorWorkstation/ClinicalSurface.module.css';
import * as Initial from '../DoctorWorkstation/initial';
import { type StopInfo, stopNotice } from '../DoctorWorkstation/stopStatus';
import { ClinicalRows } from '../PatientIntake/ClinicalRows';
import { ClinicalSection } from '../PatientIntake/ClinicalSection';
import styles from '../PatientIntake/clinical.module.css';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';

type Activity = 'idle' | 'dirty' | 'saving';

import CourseJourney from '../DoctorWorkstation/CourseJourney';
import CoursePlans, { type CourseProps } from './CoursePlans';
import GoalBoard, { type Goal, MetricFields } from './GoalBoard';

type Props = CourseProps & {
  initialEpisode?: string;
  continueFrom?: string;
  patient: string;
  encounterKey: string;
  encounterName: string;
  onActivityChange?: (state: Activity) => void;
};
type Choice = { value: string; label: string };
type Prior = {
  name: string;
  title: string;
  encounter_key: string;
  closed_at: string;
  modified: string;
};
type Episode = {
  name: string;
  predecessor?: string;
  title: string;
  status: string;
  starts_on?: string;
  ends_on?: string;
  indication?: string;
};
type Order = StopInfo & {
  name: string;
  modified: string;
  therapy: string;
  sessions: number;
  starts_on: string;
  ends_on: string;
  plans: string[];
  episode?: string;
};
type Workspace = {
  today?: string;
  episodes: Episode[];
  orders: Order[];
  teams: Choice[];
  goals: Goal[];
  editable: boolean;
  can_read_plan: boolean;
  can_create_plan: boolean;
  plan_missing_permissions?: ('read' | 'create' | 'submit')[];
};
const planRight = { read: '读取', create: '新建', submit: '提交' };
const api = 'patient_course_console';
const required = [{ required: true, message: '请填写此项' }];

function CourseView({
  initialEpisode,
  continueFrom,
  context,
  onIssue,
  onAssess,
  onSelect,
  patient,
  encounterKey,
  encounterName,
  onActivityChange,
}: Props) {
  const [data, setData] = useState<Workspace>();
  const [selected, setSelected] = useState(initialEpisode || '');
  const [mode, setMode] = useState<
    'create' | 'save_goal' | 'attach_order' | undefined
  >(continueFrom ? 'create' : undefined);
  const [fixedPrior, fixPrior] = useState(continueFrom);
  const [continuing, resume] = useState(!!continueFrom);
  const [priors, setPriors] = useState<Prior[]>();
  const [sourceError, failSource] = useState('');
  const [revision, refreshSources] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [splitFrom, setParent] = useState<Goal>();
  const [reviewName, review] = useState<string>();
  const [planning, showPlans] = useState(false);
  const [problemIndex, link] = useState<number>();
  const [sourceReport, source] = useState<Initial.ReportState>();
  const [reports, setReports] = useState<Choice[]>();
  const request = useRef<{ key: string; id: string } | undefined>(undefined);
  const writing = useRef(false);
  const [form] = Form.useForm();
  const [prompt, dialog] = Modal.useModal();
  const priorId = Form.useWatch('predecessor', form);
  const previous = priors?.find((p) => p.name === priorId);
  useEffect(() => {
    if (!continuing || !data) return;
    let active = true;
    setPriors(undefined);
    failSource('');
    get<{ patient: string; encounter_key: string; rows: Prior[] }>(
      api,
      'predecessors',
      { patient, encounter_key: encounterKey },
    )
      .then((v) => {
        if (!active) return;
        if (
          v.patient !== patient ||
          v.encounter_key !== encounterKey ||
          !Array.isArray(v.rows)
        )
          throw new Error();
        const rows = fixedPrior
          ? v.rows.filter((p) => p.name === fixedPrior)
          : v.rows;
        setPriors(rows);
        const source = rows.find((p) => p.name === (fixedPrior || selected));
        form.setFieldsValue({ predecessor: source?.name, confirmed: false });
        if (!rows.length)
          failSource(
            fixedPrior
              ? '上一疗程已变化或已续建，请刷新后核对。'
              : '本机构暂无可延续的已结案疗程，请核对就诊权限及结案状态。',
          );
      })
      .catch((e) => {
        if (active) failSource(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [
    patient,
    encounterKey,
    continuing,
    data,
    revision,
    form,
    fixedPrior,
    selected,
  ]);
  const editTitle = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode) editTitle.current?.focus();
  }, [mode]);
  useEffect(() => {
    onActivityChange?.(busy ? 'saving' : dirty ? 'dirty' : 'idle');
  }, [onActivityChange, busy, dirty]);
  useEffect(() => {
    let current = true;
    setData(undefined);
    setError('');
    get<Workspace>(api, 'workspace', { patient, encounter_key: encounterKey })
      .then((value) => {
        if (!current) return;
        setData(value);
        setSelected((previous) =>
          value.episodes.some((e) => e.name === previous)
            ? previous
            : (
                value.episodes.find((e) => e.status === 'Active') ||
                value.episodes[0]
              )?.name || '',
        );
      })
      .catch((e) => {
        if (current) setError(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [patient, encounterKey, version]);
  useEffect(() => {
    if (mode !== 'save_goal') return;
    let current = true;
    setReports(undefined);
    source(undefined);
    Initial.report({ patient, key: encounterKey })
      .then((s) => {
        if (current && s.confirmed && !s.checks?.length) source(s);
      })
      .catch(() => {
        if (current) source(undefined);
      });
    get<Choice[]>(api, 'baselines', { patient, encounter_key: encounterKey })
      .then((value) => {
        if (current) setReports(value);
      })
      .catch((e) => {
        if (current) setError(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [mode, patient, encounterKey]);
  useEffect(() => {
    if (
      mode !== 'save_goal' ||
      dirty ||
      !reports ||
      !sourceReport?.report ||
      problemIndex !== undefined
    )
      return;
    const eligible = sourceReport.report.problems
      .map((p, i) => ({ p, i }))
      .filter(
        ({ p }) => p.selected && reports.some((r) => r.value === p.source),
      );
    if (eligible.length === 1 && !form.isFieldsTouched()) {
      const { p, i } = eligible[0];
      link(i);
      form.setFieldsValue({
        baseline: p.source,
        title: p.title,
        baseline_observation: p.observation,
      });
    }
  }, [mode, dirty, form, problemIndex, reports, sourceReport]);
  const episode = data?.episodes.find((e) => e.name === selected);
  function open(action: typeof mode, parent?: Goal, follow = false) {
    fixPrior(undefined);
    resume(follow);
    setPriors(undefined);
    failSource('');
    setParent(parent);
    if (action === 'save_goal') {
      source(undefined);
      setReports(undefined);
    }
    setMode(action);
    link(undefined);
    form.resetFields();
    setError('');
    setNotice('');
    setDirty(false);
    request.current = undefined;
  }
  async function save(input: Record<string, unknown>) {
    const { measure, metric, ...values } = input;
    if (!mode || !data || writing.current) return;
    if (
      continuing &&
      (!previous ||
        previous.name !== values.predecessor ||
        values.confirmed !== true)
    ) {
      setError('请核对上一疗程并确认续建。');
      return;
    }
    writing.current = true;
    setBusy(true);
    setError('');
    try {
      const order = data.orders.find((o) => o.name === values.order);
      const fields =
        mode === 'create'
          ? continuing && previous
            ? { ...values, previous_modified: previous.modified }
            : values
          : mode === 'save_goal'
            ? {
                episode: selected,
                goal: {
                  ...values,
                  ...(measure ? { metric } : {}),
                  ...(problemIndex !== undefined && sourceReport?.number
                    ? {
                        initial_problem: {
                          number: sourceReport.number,
                          index: problemIndex,
                        },
                      }
                    : {}),
                },
              }
            : {
                episode: selected,
                order: order?.name,
                modified: order?.modified,
              };
      const payload = { patient, encounter_key: encounterKey, ...fields };
      const key = JSON.stringify([mode, payload]);
      if (request.current?.key !== key)
        request.current = { key, id: crypto.randomUUID() };
      const result = await post<{
        name: string;
        predecessor?: string;
        patient?: string;
        encounter_key?: string;
        status?: string;
      }>(api, mode, {
        ...payload,
        request: request.current.id,
      });
      if (mode === 'create') {
        if (
          !result.name ||
          (continuing &&
            (result.predecessor !== previous?.name ||
              result.patient !== patient ||
              result.encounter_key !== encounterKey ||
              result.status !== 'Active'))
        )
          throw new Error('疗程回执不匹配');
        setSelected(result.name);
        onSelect?.(result.name);
      }
      open(undefined);
      setNotice(
        mode === 'create'
          ? continuing
            ? '下一疗程已建立，请核对评估依据并制定本疗程目标。'
            : '疗程已建立'
          : mode === 'save_goal'
            ? '康复目标已保存'
            : `医嘱已关联，治疗计划 ${result.name}`,
      );
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  if ((planning || reviewName) && episode && context)
    return (
      <CoursePlans
        context={context}
        episode={episode.name}
        reviewName={reviewName}
        onIssue={onIssue}
        onAssess={onAssess}
        onActivityChange={onActivityChange}
        back={() => {
          review(undefined);
          showPlans(false);
          setVersion((v) => v + 1);
        }}
      />
    );
  const availableOrders = (data?.orders || []).filter(
    (o) =>
      o.stop_state !== 'Stopped' &&
      data?.can_read_plan &&
      (data.can_create_plan || o.plans.length === 1) &&
      (!o.episode || (o.episode === selected && !o.plans.length)),
  );
  return (
    <div className={styles.workspace}>
      {error && <Alert showIcon type="error" title={error} />}
      {notice && <Alert showIcon type="success" title={notice} />}
      {!data &&
        (error ? (
          <Button onClick={() => setVersion((v) => v + 1)}>重新加载</Button>
        ) : (
          '正在加载疗程…'
        ))}
      {data && (
        <>
          <ClinicalSection
            icon={<CalendarOutlined />}
            title="本次就诊疗程"
            extra={
              episode ? (
                <Tag
                  color={episode.status === 'Active' ? 'processing' : 'default'}
                >
                  {episode.status === 'Active' ? '进行中' : '已结束'}
                </Tag>
              ) : undefined
            }
          >
            <div className={styles.tools}>
              <Select
                aria-label="康复疗程"
                style={{ width: 'min(100%, 320px)' }}
                placeholder="本次就诊暂无疗程"
                disabled={Boolean(mode)}
                value={selected || undefined}
                onChange={(v) => {
                  setSelected(v);
                  onSelect?.(v);
                }}
                options={data.episodes.map((e) => ({
                  value: e.name,
                  label: `${e.title} · ${e.status === 'Active' ? '进行中' : '已结束'}`,
                }))}
              />
              {!mode &&
                data.editable &&
                !data.episodes.some((e) => e.status === 'Active') && (
                  <Space wrap>
                    <Button type="primary" onClick={() => open('create')}>
                      建立疗程
                    </Button>
                    <Button
                      icon={<BranchesOutlined aria-hidden />}
                      onClick={() => open('create', undefined, true)}
                    >
                      延续已结案疗程
                    </Button>
                  </Space>
                )}
              {!mode && episode && (
                <CourseJourney
                  key={episode.name}
                  bound={{ patient, key: encounterKey }}
                  episode={episode}
                  context={context}
                  onAssess={onAssess}
                />
              )}
              {!mode && episode && context && (
                <Button
                  type="primary"
                  onClick={() => {
                    onSelect?.(episode.name);
                    showPlans(true);
                  }}
                >
                  治疗方案与开嘱
                </Button>
              )}
              {!mode && (
                <Button onClick={() => setVersion((v) => v + 1)}>刷新</Button>
              )}
            </div>
            {episode && (
              <>
                <div className={ui.facts}>
                  <div>
                    <span>计划日期</span>
                    <strong>
                      {episode.starts_on || '未登记'} 至{' '}
                      {episode.ends_on || '未登记'}
                    </strong>
                  </div>
                  <div>
                    <span>本疗程目标</span>
                    <strong>
                      {data.goals.filter((g) => g.episode === selected).length}{' '}
                      项
                    </strong>
                  </div>
                  <div>
                    <span>可见关联医嘱</span>
                    <strong>
                      {data.orders.filter((o) => o.episode === selected).length}{' '}
                      条
                    </strong>
                  </div>
                </div>
                {episode.predecessor && (
                  <div className={ui.note}>
                    上一疗程　
                    {
                      data.episodes.find((p) => p.name === episode.predecessor)
                        ?.title
                    }{' '}
                    {episode.predecessor}
                  </div>
                )}
                {episode.indication && (
                  <div className={ui.note}>康复指征　{episode.indication}</div>
                )}
              </>
            )}
            {!data.episodes.length && !mode && (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="本次就诊暂无康复疗程"
              />
            )}
          </ClinicalSection>
          {!data.editable && (
            <Alert
              showIcon
              type="info"
              title="本次就诊只能查阅。建立疗程或计划需要启用的本机构医师档案、康复医师岗位和可办理的就诊。"
            />
          )}
          {data.editable &&
            !data.can_create_plan &&
            (!episode || episode.status === 'Active') && (
              <Alert
                showIcon
                type="info"
                title={
                  data.plan_missing_permissions?.length
                    ? `生成治疗计划（Therapy Plan）还缺少${data.plan_missing_permissions.map((key) => planRight[key]).join('、')}权限。`
                    : '请核对治疗计划（Therapy Plan）的读取、新建权限及本站的提交要求。'
                }
                description={`${data.can_read_plan ? '有符合条件的已有计划时，仍可关联。' : '读取和关联已有计划也需要读取权限。'}请联系医院管理员核对授权，授权后点击「刷新」。`}
              />
            )}
          {episode && !mode && (
            <>
              <ClinicalSection
                title="康复目标"
                icon={<FlagOutlined />}
                extra={
                  !mode &&
                  episode.status === 'Active' &&
                  data.editable && (
                    <Button onClick={() => open('save_goal')}>
                      填写康复目标
                    </Button>
                  )
                }
              >
                <GoalBoard
                  key={selected}
                  bound={{ patient, key: encounterKey }}
                  episode={selected}
                  today={data.today}
                  goals={data.goals.filter((g) => g.episode === selected)}
                  split={
                    episode.status === 'Active' && data.editable
                      ? (g) => open('save_goal', g)
                      : undefined
                  }
                  review={
                    context && episode.status === 'Active' && data.editable
                      ? (g) => {
                          onSelect?.(selected);
                          review(g.name);
                        }
                      : undefined
                  }
                />
              </ClinicalSection>
              <ClinicalSection
                title="关联医嘱与执行计划"
                icon={<LinkOutlined />}
                extra={
                  !mode &&
                  episode.status === 'Active' &&
                  data.editable &&
                  (data.can_create_plan || availableOrders.length > 0) && (
                    <Button type="primary" onClick={() => open('attach_order')}>
                      关联医嘱并制定治疗计划
                    </Button>
                  )
                }
              >
                <ClinicalRows
                  rowKey={(o) => o.name}
                  rows={data.orders.filter((o) => o.episode === selected)}
                  fields={[
                    { title: '治疗项目', value: (o) => o.therapy },
                    {
                      title: '医嘱',
                      value: (o) =>
                        [o.name, stopNotice(o)].filter(Boolean).join(' · '),
                    },
                    { title: '次数', value: (o) => o.sessions },
                    {
                      title: '治疗计划',
                      value: (o) =>
                        o.plans.join('、') ||
                        (data.can_create_plan &&
                        data.can_read_plan &&
                        episode.status === 'Active' &&
                        data.editable &&
                        o.stop_state !== 'Stopped'
                          ? '待生成执行计划'
                          : '未见可读计划'),
                    },
                  ]}
                  emptyText="本疗程暂无已确认的关联医嘱"
                />
              </ClinicalSection>
            </>
          )}
          {mode && (
            <ClinicalSection
              title={
                {
                  create: continuing ? '建立下一疗程' : '建立疗程',
                  save_goal: '填写康复目标',
                  attach_order: '关联医嘱与执行计划',
                }[mode]
              }
              icon={<FormOutlined />}
            >
              <div ref={editTitle} tabIndex={-1}>
                <PatientIdentity
                  patient={patient}
                  visit={encounterName}
                  label="疗程办理核对"
                  spaced
                >
                  {mode !== 'create' && (
                    <span>{episode?.title || selected}</span>
                  )}
                </PatientIdentity>
              </div>
              <Form
                scrollToFirstError={{ focus: true, block: 'center' }}
                className={styles.formGrid}
                key={mode}
                initialValues={
                  splitFrom
                    ? { goal_type: 'Short Term', parent: splitFrom.name }
                    : undefined
                }
                layout="vertical"
                form={form}
                disabled={busy}
                onValuesChange={(changed) => {
                  if (continuing && !('confirmed' in changed))
                    form.setFieldValue('confirmed', false);
                  setDirty(true);
                }}
                onFinish={save}
                preserve={false}
              >
                {mode === 'create' && (
                  <>
                    {continuing && (
                      <>
                        <Form.Item
                          name="predecessor"
                          label="上一疗程"
                          rules={required}
                        >
                          <Select
                            showSearch={{ optionFilterProp: 'label' }}
                            loading={!priors && !sourceError}
                            disabled={!!fixedPrior || !priors?.length || busy}
                            placeholder="选择本患者在本机构已结案的疗程"
                            options={priors?.map((p) => ({
                              value: p.name,
                              label: [
                                p.title,
                                p.name,
                                p.closed_at.slice(0, 10) + ' 结案',
                              ].join(' · '),
                            }))}
                            onChange={() =>
                              form.setFieldValue('confirmed', false)
                            }
                          />
                        </Form.Item>
                        {sourceError && (
                          <Alert
                            showIcon
                            type="warning"
                            title={sourceError}
                            action={
                              <Button
                                onClick={() => refreshSources((v) => v + 1)}
                              >
                                重新核对
                              </Button>
                            }
                          />
                        )}
                        {previous && (
                          <Alert
                            showIcon
                            type="info"
                            title={
                              previous.encounter_key === encounterKey
                                ? '同次就诊续建'
                                : '跨就诊续建'
                            }
                            description={
                              <>
                                原就诊 {previous.encounter_key} ·{' '}
                                {previous.closed_at.slice(0, 10)}{' '}
                                结案。仅关联上一疗程，目标、方案、医嘱和预约均不复制。
                              </>
                            }
                          />
                        )}
                      </>
                    )}
                    <Form.Item name="title" label="疗程名称" rules={required}>
                      <Input
                        maxLength={140}
                        placeholder="填写便于识别的疗程名称"
                      />
                    </Form.Item>
                    <Form.Item name="team" label="责任治疗组" rules={required}>
                      <Select
                        showSearch={{ optionFilterProp: 'label' }}
                        options={data.teams}
                      />
                    </Form.Item>
                    <Form.Item
                      label="计划开始日期"
                      name="starts_on"
                      rules={required}
                    >
                      <Input
                        type="date"
                        min={previous?.closed_at.slice(0, 10)}
                      />
                    </Form.Item>
                    <Form.Item
                      label="计划结束日期"
                      name="ends_on"
                      dependencies={['starts_on']}
                      rules={[
                        ...required,
                        ({ getFieldValue }) => ({
                          validator: (_, value) =>
                            !value ||
                            !getFieldValue('starts_on') ||
                            value >= getFieldValue('starts_on')
                              ? Promise.resolve()
                              : Promise.reject(
                                  new Error('结束日期不能早于开始日期'),
                                ),
                        }),
                      ]}
                    >
                      <Input type="date" />
                    </Form.Item>
                    <Form.Item
                      label="康复指征"
                      name="indication"
                      rules={required}
                    >
                      <Input.TextArea maxLength={2000} />
                    </Form.Item>
                  </>
                )}
                {mode === 'attach_order' && (
                  <>
                    {!availableOrders.length && (
                      <Alert
                        type="info"
                        showIcon
                        title={
                          data.orders.some((o) => o.stop_state === 'Stopped')
                            ? '暂无待关联的可用医嘱。已停止的医嘱不能制定新计划。'
                            : '本次就诊暂无待关联的已确认康复医嘱。'
                        }
                      />
                    )}
                    <Form.Item
                      name="order"
                      label="已确认的医嘱"
                      initialValue={
                        availableOrders.length === 1
                          ? availableOrders[0].name
                          : undefined
                      }
                      rules={required}
                    >
                      <Select
                        showSearch={{ optionFilterProp: 'label' }}
                        placeholder="按医嘱号或项目查找"
                        options={availableOrders.map((o) => ({
                          value: o.name,
                          label: `${o.therapy} · ${o.sessions} 次 · ${o.starts_on} 至 ${o.ends_on} · ${o.name}${o.stop_state ? ` · ${stopNotice(o)}` : ''}`,
                        }))}
                      />
                    </Form.Item>
                  </>
                )}
                {mode === 'save_goal' && (
                  <>
                    {dialog}
                    {sourceReport?.report && reports && (
                      <Form.Item
                        label="从已确认的综合评定引用功能问题"
                        extra="选择后带入基线报告、目标名称和基线表现，请根据实际情况完善目标。"
                      >
                        <Select
                          placeholder="选择功能问题"
                          value={problemIndex}
                          options={sourceReport.report.problems
                            .map((p, i) => ({
                              label: [
                                Initial.diagnosisText(p),
                                p.priority && p.priority + '优先',
                                p.title,
                                p.severity,
                                p.source,
                              ]
                                .filter(Boolean)
                                .join(' · '),
                              value: i,
                              disabled: !reports.some(
                                (r) => r.value === p.source,
                              ),
                              selected: p.selected,
                            }))
                            .filter((v) => v.selected)}
                          onChange={(index: number) => {
                            const item = sourceReport.report?.problems[index];
                            if (
                              !item?.selected ||
                              !reports.some((r) => r.value === item.source)
                            )
                              return;
                            const apply = () => {
                              link(index);
                              form.setFieldsValue({
                                baseline: item.source,
                                title: item.title,
                                baseline_observation: item.observation,
                              });
                              setDirty(true);
                            };
                            if (
                              form.getFieldValue('baseline') ||
                              form.getFieldValue('title') ||
                              form.getFieldValue('baseline_observation')
                            ) {
                              prompt.confirm({
                                title: '覆盖现有基线报告、目标名称和基线表现？',
                                content: item.title + ' · ' + item.source,
                                okText: '确认引用',
                                cancelText: '保留原内容',
                                onOk: apply,
                              });
                              return;
                            }
                            apply();
                          }}
                        />
                      </Form.Item>
                    )}
                    {problemIndex !== undefined &&
                      sourceReport?.report &&
                      sourceReport.rows
                        .filter(
                          (r) =>
                            r.name ===
                            sourceReport.report?.problems[problemIndex]?.source,
                        )
                        .map((r) => (
                          <Alert
                            key={r.name}
                            style={{ marginBottom: 12 }}
                            type="info"
                            title={
                              r.title +
                              ' · ' +
                              (r.total_score ?? '—') +
                              ' 分 · ' +
                              r.assessed_at?.slice(0, 10)
                            }
                            description={
                              <>
                                {Initial.diagnosisText(
                                  sourceReport.report?.problems[problemIndex],
                                ) && (
                                  <div>
                                    康复诊断　
                                    {Initial.diagnosisText(
                                      sourceReport.report?.problems[
                                        problemIndex
                                      ],
                                    )}
                                  </div>
                                )}
                                {sourceReport.number}　量表指纹{' '}
                                {r.scale_version?.slice(0, 10) || '—'}
                                　修改基线报告后解除关联。
                              </>
                            }
                          />
                        ))}
                    {reports?.length === 0 && (
                      <Alert
                        type="info"
                        showIcon
                        title="本次就诊暂无可用的已完成评估报告。请先完成基线评估，再制定目标。"
                      />
                    )}
                    <Form.Item
                      name="baseline"
                      label="基线评估报告"
                      rules={required}
                    >
                      <Select
                        showSearch={{ optionFilterProp: 'label' }}
                        onChange={() => link(undefined)}
                        placeholder="选择基线评估报告"
                        loading={!reports}
                        options={reports || []}
                      />
                    </Form.Item>
                    <Form.Item name="title" label="目标名称" rules={required}>
                      <Input maxLength={160} />
                    </Form.Item>
                    <Form.Item
                      name="goal_type"
                      label="目标类型"
                      rules={required}
                    >
                      <Select
                        options={[
                          { value: 'Short Term', label: '短期' },
                          { value: 'Long Term', label: '长期' },
                        ]}
                      />
                    </Form.Item>
                    <Form.Item
                      noStyle
                      shouldUpdate={(a, b) => a.goal_type !== b.goal_type}
                    >
                      {({ getFieldValue }) =>
                        getFieldValue('goal_type') === 'Short Term' &&
                        data.goals.some(
                          (g) =>
                            g.episode === selected &&
                            g.goal_type === 'Long Term',
                        ) ? (
                          <Form.Item
                            name="parent"
                            label="关联长期目标"
                            extra="短期目标日期应在长期目标期限内"
                          >
                            <Select
                              allowClear
                              placeholder="可选"
                              options={data.goals
                                .filter(
                                  (g) =>
                                    g.episode === selected &&
                                    g.goal_type === 'Long Term',
                                )
                                .map((g) => ({
                                  label: g.title + ' · ' + g.due_on,
                                  value: g.name,
                                }))}
                            />
                          </Form.Item>
                        ) : null
                      }
                    </Form.Item>
                    <Form.Item
                      name="description"
                      label="目标描述"
                      rules={required}
                    >
                      <Input.TextArea maxLength={4000} />
                    </Form.Item>
                    <Form.Item
                      name="baseline_observation"
                      label="基线表现"
                      rules={required}
                    >
                      <Input.TextArea maxLength={4000} />
                    </Form.Item>
                    <Form.Item
                      name="target"
                      label="预期达到的表现"
                      rules={required}
                    >
                      <Input.TextArea maxLength={4000} />
                    </Form.Item>
                    <MetricFields />
                    <Form.Item name="method" label="评价方式" rules={required}>
                      <Input maxLength={4000} />
                    </Form.Item>
                    <Form.Item name="due_on" label="目标日期" rules={required}>
                      <Input
                        type="date"
                        min={episode?.starts_on}
                        max={episode?.ends_on}
                      />
                    </Form.Item>
                  </>
                )}
                {continuing && (
                  <Form.Item
                    name="confirmed"
                    valuePropName="checked"
                    rules={[
                      {
                        validator: (_, v) =>
                          v === true
                            ? Promise.resolve()
                            : Promise.reject(new Error('请确认本次续建')),
                      },
                    ]}
                  >
                    <Checkbox disabled={!previous || busy}>
                      已核对上一疗程和本次就诊，确认建立下一疗程
                    </Checkbox>
                  </Form.Item>
                )}
                <Space wrap className={ui.actions}>
                  <Button disabled={busy} onClick={() => open(undefined)}>
                    取消编辑
                  </Button>
                  <Button
                    type="primary"
                    htmlType="submit"
                    loading={busy}
                    disabled={
                      (continuing && !previous) ||
                      (mode === 'save_goal' && !reports?.length) ||
                      (mode === 'attach_order' && !availableOrders.length)
                    }
                  >
                    {mode === 'attach_order'
                      ? '确认关联医嘱与计划'
                      : mode === 'create'
                        ? continuing
                          ? '确认续建'
                          : '保存疗程'
                        : '保存目标'}
                  </Button>
                </Space>
              </Form>
            </ClinicalSection>
          )}
        </>
      )}
    </div>
  );
}

export default function PatientCourse(props: Props) {
  return (
    <CourseView key={`${props.patient}:${props.encounterKey}`} {...props} />
  );
}
