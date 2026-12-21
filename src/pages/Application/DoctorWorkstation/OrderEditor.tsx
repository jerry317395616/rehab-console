import { UnorderedListOutlined } from '@ant-design/icons';
import {
  ProCard,
  ProForm,
  ProFormCheckbox,
  ProFormDatePicker,
  ProFormDateTimePicker,
  ProFormDigit,
  ProFormRadio,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Col,
  Collapse,
  Dropdown,
  Form,
  Grid,
  Input,
  Modal,
  Radio,
  Row,
  Select,
  Space,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { ClinicalFormGroup } from '../PatientIntake/ClinicalSection';
import styles from '../PatientIntake/clinical.module.css';
import {
  ClinicalDrawer,
  confirmProps,
  dialogProps,
  SurfaceTitle,
} from './ClinicalSurface';
import {
  ChangeForm,
  changeStart,
  modeName,
  type Prepared,
} from './OrderContinuity';
import { checkOrders } from './orderChecks';
import ProjectBrowser from './ProjectBrowser';
import browser from './ProjectBrowser.module.css';
import type { Seed, Stage } from './pathway';
import * as S from './service';

type Risk = { key: string; label: string; result?: string; finding?: string };
type LinkedItems = {
  therapy: string;
  care: string;
  options: S.Choice[];
  error?: string;
};
const itemDefaults = (choice?: S.Choice) => ({
  sessions: choice?.sessions || 1,
  order_term: choice?.order_term || undefined,
});
const durationFields = [
  'planned_duration',
  'duration_min',
  'duration_max',
] as const;
const roles: Record<string, string> = {
  'Rehab Physician': '康复医师',
  'Rehab Therapist': '康复治疗师',
  'Rehab Nurse': '康复护士',
};
type Assessor = S.Choice & { unverified?: boolean };
const assessorRoles = (person?: S.Choice) =>
  Object.entries(roles)
    .filter(([value]) => person?.roles?.includes(value))
    .map(([value, label]) => ({ value, label }));
const results = {
  Clear: '已核对，可按要求治疗',
  Precaution: '需注意',
  Contraindicated: '存在禁忌',
  Unknown: '尚未核实',
};
const riskResults = Object.entries(results).map(([value, label]) => ({
  value,
  label,
}));
const ruleFields = new Set([
  'period_kind',
  'period_days',
  'period_limit',
  'gap_minutes',
  'weekdays',
  'equipment',
  'risk_disposition',
  'risk_assessed_at',
  'precautions',
  'overlap_reason',
]);

export default function OrderEditor({
  context,
  kind,
  initial,
  prepared,
  stagePreset,
  seed,
  timezone,
  siteNow,
  pending = [],
  editingIndex,
  disabled,
  onClose,
  onAdd,
  onDirty,
}: {
  context: S.Context;
  kind: 'Treatment' | 'Assessment';
  initial?: S.OrderItem;
  prepared?: Prepared;
  stagePreset?: Stage;
  seed?: Seed;
  timezone: string;
  siteNow?: string;
  pending?: S.OrderItem[];
  editingIndex?: number;
  disabled: boolean;
  onClose: () => void;
  onAdd: (item: S.OrderItem, again?: boolean) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const { message, modal } = App.useApp();
  const origin = seed?.ref || initial?.plan_ref;
  const change = initial?.continuation;
  const source = change
    ? context.records.find(
        (r) => r.name === change.source && r.doctype === 'Rehab Order',
      )
    : undefined;
  const firstDate = changeStart(source, change, prepared);
  const following = seed?.rest?.length;
  const schedule = seed?.line.schedule;
  const dailyPlan =
    seed &&
    /^(每天|每日)(最多)?(1|一)次$/.test(seed.line.frequency.replace(/\s/g, ''));
  const wide =
    !!Grid.useBreakpoint().xl && kind === 'Treatment' && !initial && !origin;
  const [form] = Form.useForm();
  const [risk, setRisk] = useState<readonly Risk[]>(
    initial?.prescription?.risk.checks || [
      { key: 'clinical_check', label: '适应证、禁忌及注意事项' },
    ],
  );
  const [assessor, setAssessor] = useState<Assessor>();
  const [linkedItems, setLinkedItems] = useState<LinkedItems>();
  const [linkAttempt, setLinkAttempt] = useState(0);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [durationDefaults, setDurationDefaults] = useState<
    S.OrderDuration | undefined
  >(() => {
    if (prepared) return prepared.duration;
    if (seed) {
      const limits = seed.choice.duration_defaults;
      return schedule && limits
        ? { ...limits, planned_duration: schedule.planned_duration }
        : limits;
    }
    const value = initial?.prescription;
    return (
      value && {
        planned_duration: value.planned_duration ?? value.duration_min,
        duration_min: value.duration_min,
        duration_max: value.duration_max,
      }
    );
  });
  const [durationError, setDurationError] = useState<string>();
  const [adjustDuration, setAdjustDuration] = useState(false);
  const assignee: string | undefined = Form.useWatch('assignee', form);
  const role: string | undefined = Form.useWatch('role', form);
  const selectedAssessor = assessor?.value === assignee ? assessor : undefined;
  const roleOptions = assessorRoles(selectedAssessor);
  const obsoleteRole = role && !roleOptions.some((r) => r.value === role);
  const roleNotice = selectedAssessor?.unverified
    ? '暂时无法核对原岗位，请清空执行人后重新选择。'
    : selectedAssessor && !roleOptions.length
      ? '原执行人暂无可用评估岗位，请重新选择执行人。'
      : selectedAssessor && obsoleteRole
        ? '原岗位已不可用，请重新选择本次评估岗位。'
        : undefined;
  const treatment = kind === 'Treatment';
  const visit = context.context;
  const patient = context.visit.row;
  const initialCare =
    initial?.care_setting ||
    seed?.care ||
    (patient.kind === 'inpatient' ? 'Inpatient' : 'Outpatient');
  const careSetting = Form.useWatch('care_setting', form) || initialCare;
  const selectedTherapy: string | undefined = Form.useWatch(
    'therapy_type',
    form,
  );
  const selectedItem: string | undefined = Form.useWatch('order_item', form);
  const template: string | undefined = Form.useWatch('template', form);
  const project = treatment ? selectedTherapy : template;
  const ruleItem = treatment ? selectedItem : undefined;
  const ruleReady = Boolean(project && (!treatment || ruleItem));
  const [ruleAttempt, setRuleAttempt] = useState(0);
  const ruleKey = JSON.stringify([
    visit.key,
    kind,
    project,
    ruleItem,
    ruleAttempt,
  ]);
  const [ruleResult, setRuleResult] = useState<{
    key: string;
    rule?: S.ReviewRequirement;
    error?: string;
  }>();
  const currentRule = ruleResult?.key === ruleKey ? ruleResult : undefined;
  useEffect(() => {
    if (!ruleReady || !project) return;
    let active = true;
    S.reviewRequirement(visit.key, kind, project, ruleItem).then(
      (rule) => {
        if (!active) return;
        setRuleResult(
          typeof rule?.required === 'boolean'
            ? { key: ruleKey, rule }
            : { key: ruleKey, error: '未能取得本项目的复核要求。' },
        );
      },
      (error) => {
        if (active) setRuleResult({ key: ruleKey, error: errorMessage(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [visit.key, kind, project, ruleItem, ruleReady, ruleKey]);
  const currentLinks =
    linkedItems?.therapy === selectedTherapy &&
    linkedItems?.care === careSetting
      ? linkedItems
      : undefined;
  const orderItems = currentLinks?.options ?? [];
  const loadingLinks = Boolean(selectedTherapy && !currentLinks);
  const validOrderItem = orderItems.some((row) => row.value === selectedItem);
  const formId = 'doctor-order-editor';
  const shortcuts = treatment
    ? [
        { key: 'project', label: '治疗项目与关联医嘱' },
        { key: 'period', label: '疗程与执行安排' },
        { key: 'risk', label: '频次与临床风险' },
        { key: 'clinical', label: '开立依据与复核' },
      ]
    : [
        { key: 'project', label: '评估内容与时限' },
        { key: 'period', label: '评估执行安排' },
        { key: 'clinical', label: '开立依据与复核' },
      ];
  function locate(key: string) {
    if (key === 'risk') setExpanded(['rules']);
    requestAnimationFrame(() => {
      const group = document.getElementById(`${formId}-${key}`);
      group?.focus({ preventScroll: true });
      group?.scrollIntoView({ block: 'start' });
    });
  }
  function chooseTherapy(choice?: S.Choice) {
    setLabel(choice?.label || '');
    setDurationDefaults(choice?.duration_defaults);
    setDurationError(choice?.duration_error);
    setAdjustDuration(false);
    setLinkedItems(undefined);
    form.setFieldsValue({
      therapy_type: choice?.value,
      clinical_reviewer: undefined,
      order_item: undefined,
      ...itemDefaults(),
    });
    onDirty(true);
  }
  const [continuous, setContinuous] = useState(false);
  const [queue, setQueue] = useState<S.Choice[]>([]);
  const [chooser, setChooser] = useState(false);
  const [prior, setPrior] = useState<S.Prior>();
  const [label, setLabel] = useState(seed?.choice.label || '');
  const edited = useRef(false);
  const generation = useRef(0);
  const formPane = useRef<HTMLDivElement>(null);
  const start = Form.useWatch('start_date', form);
  const end = Form.useWatch('end_date', form);
  const stage = Form.useWatch('stage', form);
  const sessions = Form.useWatch('sessions', form);
  const periodDays = Form.useWatch('period_days', form);
  const periodLimit = Form.useWatch('period_limit', form);
  const periodKind = Form.useWatch('period_kind', form);
  const dueDate = Form.useWatch('due_date', form);
  const asDate = (v?: string | dayjs.Dayjs) =>
    v && dayjs(v).isValid() ? dayjs(v).format('YYYY-MM-DD') : undefined;
  const conflicts = checkOrders(
    {
      kind,
      therapy_type: selectedTherapy,
      order_item: selectedItem,
      sessions,
      start_date: asDate(start),
      end_date: asDate(end),
      template,
      stage,
    },
    pending,
    context.records,
    editingIndex,
    change?.source,
  );
  const full = !initial && pending.length >= 30;
  const blocker = full
    ? '清单已达 30 项，请先处理待开清单。'
    : !treatment && conflicts.length
      ? '本次清单或待复核申请中已有同量表、同阶段的评估，请核对原申请。'
      : treatment && conflicts.some((r) => r.exact && r.pending)
        ? '待开清单中已有同项目、同医嘱、同日期和次数的安排，请核对已加入的项目。'
        : undefined;
  const needsReason = !!(
    treatment &&
    conflicts.some((r) => !r.later) &&
    !blocker &&
    !initial?.reuse_order
  );
  const alerts =
    blocker || conflicts.length ? (
      <Col span={24} className={browser.quick}>
        <Alert
          type="warning"
          showIcon
          title={
            blocker ||
            (conflicts.some((r) => r.exact)
              ? '已有同项目、同医嘱、同日期和次数的安排，请核对是否仍需新开'
              : '同一治疗项目的有效期有重叠，请核对是否仍需新开')
          }
          description={conflicts.map((hit) => (
            <div key={hit.source}>
              {hit.source} · {hit.detail}
              {hit.later && !hit.exact && ' · 请在该行核对新开依据'}
            </div>
          ))}
        />
      </Col>
    ) : null;
  const previousAssessment = template
    ? context.assessment_history?.find(
        (r) => r.assessment_template === template && r.status === 'Completed',
      )
    : undefined;
  const fixedInitial =
    !treatment &&
    (stage || initial?.stage || stagePreset || 'Initial') === 'Initial' &&
    context.visit.row.kind === 'outpatient' &&
    !!context.visit.row.date;
  const expiredInitial =
    fixedInitial && siteNow && context.visit.row.date < siteNow.slice(0, 10);
  const routeDept = initial?.route_department;
  useEffect(() => {
    if (fixedInitial)
      form.setFieldValue('due_date', dayjs(context.visit.row.date));
  }, [fixedInitial, form, context.visit.row.date]);
  const hospitalDate = siteNow ? dayjs(siteNow.slice(0, 10)) : undefined;
  function preset(fields: Record<string, unknown>) {
    edited.current = true;
    if ('start_date' in fields || 'end_date' in fields)
      form.setFieldValue('overlap_reason', undefined);
    form.setFieldsValue(fields);
    onDirty(true);
  }
  function prepare(
    choice?: S.Choice,
    history?: S.Prior,
    rest: S.Choice[] = [],
    care = careSetting,
  ) {
    generation.current++;
    edited.current = false;
    form.resetFields();
    form.setFieldsValue({ care_setting: care });
    setExpanded([]);
    setPrior(history);
    setQueue(rest);
    setRuleAttempt((n) => n + 1);
    setLinkAttempt((n) => n + 1);
    setRisk([{ key: 'clinical_check', label: '适应证、禁忌及注意事项' }]);
    chooseTherapy(choice);
    onDirty(!!choice);
    setChooser(false);
    const pane = formPane.current;
    if (wide) pane?.scrollTo({ top: 0 });
    else pane?.scrollIntoView({ block: 'start' });
  }
  function chooseProject(
    choice: S.Choice,
    history?: S.Prior,
    rest?: S.Choice[],
  ) {
    if (selectedTherapy === choice.value && !history && !rest) {
      setChooser(false);
      return;
    }
    if (pending.length + 1 + (rest?.length || 0) > 30) {
      message.warning('加入后将超过 30 项，请先处理待开清单。');
      return;
    }
    const apply = () => prepare(choice, history, rest);
    if (
      !selectedTherapy &&
      !edited.current &&
      !risk.some((row) => row.finding || row.result)
    ) {
      apply();
      return;
    }
    modal.confirm({
      ...confirmProps,
      title: '切换治疗项目？',
      content: `将清除当前表单的疗程安排、临床说明和风险核对${queue.length ? '，并退出当前套餐' : ''}，已加入待开清单的项目会保留。`,
      okText: '切换项目',
      cancelText: '继续编辑',
      onOk: apply,
    });
  }
  const directory = (
    <ProjectBrowser
      visit={visit.key}
      care={careSetting}
      value={selectedTherapy}
      onChoose={chooseProject}
      disabled={disabled}
    />
  );
  const next = queue[0];
  const again =
    treatment && !initial && pending.length < 29 && Boolean(next || continuous);
  function updateRisk(key: string, updates: Partial<Risk>) {
    edited.current = true;
    setRisk((previous) =>
      previous.map((row) => (row.key === key ? { ...row, ...updates } : row)),
    );
    onDirty(true);
  }
  const lookup = async (
    type: string,
    keyword = '',
    filters?: Parameters<typeof S.references>[3],
  ) => {
    try {
      return await S.references(visit.key, type, keyword, filters);
    } catch (e) {
      message.error(errorMessage(e));
      return [];
    }
  };
  const loadAssessors = async (keyword = '') => {
    const rows = await lookup('assessor', keyword);
    const eligible = rows.filter((row) => assessorRoles(row).length);
    // Only recover the saved person on first load. Search results never own the selection.
    const saved = initial?.assignee;
    if (
      !keyword &&
      saved &&
      !assessor &&
      form.getFieldValue('assignee') === saved
    ) {
      let match: Assessor | undefined = rows.find((row) => row.value === saved);
      if (!match) {
        try {
          const matches = await S.references(visit.key, 'assessor', saved);
          match = matches.find((row) => row.value === saved);
          if (match && assessorRoles(match).length) eligible.push(match);
        } catch {
          match = { value: saved, label: saved, unverified: true };
        }
      }
      setAssessor(
        (current) => current ?? match ?? { value: saved, label: saved },
      );
    }
    return eligible;
  };
  useEffect(() => {
    if (!treatment || !selectedTherapy) return;
    let active = true;
    const request = { therapy: selectedTherapy, care: careSetting };
    S.references(visit.key, 'linked_order_item', '', {
      therapy_type: selectedTherapy,
      care_setting: careSetting,
    }).then(
      (options) => {
        if (!active) return;
        setLinkedItems({ ...request, options });
        const preferred =
          !prior && !initial ? options.find((r) => r.preferred) : undefined;
        if (
          (options.length === 1 ||
            preferred ||
            (prior && options.some((r) => r.value === prior.order_item))) &&
          form.getFieldValue('therapy_type') === selectedTherapy &&
          form.getFieldValue('care_setting') === careSetting &&
          !form.getFieldValue('order_item')
        ) {
          const item =
            options.find((r) => r.value === prior?.order_item) ??
            preferred ??
            options[0];
          form.setFieldsValue({
            order_item: item.value,
            ...(!origin ? itemDefaults(item) : {}),
            ...(prior && item.value === prior.order_item
              ? {
                  ...prior.schedule,
                  order_term: prior.order_term,
                  sessions: prior.sessions,
                }
              : {}),
          });
        }
      },
      (error) => {
        if (active)
          setLinkedItems({
            ...request,
            options: [],
            error: errorMessage(error),
          });
      },
    );
    return () => {
      active = false;
    };
  }, [
    treatment,
    selectedTherapy,
    careSetting,
    form,
    visit.key,
    linkAttempt,
    initial,
    prior,
    origin,
  ]);
  const values = initial
    ? {
        ...initial,
        care_setting: initialCare,
        ...initial.prescription,
        ...prepared?.schedule,
        change_reason: change?.reason,
        planned_duration:
          initial.prescription?.planned_duration ??
          initial.prescription?.duration_min,
        risk_disposition: initial.prescription?.risk.disposition,
        risk_assessed_at: initial.prescription?.risk.assessed_at,
        precautions: initial.prescription?.risk.precautions,
      }
    : {
        sessions: 1,
        care_setting: initialCare,
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        period_kind: 'Calendar',
        period_days: 1,
        gap_minutes: 0,
        stage: stagePreset || 'Initial',
        therapy_type: seed?.choice.value,
        ...(seed
          ? {
              start_date: seed.line.starts_on,
              end_date: seed.line.ends_on,
              sessions: seed.line.sessions,
              order_term:
                seed.line.starts_on === seed.line.ends_on &&
                seed.line.sessions === 1
                  ? 'Temporary'
                  : 'Long Term',
              notes: seed.line.purpose,
              ...(dailyPlan ? { period_limit: 1 } : {}),
              ...schedule,
            }
          : {}),
      };
  return (
    <ClinicalDrawer
      visit={patient}
      kind={treatment ? 'treatment' : 'assessment'}
      extra={
        <Dropdown
          trigger={['click']}
          menu={{ items: shortcuts, onClick: ({ key }) => locate(key) }}
        >
          <Button
            type="text"
            size="small"
            icon={<UnorderedListOutlined aria-hidden />}
          >
            快速定位
          </Button>
        </Dropdown>
      }
      identityLabel="本次就诊"
      identityExtra={<small>医院时间 {timezone}</small>}
      open
      title={
        change
          ? modeName(change.mode) + '长期医嘱'
          : `${initial ? '编辑' : '新建'}${S.kindName(kind)}`
      }
      size={wide ? 'min(1190px, 100vw)' : 'min(880px, 100vw)'}
      bodyClass={wide ? browser.body : undefined}
      mask={{ closable: false }}
      keyboard={!disabled}
      closable={{ disabled }}
      onClose={onClose}
      footer={
        <div className={browser.footer}>
          {treatment && !initial && !origin && (
            <Checkbox
              checked={continuous}
              disabled={disabled || pending.length >= 29}
              onChange={(e) => setContinuous(e.target.checked)}
            >
              连续开立
            </Checkbox>
          )}
          <small>
            待开 {pending.length + (initial && !prepared ? 1 : 0)} / 30
          </small>
          <Space style={{ marginLeft: 'auto' }}>
            <Button disabled={disabled} onClick={onClose}>
              取消
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              form={formId}
              disabled={
                disabled ||
                !!expiredInitial ||
                !!blocker ||
                !currentRule?.rule ||
                (!treatment &&
                  Boolean(assignee && (!selectedAssessor || roleNotice))) ||
                (treatment && (!validOrderItem || !durationDefaults))
              }
            >
              {following
                ? '加入并开下一项'
                : initial && !prepared
                  ? '更新待开项目'
                  : next
                    ? '加入并开下一项'
                    : again
                      ? '加入并继续'
                      : '加入待开清单'}
            </Button>
          </Space>
        </div>
      }
    >
      <div className={wide ? browser.split : undefined}>
        {wide && directory}
        {!wide && treatment && !initial && !origin && (
          <Modal
            open={chooser}
            footer={null}
            onCancel={() => setChooser(false)}
            {...dialogProps}
            title={<SurfaceTitle kind="treatment">项目目录</SurfaceTitle>}
            destroyOnHidden
          >
            <div className={browser.mobile}>{directory}</div>
          </Modal>
        )}
        <div ref={formPane} className={wide ? browser.form : undefined}>
          {seed?.rest?.length ? (
            <div className={browser.sequence}>
              <div>
                方案中还有 {seed.rest.length} 项 · 下一项{' '}
                {seed.rest[0].choice.label}
              </div>
            </div>
          ) : null}
          {next && (
            <div className={browser.sequence}>
              <div>
                套餐余下 {queue.length} 项 · 下一项 {next.label}
              </div>
              <Button
                size="small"
                disabled={disabled}
                onClick={() =>
                  modal.confirm({
                    ...confirmProps,
                    title: '跳过当前项目？',
                    content: '当前表单将清空，已加入待开清单的项目保留。',
                    okText: '跳过',
                    cancelText: '继续编辑',
                    onOk: () => prepare(next, undefined, queue.slice(1)),
                  })
                }
              >
                跳过当前
              </Button>
            </div>
          )}
          {prior && (
            <Alert
              className={browser.quick}
              type={
                currentLinks &&
                !orderItems.some((r) => r.value === prior.order_item)
                  ? 'warning'
                  : 'info'
              }
              showIcon
              title={`引用既往医嘱 · ${prior.name}`}
              description={
                currentLinks &&
                !orderItems.some((r) => r.value === prior.order_item)
                  ? '原关联医嘱已不可用，仅带入治疗项目。请重新核对关联、次数和频次。'
                  : '只沿用原项目、期限类型、次数和频次安排。请重新核对设备、日期、风险与临床依据。'
              }
            />
          )}
          <ProForm<Record<string, unknown>>
            form={form}
            name={formId}
            id={formId}
            initialValues={values}
            disabled={disabled}
            grid
            rowProps={{ gutter: 16 }}
            colProps={{ xs: 24, md: 12 }}
            onValuesChange={(changes) => {
              edited.current = true;
              onDirty(true);
              if ('stage' in changes || 'template' in changes)
                form.setFieldValue('reuse_assessment', false);
              if (
                'start_date' in changes ||
                'end_date' in changes ||
                'order_item' in changes
              )
                form.setFieldValue('overlap_reason', undefined);
              if (
                'therapy_type' in changes ||
                'order_item' in changes ||
                'template' in changes ||
                'care_setting' in changes
              ) {
                form.setFieldValue('clinical_reviewer', undefined);
              }
            }}
            onFinishFailed={({ errorFields }) => {
              const first = errorFields[0]?.name;
              if (!first) return;
              if (ruleFields.has(String(first[0]))) setExpanded(['rules']);
              requestAnimationFrame(() =>
                form.scrollToField(first, { focus: true, block: 'center' }),
              );
            }}
            submitter={false}
            onFinish={async (v) => {
              if (
                seed &&
                (v.therapy_type !== seed.choice.value ||
                  Number(v.sessions) !== seed.line.sessions ||
                  String(v.start_date) < seed.line.starts_on ||
                  String(v.end_date) > seed.line.ends_on)
              ) {
                message.warning(
                  '医嘱次数须与原方案一致，日期不能超出该项目的计划范围。',
                );
                return false;
              }
              if (
                dailyPlan &&
                (v.period_kind !== 'Calendar' ||
                  Number(v.period_days) !== 1 ||
                  Number(v.period_limit) !== 1)
              ) {
                setExpanded(['rules']);
                message.warning(
                  '本项方案要求每天一次，请核对医嘱频次或先调整方案。',
                );
                return false;
              }
              if (blocker) {
                message.warning(blocker);
                return false;
              }
              if (
                !currentRule?.rule ||
                (treatment
                  ? v.therapy_type !== project || v.order_item !== ruleItem
                  : v.template !== project)
              ) {
                message.warning('请先取得当前项目的院内复核要求。');
                return false;
              }
              if (
                !treatment &&
                !routeDept &&
                (selectedAssessor?.value !== v.assignee ||
                  !roleOptions.some((option) => option.value === v.role))
              ) {
                message.warning(roleNotice || '请核对评估执行人和执行岗位。');
                return false;
              }
              if (
                treatment &&
                (currentLinks?.therapy !== v.therapy_type ||
                  currentLinks?.care !== v.care_setting ||
                  !orderItems.some((row) => row.value === v.order_item))
              ) {
                message.error('请选择当前治疗项目可用的医嘱项目。');
                return false;
              }
              if (
                treatment &&
                risk.some(
                  (r) =>
                    !r.label?.trim() ||
                    !r.result ||
                    (r.result !== 'Clear' && !r.finding?.trim()),
                )
              ) {
                setExpanded(['rules']);
                const index = risk.findIndex(
                  (row) =>
                    !row.label?.trim() ||
                    !row.result ||
                    (row.result !== 'Clear' && !row.finding?.trim()),
                );
                const field = !risk[index].label?.trim()
                  ? 'label'
                  : !risk[index].result
                    ? 'result'
                    : 'finding';
                requestAnimationFrame(() =>
                  document
                    .getElementById(`doctor-risk-${index}-${field}`)
                    ?.focus(),
                );
                message.error(
                  '请完整核对风险条目，并填写需注意、禁忌或未核实项的发现。',
                );
                return false;
              }
              const common = {
                ...initial,
                kind,
                clinical_reviewer: currentRule.rule.required
                  ? (v.clinical_reviewer as string)
                  : undefined,
                notes: String(v.notes || ''),
              };
              const duration = adjustDuration
                ? {
                    planned_duration: v.planned_duration as number,
                    duration_min: v.duration_min as number,
                    duration_max: v.duration_max as number,
                  }
                : durationDefaults;
              if (
                treatment &&
                (!duration ||
                  !durationFields.every((field) => {
                    const minutes = duration[field];
                    return (
                      Number.isInteger(minutes) &&
                      minutes >= 1 &&
                      minutes <= 720
                    );
                  }) ||
                  duration.planned_duration < duration.duration_min ||
                  duration.planned_duration > duration.duration_max)
              ) {
                message.error('单次预约时长须在最短和最长时长之间。');
                return;
              }
              const item: S.OrderItem = treatment
                ? {
                    ...common,
                    ...(origin ? { plan_ref: origin } : {}),
                    ...(change
                      ? {
                          continuation: {
                            ...change,
                            reason: String(v.change_reason || '').trim(),
                          },
                        }
                      : {}),
                    order_item: String(v.order_item),
                    therapy_type: String(v.therapy_type),
                    sessions: Number(v.sessions),
                    order_term: String(v.order_term),
                    care_setting: String(v.care_setting),
                    start_date: String(v.start_date),
                    end_date: String(v.end_date),
                    ...(initial?.team && initial.therapy_type === v.therapy_type
                      ? { team: initial.team }
                      : {}),
                    overlap_reason: String(v.overlap_reason || ''),
                    prescription: {
                      ...initial?.prescription,
                      schema:
                        initial?.prescription?.schema ||
                        'rehab-prescription-v1',
                      ...(duration as S.OrderDuration),
                      period_kind: String(v.period_kind),
                      period_days: Number(v.period_days),
                      period_limit: Number(v.period_limit),
                      gap_minutes: Number(v.gap_minutes),
                      weekdays: v.weekdays as number[],
                      equipment: String(v.equipment),
                      risk: {
                        disposition: String(v.risk_disposition),
                        assessed_at: String(v.risk_assessed_at),
                        checks: risk.map((r) => ({
                          key: r.key,
                          label: r.label,
                          result: String(r.result),
                          finding: r.finding || '',
                        })),
                        precautions: String(v.precautions || ''),
                      },
                    },
                  }
                : {
                    ...common,
                    template: String(v.template),
                    assignee: routeDept ? undefined : String(v.assignee),
                    role: routeDept ? undefined : String(v.role),
                    stage: String(v.stage),
                    due_date: fixedInitial
                      ? context.visit.row.date
                      : String(v.due_date),
                    reuse_assessment: Boolean(v.reuse_assessment),
                  };
              if (following) {
                onAdd(item, true);
                message.success('已加入待开清单，请核对下一项。');
              } else if (again) {
                onAdd(item, true);
                prepare(next, undefined, queue.slice(1));
                message.success('已加入待开清单，请核对下一项。');
              } else {
                onAdd(item);
                onDirty(false);
              }
              return true;
            }}
          >
            {treatment ? (
              <>
                {change && (
                  <ChangeForm
                    value={change}
                    baseline={prepared?.baseline}
                    source={source}
                    first={firstDate}
                  />
                )}
                {origin && !seed && (
                  <Col span={24}>
                    <Alert
                      type="info"
                      showIcon
                      title={`来源方案 ${origin.plan} · 第 ${origin.line} 项`}
                      description="核对时将重新检查方案状态、次数和日期。如方案已调整，请移除本项并从最新方案开立。"
                    />
                  </Col>
                )}
                {seed && selectedTherapy === seed.choice.value && (
                  <Col span={24}>
                    <Alert
                      showIcon
                      type="info"
                      className={browser.quick}
                      title={`方案参考 · ${seed.title}`}
                      description={
                        <>
                          {seed.line.purpose} ｜ {seed.line.frequency}，共{' '}
                          {seed.line.sessions} 次 ｜ {seed.line.starts_on} 至{' '}
                          {seed.line.ends_on}
                          {schedule
                            ? ` · 单次 ${schedule.planned_duration} 分钟。频次和时长来自已复核的治疗方案，如需更改请先调整方案。`
                            : '。请核对本项频次、资源要求及临床风险。'}
                          <div>
                            第 {seed.ref.line} 项 · {seed.line.resource} ·{' '}
                            {roles[seed.line.responsible_role]}
                          </div>
                        </>
                      }
                    />
                  </Col>
                )}
                <ClinicalFormGroup
                  anchorId={`${formId}-project`}
                  title="治疗项目与关联医嘱"
                >
                  {!initial || origin || change ? (
                    <Col xs={24} md={12}>
                      <Form.Item
                        name="therapy_type"
                        getValueProps={(id) => ({ value: label || id })}
                        label="治疗项目"
                        rules={[{ required: true }]}
                      >
                        <Input
                          readOnly
                          placeholder={
                            wide ? '请从左侧选择治疗项目' : '点击选择治疗项目'
                          }
                          onClick={() =>
                            !wide && !origin && !change && setChooser(true)
                          }
                          suffix={
                            !wide &&
                            !origin &&
                            !change && (
                              <Button
                                type="link"
                                size="small"
                                onClick={() => setChooser(true)}
                              >
                                项目目录
                              </Button>
                            )
                          }
                        />
                      </Form.Item>
                    </Col>
                  ) : (
                    <ProFormSelect
                      name="therapy_type"
                      label="治疗项目"
                      rules={[{ required: true }]}
                      showSearch
                      params={{
                        care_setting: careSetting,
                        therapy_type: selectedTherapy,
                      }}
                      request={({ keyWords, ...filters }) =>
                        lookup('treatment_project', keyWords, filters)
                      }
                      fieldProps={{
                        placeholder: '搜索治疗项目名称或编码',
                        onChange: (_, option) => {
                          const choice = Array.isArray(option)
                            ? undefined
                            : (option as S.Choice | undefined);
                          chooseTherapy(choice);
                        },
                      }}
                    />
                  )}
                  <ProFormSelect
                    name="order_item"
                    label="医嘱项目"
                    rules={[{ required: true }]}
                    options={orderItems}
                    showSearch
                    fieldProps={{
                      loading: loadingLinks,
                      disabled:
                        disabled ||
                        !!change ||
                        !orderItems.length ||
                        (orderItems.length === 1 && validOrderItem),
                      placeholder: selectedTherapy
                        ? '选择关联的医嘱项目'
                        : '先选择治疗项目',
                      showSearch: { optionFilterProp: 'label' },
                      onChange: (value) => {
                        if (origin) return;
                        form.setFieldsValue(
                          itemDefaults(
                            orderItems.find((row) => row.value === value),
                          ),
                        );
                      },
                    }}
                    extra={
                      currentLinks?.error ? (
                        <Space wrap>
                          <Typography.Text type="danger">
                            {currentLinks.error}
                          </Typography.Text>
                          <Button
                            type="link"
                            size="small"
                            disabled={disabled}
                            onClick={() => {
                              setLinkedItems(undefined);
                              setLinkAttempt((value) => value + 1);
                            }}
                          >
                            重试
                          </Button>
                        </Space>
                      ) : currentLinks && !orderItems.length ? (
                        '没有可用的关联医嘱项目，请核对项目关联、启用状态和权限。'
                      ) : currentLinks && selectedItem && !validOrderItem ? (
                        '原医嘱项目已不在可用关联中，请重新选择。'
                      ) : orderItems.length === 1 && validOrderItem ? (
                        '已带出此治疗项目唯一可用的医嘱项目。'
                      ) : orderItems.some(
                          (r) => r.preferred && r.value === selectedItem,
                        ) ? (
                        '当前为项目首选医嘱，可按本次需要改选。'
                      ) : undefined
                    }
                  />
                  {selectedTherapy && (
                    <Col span={24}>
                      {durationDefaults ? (
                        <Space wrap style={{ width: '100%', marginBottom: 12 }}>
                          <Typography.Text>
                            单次预约时长 {durationDefaults.planned_duration}{' '}
                            分钟
                            {durationDefaults.duration_min !==
                              durationDefaults.duration_max &&
                              ` · 允许 ${durationDefaults.duration_min}–${durationDefaults.duration_max} 分钟`}
                          </Typography.Text>
                          <Checkbox
                            checked={adjustDuration}
                            disabled={disabled || !!schedule}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setAdjustDuration(checked);
                              if (checked)
                                form.setFieldsValue(durationDefaults);
                              onDirty(true);
                            }}
                          >
                            调整本次医嘱时长
                          </Checkbox>
                          {adjustDuration && (
                            <Row gutter={16}>
                              {(
                                [
                                  ['planned_duration', '单次预约时长（分钟）'],
                                  ['duration_min', '单次最短时长（分钟）'],
                                  ['duration_max', '单次最长时长（分钟）'],
                                ] as const
                              ).map(([field, label]) => (
                                <ProFormDigit
                                  key={field}
                                  name={field}
                                  label={label}
                                  min={1}
                                  max={720}
                                  fieldProps={{ precision: 0 }}
                                  colProps={{ xs: 24, md: 8 }}
                                  rules={[{ required: true }]}
                                />
                              ))}
                            </Row>
                          )}
                        </Space>
                      ) : (
                        <Alert
                          type="warning"
                          showIcon
                          title={
                            durationError || '请核对所选治疗项目的默认时长。'
                          }
                        />
                      )}
                    </Col>
                  )}
                </ClinicalFormGroup>
                <ClinicalFormGroup
                  anchorId={`${formId}-period`}
                  title="疗程与执行安排"
                >
                  <ProFormSelect
                    name="order_term"
                    disabled={!!change}
                    label="医嘱期限"
                    valueEnum={{ Temporary: '临时', 'Long Term': '长期' }}
                    rules={[{ required: true }]}
                  />
                  <ProFormDigit
                    name="sessions"
                    disabled={!!origin}
                    label="计划次数"
                    min={1}
                    max={10000}
                    fieldProps={{ precision: 0 }}
                    rules={[{ required: true }]}
                  />
                  <ProFormDatePicker
                    name="start_date"
                    label="开始日期"
                    fieldProps={
                      firstDate ? { minDate: dayjs(firstDate) } : undefined
                    }
                    rules={[
                      { required: true },
                      {
                        validator: (_: unknown, value: string | dayjs.Dayjs) =>
                          !value ||
                          !firstDate ||
                          !dayjs(value).isBefore(firstDate, 'day')
                            ? Promise.resolve()
                            : Promise.reject(
                                new Error('最早可从 ' + firstDate + ' 生效'),
                              ),
                      },
                    ]}
                  />
                  <ProFormDatePicker
                    name="end_date"
                    label="结束日期"
                    rules={[
                      { required: true },
                      {
                        validator: (_: unknown, v: string) =>
                          !v ||
                          !dayjs(v).isBefore(
                            form.getFieldValue('start_date'),
                            'day',
                          )
                            ? Promise.resolve()
                            : Promise.reject(
                                new Error('结束日期不能早于开始日期'),
                              ),
                      },
                    ]}
                  />
                  {alerts}
                  <Col span={24} className={browser.quick}>
                    <div className={browser.presets}>
                      <small>开始</small>
                      {['今天', '明天'].map((title, i) => (
                        <Button
                          autoInsertSpace={false}
                          size="small"
                          key={title}
                          disabled={
                            disabled ||
                            !hospitalDate?.isValid() ||
                            !!(
                              firstDate &&
                              hospitalDate
                                ?.add(i, 'day')
                                .isBefore(firstDate, 'day')
                            )
                          }
                          onClick={() => {
                            const date = hospitalDate?.add(i, 'day');
                            const span =
                              start && end
                                ? dayjs(end).diff(dayjs(start), 'day')
                                : 0;
                            preset({
                              start_date: date,
                              end_date: date?.add(Math.max(span, 0), 'day'),
                            });
                          }}
                        >
                          {title}
                        </Button>
                      ))}
                      <small>疗程</small>
                      {[1, 7, 14, 28].map((n) => (
                        <Button
                          key={n}
                          autoInsertSpace={false}
                          size="small"
                          disabled={
                            disabled || (!start && !hospitalDate?.isValid())
                          }
                          onClick={() => {
                            const date = start ? dayjs(start) : hospitalDate;
                            preset({
                              start_date: date,
                              end_date: date?.add(n - 1, 'day'),
                            });
                          }}
                        >
                          {n === 1 ? '当天' : `${n} 天`}
                        </Button>
                      ))}
                    </div>
                    <div className={browser.presets}>
                      <small>频次</small>
                      {[
                        [1, 1],
                        [1, 2],
                        [7, 3],
                        [7, 5],
                      ].map(([days, cap]) => (
                        <Button
                          key={`${days}-${cap}`}
                          size="small"
                          type={
                            periodKind === 'Calendar' &&
                            periodDays === days &&
                            periodLimit === cap
                              ? 'primary'
                              : 'default'
                          }
                          disabled={disabled || !!schedule}
                          onClick={() =>
                            preset({
                              period_kind: 'Calendar',
                              period_days: days,
                              period_limit: cap,
                            })
                          }
                        >
                          {days === 1 ? '每日' : '每 7 天'}最多 {cap} 次
                        </Button>
                      ))}
                    </div>
                    <div className={browser.summary}>
                      {asDate(start) &&
                      asDate(end) &&
                      dayjs(end).diff(dayjs(start), 'day') >= 0
                        ? `共 ${dayjs(end).diff(dayjs(start), 'day') + 1} 天`
                        : '请选择有效期'}{' '}
                      · 计划 {sessions || '—'} 次 ·{' '}
                      {periodLimit && periodDays
                        ? `${periodKind === 'Rolling' ? '滚动' : '固定'}每 ${periodDays} 天最多 ${periodLimit} 次`
                        : '请设置频次上限'}
                    </div>
                  </Col>
                  {needsReason && (
                    <ProFormTextArea
                      name="overlap_reason"
                      label="相同项目仍需新开时的临床依据"
                      colProps={{ span: 24 }}
                      rules={[{ required: true, whitespace: true, max: 2000 }]}
                    />
                  )}
                  <ProFormSelect
                    fieldProps={{
                      allowClear: false,
                      onChange: (care: string) => {
                        if (initial) return;
                        if (!selectedTherapy) {
                          return;
                        }
                        form.setFieldValue('care_setting', careSetting);
                        modal.confirm({
                          ...confirmProps,
                          title: '切换执行场景？',
                          content:
                            '当前项目、套餐队列和已填内容将清空。已加入清单的项目保留。',
                          okText: '切换场景',
                          cancelText: '继续编辑',
                          onOk: () => prepare(undefined, undefined, [], care),
                        });
                      },
                    }}
                    name="care_setting"
                    disabled={!!origin || !!change}
                    label="执行场景"
                    options={
                      context.visit.row.kind === 'inpatient'
                        ? [
                            { value: 'Inpatient', label: '住院' },
                            { value: 'Bedside', label: '床旁' },
                          ]
                        : [{ value: 'Outpatient', label: '门诊' }]
                    }
                    rules={[{ required: true }]}
                  />
                  {currentRule?.rule?.execution_role_label && (
                    <Col span={24}>
                      <Typography.Text>
                        执行人员须{currentRule.rule.execution_role_label}
                      </Typography.Text>
                    </Col>
                  )}
                </ClinicalFormGroup>
                <Col
                  span={24}
                  className={styles.formGroup}
                  id={`${formId}-risk`}
                  tabIndex={-1}
                >
                  <Collapse
                    activeKey={expanded}
                    onChange={(keys) =>
                      setExpanded(Array.isArray(keys) ? keys : [keys])
                    }
                    items={[
                      {
                        key: 'rules',
                        label: '频次与临床风险核对（必填）',
                        forceRender: true,
                        children: (
                          <Row gutter={16}>
                            <ProFormSelect
                              name="period_kind"
                              disabled={!!schedule}
                              label="频次计算方式"
                              valueEnum={{
                                Calendar: '固定日历周期',
                                Rolling: '滚动时间窗',
                              }}
                              rules={[{ required: true }]}
                            />
                            <ProFormDigit
                              name="period_days"
                              disabled={!!schedule}
                              label="每周期天数"
                              min={1}
                              max={366}
                              fieldProps={{ precision: 0 }}
                              rules={[{ required: true }]}
                            />
                            <ProFormDigit
                              name="period_limit"
                              disabled={!!schedule}
                              label="每周期次数上限"
                              min={1}
                              max={10000}
                              fieldProps={{ precision: 0 }}
                              rules={[{ required: true }]}
                            />
                            <ProFormDigit
                              name="gap_minutes"
                              label="两次治疗最短间隔（分钟）"
                              min={0}
                              max={527040}
                              fieldProps={{ precision: 0 }}
                              rules={[{ required: true }]}
                            />
                            <ProFormCheckbox.Group
                              name="weekdays"
                              label="允许治疗的星期"
                              colProps={{ span: 24 }}
                              options={[
                                '周一',
                                '周二',
                                '周三',
                                '周四',
                                '周五',
                                '周六',
                                '周日',
                              ].map((label, value) => ({ label, value }))}
                              rules={[
                                { required: true, type: 'array', min: 1 },
                              ]}
                            />
                            <ProFormSelect
                              name="equipment"
                              label="设备要求"
                              valueEnum={{
                                Required: '必须使用设备',
                                Optional: '按需使用',
                              }}
                              rules={[{ required: true }]}
                            />
                            <Col span={24}>
                              <Typography.Title level={5}>
                                临床风险核对
                              </Typography.Title>
                            </Col>
                            <Col span={24}>
                              {risk.map((item, index) => (
                                <ProCard
                                  key={item.key}
                                  size="small"
                                  variant="outlined"
                                  className={styles.riskCard}
                                >
                                  <Row gutter={12}>
                                    <Col xs={24} md={12}>
                                      <Form.Item
                                        label="风险核对项"
                                        htmlFor={`doctor-risk-${index}-label`}
                                        required
                                      >
                                        <Input
                                          id={`doctor-risk-${index}-label`}
                                          disabled={disabled}
                                          value={item.label}
                                          onChange={(event) =>
                                            updateRisk(item.key, {
                                              label: event.target.value,
                                            })
                                          }
                                        />
                                      </Form.Item>
                                    </Col>
                                    <Col xs={24} md={12}>
                                      <Form.Item
                                        label="核对结果"
                                        htmlFor={`doctor-risk-${index}-result`}
                                        required
                                      >
                                        <Select
                                          id={`doctor-risk-${index}-result`}
                                          placeholder="选择本项核对结果"
                                          disabled={disabled}
                                          options={riskResults}
                                          value={item.result}
                                          onChange={(result) =>
                                            updateRisk(item.key, { result })
                                          }
                                        />
                                      </Form.Item>
                                    </Col>
                                    <Col span={24}>
                                      <Form.Item
                                        label="核对发现"
                                        htmlFor={`doctor-risk-${index}-finding`}
                                        required={Boolean(
                                          item.result &&
                                            item.result !== 'Clear',
                                        )}
                                      >
                                        <Input.TextArea
                                          id={`doctor-risk-${index}-finding`}
                                          disabled={disabled}
                                          autoSize={{ minRows: 2, maxRows: 6 }}
                                          value={item.finding}
                                          onChange={(event) =>
                                            updateRisk(item.key, {
                                              finding: event.target.value,
                                            })
                                          }
                                        />
                                      </Form.Item>
                                    </Col>
                                  </Row>
                                </ProCard>
                              ))}
                            </Col>
                            <ProFormRadio.Group
                              colProps={{ span: 24 }}
                              name="risk_disposition"
                              label="风险核对结论"
                              valueEnum={{
                                Clear: '已核对，无需额外处置',
                                Precautions: '按注意事项治疗',
                                'Do Not Treat': '暂不治疗',
                              }}
                              rules={[{ required: true }]}
                            />
                            <ProFormDateTimePicker
                              colProps={{ xs: 24, md: 12 }}
                              name="risk_assessed_at"
                              label="实际核对时间（医院时间）"
                              rules={[{ required: true }]}
                            />
                            <Col xs={24} md={12}>
                              <Space wrap className={browser.dateButtons}>
                                <Button
                                  size="small"
                                  disabled={disabled}
                                  onClick={async () => {
                                    try {
                                      const active = generation.current;
                                      const v = await S.options();
                                      if (active !== generation.current) return;
                                      edited.current = true;
                                      form.setFieldValue(
                                        'risk_assessed_at',
                                        dayjs(v.site_now),
                                      );
                                      onDirty(true);
                                    } catch (e) {
                                      message.error(errorMessage(e));
                                    }
                                  }}
                                >
                                  使用当前医院时间
                                </Button>
                                <Typography.Text type="secondary">
                                  不自动代替医生完成风险核对
                                </Typography.Text>
                              </Space>
                            </Col>
                            <ProFormTextArea
                              name="precautions"
                              label="注意及处置方案"
                              colProps={{ span: 24 }}
                            />
                            {!needsReason && (
                              <ProFormTextArea
                                name="overlap_reason"
                                label="相同项目仍需新开时的临床依据"
                                colProps={{ span: 24 }}
                                extra="存在重叠医嘱时由服务端校验，不能只通过重复点击继续。"
                              />
                            )}
                          </Row>
                        ),
                      },
                    ]}
                  />
                </Col>
              </>
            ) : (
              <>
                <ClinicalFormGroup
                  anchorId={`${formId}-project`}
                  title="评估内容与时限"
                >
                  <Col span={24}>
                    <Form.Item
                      label="评估阶段"
                      extra={
                        patient.kind === 'outpatient' &&
                        (stage === 'Interim' || stage === 'Final')
                          ? '跨日评估须在下达后进入「诊疗概览」对应的评估阶段，先将任务关联到本次就诊的有效疗程。'
                          : undefined
                      }
                      name="stage"
                      rules={[{ required: true }]}
                    >
                      <Radio.Group
                        buttonStyle="solid"
                        optionType="button"
                        options={[
                          { value: 'Initial', label: '初期评估' },
                          { value: 'Interim', label: '中期评估' },
                          { value: 'Final', label: '出院 / 终期' },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <ProFormSelect
                    name="template"
                    label="评估量表"
                    placeholder="输入名称检索可用量表"
                    colProps={{ span: 24 }}
                    showSearch
                    request={async ({ keyWords }) =>
                      lookup('template', keyWords)
                    }
                    rules={[{ required: true }]}
                  />
                  {template && (
                    <Col span={24} className={browser.quick}>
                      <div className={browser.summary}>
                        {previousAssessment
                          ? `最近一次完成 · ${previousAssessment.assessed_at?.slice(0, 10) || '日期未记录'} · ${previousAssessment.template_name_snapshot || template}${previousAssessment.total_score != null ? ` · ${previousAssessment.total_score} 分` : ''}`
                          : '可见的近期记录中没有此量表的已完成评估'}
                      </div>
                    </Col>
                  )}
                  {alerts}
                  <ProFormDatePicker
                    name="due_date"
                    label="要求完成日期"
                    fieldProps={{
                      disabled: fixedInitial,
                      style: { width: '100%' },
                    }}
                    rules={[{ required: true }]}
                  />
                  <Col xs={24} md={12}>
                    <div className={browser.dateButtons}>
                      {fixedInitial ? (
                        <Alert
                          showIcon
                          type={expiredInitial ? 'warning' : 'info'}
                          title={
                            expiredInitial
                              ? '初评日期已过，请核对接诊记录'
                              : '门诊初评须在接诊日完成'
                          }
                        />
                      ) : (
                        [0, 1, 3, 7].map((n, i) => {
                          const date = hospitalDate?.add(n, 'day');
                          return (
                            <Button
                              key={n}
                              size="small"
                              disabled={disabled || !date?.isValid()}
                              type={
                                dueDate && date?.isSame(dueDate, 'day')
                                  ? 'primary'
                                  : 'default'
                              }
                              onClick={() => preset({ due_date: date })}
                            >
                              {['今天', '明天', '3 天后', '7 天后'][i]}
                            </Button>
                          );
                        })
                      )}
                    </div>
                  </Col>
                </ClinicalFormGroup>
                <ClinicalFormGroup
                  anchorId={`${formId}-period`}
                  title="评估执行安排"
                >
                  {routeDept ? (
                    <Alert type="info" title={'科室分派 · ' + routeDept} />
                  ) : (
                    <>
                      <ProFormSelect<string, S.Choice>
                        name="assignee"
                        label="评估执行人"
                        placeholder="搜索姓名或账号"
                        showSearch
                        request={({ keyWords }) => loadAssessors(keyWords)}
                        fieldProps={{
                          filterOption: false,
                          notFoundContent:
                            '未找到可选执行人。请核对姓名、账号、评估岗位及患者和机构的授权范围。',
                          onChange: (value, option) => {
                            const person =
                              value && !Array.isArray(option)
                                ? option
                                : undefined;
                            const choices = assessorRoles(person);
                            setAssessor(person);
                            form.setFieldValue(
                              'role',
                              choices.length === 1
                                ? choices[0].value
                                : undefined,
                            );
                          },
                        }}
                        rules={[
                          { required: true, message: '请选择评估执行人。' },
                        ]}
                      />
                      <ProFormSelect
                        name="role"
                        label="评估执行岗位"
                        placeholder={
                          assignee ? '请选择本次评估岗位' : '请先选择评估执行人'
                        }
                        disabled={
                          disabled ||
                          !roleOptions.length ||
                          (roleOptions.length === 1 &&
                            role === roleOptions[0].value)
                        }
                        options={
                          role && obsoleteRole
                            ? [
                                {
                                  value: role,
                                  label: roles[role] || role,
                                  disabled: true,
                                },
                                ...roleOptions,
                              ]
                            : roleOptions
                        }
                        extra={
                          roleNotice && (
                            <Typography.Text type="warning">
                              {roleNotice}
                            </Typography.Text>
                          )
                        }
                        rules={[
                          { required: true, message: '请选择本次评估岗位。' },
                        ]}
                      />
                      <ProFormCheckbox
                        name="reuse_assessment"
                        colProps={{ span: 24 }}
                      >
                        同次就诊、同阶段、同量表已有有效待办时，明确引用已有任务
                      </ProFormCheckbox>
                    </>
                  )}
                  <Col span={24}>
                    <Alert
                      type="info"
                      showIcon
                      title="评估医嘱下达后形成评估待办，并锁定本次使用的量表和评分版本。"
                    />
                  </Col>
                </ClinicalFormGroup>
              </>
            )}
            <ClinicalFormGroup
              anchorId={`${formId}-clinical`}
              title="开立依据与复核"
            >
              {ruleReady && (
                <Col span={24} style={{ marginBottom: 16 }}>
                  <Alert
                    showIcon
                    type={
                      currentRule?.error
                        ? 'error'
                        : currentRule?.rule?.required
                          ? 'warning'
                          : 'info'
                    }
                    title={
                      currentRule?.error ||
                      (currentRule?.rule
                        ? currentRule.rule.required
                          ? '本项医嘱需独立复核'
                          : '由开立医生本人确认并下达'
                        : '正在核对院内复核规则')
                    }
                    description={
                      currentRule?.rule?.required
                        ? currentRule.rule.reason
                        : undefined
                    }
                    action={
                      currentRule?.error && (
                        <Button
                          size="small"
                          onClick={() => setRuleAttempt((value) => value + 1)}
                        >
                          重新核对
                        </Button>
                      )
                    }
                  />
                </Col>
              )}
              {currentRule?.rule?.required && (
                <ProFormSelect
                  name="clinical_reviewer"
                  label="指定复核医师"
                  colProps={{ span: 24 }}
                  showSearch
                  request={async ({ keyWords }) =>
                    lookup(
                      treatment ? 'reviewer' : 'assessment_reviewer',
                      keyWords,
                    )
                  }
                  fieldProps={{
                    notFoundContent: '暂无有权复核本次医嘱的其他医师',
                  }}
                  rules={[
                    {
                      required: true,
                      message: '请选择另一位有权限的复核医师。',
                    },
                  ]}
                />
              )}
              <ProFormTextArea
                name="notes"
                label={treatment ? '临床目的与注意事项' : '评估目的与要求'}
                colProps={{ span: 24 }}
                rules={[{ required: true, whitespace: true, max: 4000 }]}
              />
            </ClinicalFormGroup>
          </ProForm>
        </div>
      </div>
    </ClinicalDrawer>
  );
}
