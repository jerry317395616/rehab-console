import {
  BellOutlined,
  PlusOutlined,
  ReloadOutlined,
  RetweetOutlined,
  RightOutlined,
  SearchOutlined,
  SwapOutlined,
  UserOutlined,
} from '@ant-design/icons';
import {
  ModalForm,
  ProCard,
  ProDescriptions,
  ProFormDateTimePicker,
  ProFormRadio,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import { history } from '@umijs/max';
import {
  Alert,
  App,
  Avatar,
  Button,
  Checkbox,
  Empty,
  Grid,
  Input,
  Result,
  Segmented,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { MyEvaluations } from '../AssessmentWorkstation/Assignments';
import { TeamInbox } from '../AssessmentWorkstation/Coordination';
import { errorMessage } from '../ChargeCatalog/feedback';
import { pending as outpatientPending } from '../Followup/outpatient';
import { inbox } from '../Followup/service';
import PatientOutcome from '../PatientOutcome';
import { sexLabel } from '../PatientRegistration/fields';
import { visitLabel } from '../PatientVisits/service';
import panel from '../QueueWorkspace.module.css';
import type { ScoreDetails } from '../ScaleBank/service';
import { ScoreBreakdown } from '../ScaleBank/Trial';
import ClinicalOverview, { clinicalText } from './ClinicalOverview';
import ClinicalPathway from './ClinicalPathway';
import {
  Block,
  ClinicalDrawer,
  confirmProps,
  dialogProps,
  PatientBar,
  StateTag,
  type SurfaceKind,
  SurfaceTitle,
} from './ClinicalSurface';
import ui from './ClinicalSurface.module.css';
import IntakeRisk from './IntakeRisk';
import batch from './OrderBatch.module.css';
import { ChangeInfo, type Prepared, prepare } from './OrderContinuity';
import OrderEditor from './OrderEditor';
import OrderJourney from './OrderJourney';
import {
  type ListedOrder,
  OrderTable,
  type PendingItem,
  PendingOrders,
  stageNames,
} from './OrderTables';
import PatientPicker from './PatientPicker';
// Opening a chart must not trigger a second stylesheet or route chunk.
import PhysicianChart from './PhysicianChart';
import { PendingPrescription } from './PlanBatch';
import PlanConsult from './PlanConsult';
import { planState } from './PlanControl';
import PlanReviewInbox from './PlanReviewInbox';
import type { Bound, Seed, Stage } from './pathway';
import Reception from './Reception';
import { ReviewInbox } from './ReportHistory';
import * as reception from './receptionApi';
import ScaleReviewInbox from './ScaleReviewInbox';
import * as S from './service';
import { stopLabel, stopNotice } from './stopStatus';
import TemplateReviewInbox from './TemplateReviewInbox';
import layout from './Workstation.module.css';

const InitialReport = lazy(() => import('./InitialReport'));
const AssessmentOrders = lazy(() => import('./AssessmentOrders'));
const PatientCourse = lazy(() => import('../PatientCourse'));
const OutpatientInbox = lazy(() => import('../Followup/OutpatientInbox'));
const Followup = lazy(() => import('../Followup'));
const Interruptions = lazy(() => import('./Interruptions'));
const clinicalTools = {
  initialReport: '初期康复综合评定报告',
  course: '疗程与治疗计划',
  continuation: '建立下一疗程',
  outcome: '患者病历与结案',
  compare: '评估对照与关联',
  summary: '康复小结',
  handoff: '随访交接',
  close: '结案管理',
  interruptions: '中断交接',
};

const toolSkins: Record<keyof typeof clinicalTools, SurfaceKind> = {
  initialReport: 'assessment',
  course: 'plan',
  continuation: 'plan',
  outcome: 'chart',
  close: 'close',
  interruptions: 'interruptions',
  summary: 'chart',
  compare: 'assessment',
  handoff: 'handoff',
};
type OrderKind = S.OrderItem['kind'];
type RecordFilter =
  | 'all'
  | 'active'
  | 'mine'
  | 'review'
  | 'ended'
  | 'attention';

const recordFilters = [
  { value: 'all', label: '全部' },
  { value: 'attention', label: '需关注' },
  { value: 'active', label: '已下达' },
  { value: 'mine', label: '本人草稿' },
  { value: 'review', label: '待本人复核' },
  { value: 'ended', label: '已结束' },
] as const;
function inScope(row: ListedOrder, value: RecordFilter) {
  if (value === 'attention') return !!row.attention?.length;
  if (value === 'review') return row.can_review;
  if (value === 'mine')
    return (
      row.can_edit && (row.kind === 'OrderDraft' || row.status === 'Draft')
    );
  if (row.stop_state === 'Stopped' && (value === 'ended' || value === 'active'))
    return value === 'ended';
  if (value === 'ended')
    return (
      row.execution_stage === 'Completed' ||
      ['Completed', 'Cancelled', 'Stopped'].includes(row.status)
    );
  if (value === 'active')
    return (
      row.execution_stage !== 'Completed' &&
      ['Authorized', 'Effective'].includes(row.status)
    );
  return true;
}

type Operation = {
  id: string;
  execute: () => Promise<unknown>;
  success: (value: unknown) => Promise<void>;
};
const actionNames: Record<string, string> = {
  revise: '退回补充，重新开立',
  review: '医嘱复核',
  cancel: '撤销医嘱',
  stop: '停止医嘱',
};
const actionLabels: Record<string, string> = {
  review: '复核意见',
  revise: '补充说明',
  stop: '停止原因',
  cancel: '撤销原因',
};
const actionHints: Record<string, string> = {
  review: '请根据本次就诊和医嘱内容选择结论。退回时请写明需要补充的内容。',
  revise: '将创建补充草稿，修改后需重新核对并提交。',
  stop: '预览时将列出受影响的任务，请在确认前逐项核对。',
  cancel: '请核对医嘱编号和撤销原因。预览后仍需确认。',
};
function actionKind(action: string): SurfaceKind {
  return action === 'cancel' ||
    action === 'stop' ||
    action === 'revise' ||
    action === 'review'
    ? action
    : 'confirm';
}
function confirmName(value: S.Preview) {
  switch (value.action) {
    case 'submit':
      return S.submitLabel(value.summary.rows);
    case 'review':
      return value.summary.decision === 'reject'
        ? '确认退回补充'
        : '确认复核通过';
    case 'stop':
      return '确认停止医嘱';
    case 'cancel':
      return '确认撤销医嘱';
    default:
      return '确认办理';
  }
}
function OrderTarget({ row }: { row: S.OrderRow }) {
  const item = row.order_items?.[0];
  return (
    <div className={ui.target}>
      <div className={ui.targetName}>
        <strong>{item?.therapy_type || item?.template || row.title}</strong>
        <StateTag
          state={row.status}
          label={S.states[row.status] || row.status}
        />
      </div>
      <div className={ui.meta}>
        <span>医嘱编号 {row.name}</span>
        {item?.therapy_type && row.title !== item.therapy_type && (
          <span>{row.title}</span>
        )}
        {row.author && <span>开立人 {row.author}</span>}
      </div>
      {item && (
        <div className={ui.meta}>
          {item.stage && <span>{stageNames[item.stage] || item.stage}</span>}
          {item.sessions != null && <span>计划 {item.sessions} 次</span>}
          {item.start_date && (
            <span>
              {[item.start_date, item.end_date].filter(Boolean).join(' 至 ')}
            </span>
          )}
          {item.due_date && <span>要求完成 {item.due_date}</span>}
        </div>
      )}
    </div>
  );
}

const planNames: Record<string, string> = {
  New: '新开康复医嘱',
  'New Assessment Order': '新开评估医嘱',
  'Reuse Assessment': '引用已有评估任务',
  Reuse: '引用已有医嘱',
  'Reuse Batch Row': '合并本清单重复项',
};
const text = (value: unknown) =>
  value === null || value === undefined || value === ''
    ? '—'
    : typeof value === 'object'
      ? JSON.stringify(value, null, 2)
      : String(value);
function matchesVisit(value: S.Context, key: string) {
  return (
    value.context.key === key &&
    value.visit.row.key === key &&
    value.context.patient === value.visit.row.patient
  );
}

export default function DoctorWorkstation({
  initialEncounter,
  initialPicker = false,
}: {
  initialEncounter?: string;
  initialPicker?: boolean;
} = {}) {
  const { message, modal } = App.useApp();
  const screens = Grid.useBreakpoint();
  const generation = useRef(0);
  const detailGeneration = useRef(0);
  const actionGeneration = useRef(0);
  const inFlight = useRef(false);
  const operation = useRef<Operation | undefined>(undefined);
  const [options, setOptions] = useState<S.Options>();
  const [outOpen, setOutOpen] = useState(false);
  const [outDue, setOutDue] = useState<number>();
  const [followOpen, setFollowOpen] = useState(false);
  const [due, setDue] = useState(0);
  useEffect(() => {
    if (!options?.followup_inbox || followOpen) return;
    let live = true;
    let token = 0;
    const update = () => {
      const seq = ++token;
      inbox('all', 1, 1)
        .then((r) => {
          if (live && seq === token) setDue(r.due);
        })
        .catch(() => {
          if (live && seq === token) setDue(0);
        });
    };
    update();
    window.addEventListener('focus', update);
    return () => {
      live = false;
      window.removeEventListener('focus', update);
    };
  }, [options?.followup_inbox, followOpen]);
  const [error, setError] = useState('');
  const [handoffError, setHandoffError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [context, setContext] = useState<S.Context>();
  const [queueParams, setQueueParams] = useState<reception.ReceptionQuery>();
  const opening = useRef(false);
  const [selectedKey, setSelectedKey] = useState('');
  const [contextLoading, setContextLoading] = useState(false);
  const [overview, setOverview] = useState(true);
  const [episode, setEpisode] = useState<string>();
  const [stagePreset, setStagePreset] = useState<Stage>();
  const [seed, setSeed] = useState<Seed>();
  const [prepared, setPrepared] = useState<Prepared>();
  const [queries, setQueries] = useState({ Treatment: '', Assessment: '' });
  const [orderKind, setOrderKind] = useState<OrderKind>('Treatment');
  const [patientPicker, setPatientPicker] = useState(
    initialPicker && !initialEncounter,
  );
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [summaryReport, setSummaryReport] = useState<string>();
  const [clinicalTool, setClinicalTool] =
    useState<keyof typeof clinicalTools>();
  const [clinicalActivity, setClinicalActivity] = useState<
    'idle' | 'dirty' | 'saving'
  >('idle');
  const [single, setSingle] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftLoading, setDraftLoading] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [editingItem, setEditingItem] = useState<PendingItem>();
  const [pending, setPending] = useState<PendingItem[]>([]);
  const [changed, setChanged] = useState(false);
  const [draft, setDraft] = useState<S.Draft>();
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [preview, setPreview] = useState<S.Preview>();
  const [ack, setAck] = useState(false);
  const [record, setRecord] = useState<S.OrderDetail>();
  const [sourceParent, setSourceParent] = useState<S.OrderDetail>();
  const [detailLoading, setDetailLoading] = useState(false);
  const [assessment, setAssessment] = useState<{
    name: string;
    value: Record<string, unknown>;
  }>();
  const [action, setAction] = useState<{
    row: S.OrderRow;
    action: string;
    values?: Record<string, unknown>;
  }>();
  const backAction = useRef<typeof action>(undefined);
  const [recordFiltersByKind, setRecordFiltersByKind] = useState<
    Record<OrderKind, RecordFilter>
  >({
    Treatment: 'all',
    Assessment: 'all',
  });
  const fail = (e: unknown) => message.error(errorMessage(e));
  useEffect(() => {
    if (!options?.outpatient_followup || outOpen || clinicalTool) return;
    let seq = 0;
    const refresh = () => {
      const id = ++seq;
      if (document.hidden) return;
      outpatientPending('due', 1, 1)
        .then((v) => {
          if (id === seq) setOutDue(v.counts.due);
        })
        .catch(() => {
          if (id === seq) setOutDue(undefined);
        });
    };
    refresh();
    window.addEventListener('focus', refresh);
    const timer = setInterval(refresh, 300000);
    return () => {
      seq++;
      window.removeEventListener('focus', refresh);
      clearInterval(timer);
    };
  }, [options?.outpatient_followup, outOpen, clinicalTool]);
  const dirty = editorDirty || changed || clinicalActivity === 'dirty';
  const locked =
    busy || uncertain || draftLoading || clinicalActivity === 'saving';

  useEffect(() => {
    let active = true;
    S.options()
      .then(async (value) => {
        if (!active) return;
        if (initialEncounter) {
          try {
            const visit = await S.context(initialEncounter);
            if (!active) return;
            if (!matchesVisit(visit, initialEncounter))
              throw new Error('返回的就诊与本次登记不一致。');
            setContext(visit);
            setSelectedKey(initialEncounter);
            setHandoffError('');
          } catch (e) {
            if (!active) return;
            setHandoffError(errorMessage(e));
          }
        }
        if (value.patient_sources?.length)
          setQueueParams(reception.defaults(value));
        setOptions(value);
        setError('');
      })
      .catch((e) => {
        if (active)
          setError(
            errorMessage(
              e,
              '当前账号无法访问医生工作站。请联系管理员核对患者、就诊来源和康复医嘱的访问权限，授权后重试。',
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [attempt, initialEncounter]);
  useEffect(() => {
    if (!dirty && !uncertain && clinicalActivity !== 'saving') return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty, uncertain, clinicalActivity]);
  useEffect(() => {
    if (!dirty && !locked) return;
    let dialogOpen = false;
    const unblock = history.block((transition) => {
      if (locked) {
        message.warning('请先核实当前办理结果，再离开医生工作站。');
        return;
      }
      if (dialogOpen) return;
      dialogOpen = true;
      modal.confirm({
        ...confirmProps,
        title: '离开医生工作站并放弃未保存内容？',
        content: '已保存的服务器草稿会保留。',
        okText: '放弃并离开',
        cancelText: '继续编辑',
        onOk: () => {
          unblock();
          transition.retry();
        },
        onCancel: () => {
          dialogOpen = false;
        },
      });
    });
    return unblock;
  }, [dirty, locked, message, modal]);
  useEffect(
    () => () => {
      generation.current++;
      detailGeneration.current++;
    },
    [],
  );

  const confirmLeave = async (
    title = '存在未保存的医嘱内容，是否放弃并继续？',
    discard = dirty,
    content = '已保存的服务器草稿会保留，尚未保存的编辑内容将被清除。',
  ) => {
    if (locked) {
      message.warning('请先核实当前办理结果。');
      return false;
    }
    if (!discard) return true;
    return new Promise<boolean>((resolve) => {
      modal.confirm({
        ...confirmProps,
        title,
        content,
        okText: '放弃未保存内容',
        cancelText: '继续编辑',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  };
  const resetEditor = () => {
    setSingle(false);
    setPrepared(undefined);
    setSeed(undefined);
    setStagePreset(undefined);
    setEditingItem(undefined);
    setEditorDirty(false);
    setEditorOpen(false);
  };
  const confirmVisitChange = () => {
    if (!dirty || editorDirty || !pending.length) return confirmLeave();
    return new Promise<'save' | boolean>((resolve) => {
      const dialog = modal.confirm({
        ...confirmProps,
        title: '切换前如何处理未保存的医嘱？',
        content: '可以保存本次待开清单为草稿，或放弃未保存的修改。',
        okText: '放弃并切换',
        cancelText: '继续编辑',
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
        footer: (_, { CancelBtn, OkBtn }) => (
          <Space wrap>
            <Button
              type="primary"
              onClick={() => {
                resolve('save');
                dialog.destroy();
              }}
            >
              保存草稿并切换
            </Button>
            <OkBtn />
            <CancelBtn />
          </Space>
        ),
        okButtonProps: { danger: true, type: 'default' },
      });
    });
  };
  const displayVisit = (value?: S.Context) => {
    generation.current++;
    detailGeneration.current++;
    actionGeneration.current++;
    setPatientPicker(false);
    setReferenceOpen(false);
    setClinicalTool(undefined);
    setSummaryReport(undefined);
    setClinicalActivity('idle');
    setContext(value);
    setHandoffError('');
    setSelectedKey(value?.context.key || '');
    setPending([]);
    setDraft(undefined);
    setChanged(false);
    resetEditor();
    setPreview(undefined);
    setAction(undefined);
    backAction.current = undefined;
    setRecord(undefined);
    setSourceParent(undefined);
    setDetailLoading(false);
    setAssessment(undefined);
    setOverview(true);
    setEpisode(undefined);
    setQueries({ Treatment: '', Assessment: '' });
    setOrderKind('Treatment');
    setRecordFiltersByKind({ Treatment: 'all', Assessment: 'all' });
  };
  const selectVisit = async (
    key: string,
    patientId: string,
    start?: reception.Entry,
  ) => {
    if (locked || opening.current) return;
    if (
      key === selectedKey &&
      context &&
      context.context.patient === patientId
    ) {
      setPatientPicker(false);
      return;
    }
    const decision = await confirmVisitChange();
    if (
      !decision ||
      (decision === 'save' && !(await saveDraft())) ||
      opening.current
    )
      return;
    opening.current = true;
    setContextLoading(true);
    try {
      const current = generation.current;
      const value = start ? await reception.start(start) : await S.context(key);
      if (current !== generation.current) return;
      if (!matchesVisit(value, key) || value.context.patient !== patientId) {
        message.error('返回的患者或就诊不匹配，请重新选择。');
        return;
      }
      displayVisit(value);
    } catch (e) {
      fail(e);
    } finally {
      opening.current = false;
      setContextLoading(false);
    }
  };
  const refreshContext = async () => {
    const current = generation.current,
      key = selectedKey;
    if (!key) return;
    const value = await S.context(key);
    if (current !== generation.current) return;
    if (
      !matchesVisit(value, key) ||
      value.context.patient !== context?.context.patient
    ) {
      message.error('返回的患者或就诊不匹配，请重新选择。');
      return;
    }
    setContext(value);
  };
  const closeClinicalTool = () => {
    if (clinicalActivity === 'saving') return;
    const close = () => {
      setClinicalTool(undefined);
      setSummaryReport(undefined);
      setClinicalActivity('idle');
      refreshContext().catch(fail);
    };
    if (clinicalActivity === 'dirty') {
      modal.confirm({
        ...confirmProps,
        title: '放弃未保存的内容并关闭？',
        okText: '放弃并关闭',
        cancelText: '继续编辑',
        onOk: close,
      });
    } else close();
  };
  const recover = async (retry: boolean) => {
    if (inFlight.current || !operation.current) return;
    const active = operation.current;
    inFlight.current = true;
    setBusy(true);
    try {
      const receipt = await S.receipt(active.id);
      if (receipt.found) {
        await active.success(receipt);
        operation.current = undefined;
        setUncertain(false);
        message.success('已核实原请求成功。');
      } else if (retry) {
        const value = await active.execute();
        await active.success(value);
        operation.current = undefined;
        setUncertain(false);
      } else
        message.info('暂未查询到成功回执，可使用原请求重试；当前内容会保留。');
    } catch (e) {
      fail(e);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const perform = async (op: Operation) => {
    if (inFlight.current || operation.current) return false;
    operation.current = op;
    inFlight.current = true;
    setBusy(true);
    try {
      const value = await op.execute();
      await op.success(value);
      operation.current = undefined;
      setUncertain(false);
      return true;
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      if (status && status >= 400 && status < 500) {
        operation.current = undefined;
        fail(e);
      } else {
        setUncertain(true);
        message.warning('办理响应未确认，请核实原请求结果，避免重复开立。');
      }
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const saveDraft = async (submitAfter = false, combined?: PendingItem[]) => {
    const rows = combined || pending;
    if (!context || !rows.length) return false;
    if (editorDirty && !combined) {
      message.warning('请先将当前表单加入待开清单，或明确清除表单。');
      return false;
    }
    const requestId = crypto.randomUUID();
    const payload = {
      key: context.context.key,
      source_modified: context.context.modified,
      name: draft?.name,
      modified: draft?.modified,
      items: rows.map((r) => r.item),
      request_id: requestId,
    };
    return perform({
      id: requestId,
      execute: () => S.save(payload),
      success: async (response) => {
        const receipt = response as S.Draft;
        const saved = receipt.modified
          ? receipt
          : await S.order({
              name: String(receipt.name),
              doctype: 'Rehab Clinical Workspace',
            }).then((v) => ({
              name: v.row.name,
              modified: v.row.modified,
              status: v.row.status,
              items: v.content.items || [],
            }));
        setDraft(saved);
        setChanged(false);
        await refreshContext();
        message.success('医嘱草稿已保存。');
        if (submitAfter) {
          try {
            const checked = await S.previewSubmit({
              name: saved.name,
              modified: saved.modified,
            });
            setPreview(checked);
            setAck(false);
          } catch (e) {
            fail(e);
          }
        }
      },
    });
  };
  const openOrder = async (
    row: Pick<S.OrderRow, 'name' | 'doctype'>,
    parent?: S.OrderDetail,
  ) => {
    const current = ++detailGeneration.current;
    setRecord(undefined);
    setSourceParent(parent);
    setAssessment(undefined);
    setDetailLoading(true);
    try {
      const value = await S.order(row);
      if (current === detailGeneration.current) setRecord(value);
    } catch (e) {
      if (current === detailGeneration.current) {
        setRecord(parent);
        setSourceParent(undefined);
        fail(e);
      }
    } finally {
      if (current === detailGeneration.current) setDetailLoading(false);
    }
  };
  const openAssessment = async (name: string) => {
    const current = ++detailGeneration.current;
    setRecord(undefined);
    setAssessment(undefined);
    setDetailLoading(true);
    try {
      const value = await S.assessment(name);
      if (current === detailGeneration.current) setAssessment({ name, value });
    } catch (e) {
      if (current === detailGeneration.current) fail(e);
    } finally {
      if (current === detailGeneration.current) setDetailLoading(false);
    }
  };
  const editItem = (item?: PendingItem) => {
    if (item) setOrderKind(item.item.kind);
    setEditingItem(item);
    setEditorDirty(false);
    setEditorOpen(true);
  };
  const continueOrder = async (row: ListedOrder, mode: S.ContinuationMode) => {
    if (!context?.can_open || locked || !row.can_continue) return;
    if (
      pending.length >= 30 ||
      pending.some(
        (p) =>
          p.item.kind !== 'Treatment' ||
          p.item.continuation?.source === row.name,
      )
    ) {
      message.warning('请先处理清单中的评估、同一来源或超出 30 项的医嘱。');
      return;
    }
    const current = generation.current;
    setDraftLoading(true);
    try {
      const ready = await prepare(context, row, mode);
      if (current !== generation.current) return;
      setPrepared(ready);
      setSeed(undefined);
      editItem();
    } catch (e) {
      if (current === generation.current) fail(e);
    } finally {
      setDraftLoading(false);
    }
  };
  const closeEditor = async () => {
    if (
      await confirmLeave(
        '放弃这次表单编辑？',
        editorDirty,
        '已经加入待开清单的项目会保留。',
      )
    ) {
      resetEditor();
    }
  };
  const editPendingKind = (rows: PendingItem[]) => {
    const matches = rows.filter((entry) => entry.item.kind === orderKind);
    if (matches.length === 1) editItem(matches[0]);
    else message.info('草稿已载入，可在本次待开清单逐条编辑。');
  };
  const applyDraft = (loaded: S.Draft) => {
    const rows = loaded.items.map((item) => ({
      id: crypto.randomUUID(),
      item,
    }));
    setDraft(loaded);
    setPending(rows);
    setChanged(false);
    resetEditor();
    editPendingKind(rows);
  };
  const loadDraft = async (row: ListedOrder) => {
    if (row.name === draft?.name) {
      editPendingKind(pending);
      return;
    }
    if (!(await confirmLeave('载入这份草稿并替换当前待开清单？'))) return;
    if (row.status === 'Rejected') {
      setAction({ row, action: 'revise' });
      return;
    }
    if (
      row.doctype !== 'Rehab Clinical Workspace' ||
      row.status === 'Returned'
    ) {
      const id = crypto.randomUUID();
      await perform({
        id,
        execute: () => S.editOriginal(row, id),
        success: async (value) => {
          const result = value as S.Draft;
          const next = result.items
            ? result
            : await S.order({
                name: String(result.name),
                doctype: 'Rehab Clinical Workspace',
              }).then((v) => ({
                name: v.row.name,
                modified: v.row.modified,
                status: v.row.status,
                items: v.content.items || [],
              }));
          applyDraft(next);
          await refreshContext();
        },
      });
      return;
    }
    const current = generation.current;
    setDraftLoading(true);
    try {
      const value = await S.order(row);
      if (current !== generation.current) return;
      applyDraft({
        name: row.name,
        modified: value.row.modified,
        status: value.row.status,
        items: value.content.items || [],
      });
    } catch (e) {
      if (current === generation.current) fail(e);
    } finally {
      if (current === generation.current) setDraftLoading(false);
    }
  };
  const fromPlan = (source: Seed) => {
    const lines = [source, ...(source.rest || [])];
    if (
      pending.length + lines.length > 30 ||
      pending.some((p) => p.item.kind !== 'Treatment') ||
      pending.some((p) =>
        lines.some(
          (s) =>
            p.item.plan_ref?.plan === s.ref.plan &&
            p.item.plan_ref.line === s.ref.line,
        ),
      )
    ) {
      message.warning('请先处理待开清单中的评估、重复项目或超出 30 条的项目。');
      return;
    }
    setClinicalTool(undefined);
    setSummaryReport(undefined);
    setClinicalActivity('idle');
    setStagePreset(undefined);
    setSeed(source);
    setOrderKind('Treatment');
    setOverview(false);
    editItem();
  };
  const add = (item: S.OrderItem, again = false) => {
    if (editingItem)
      setPending((rows) =>
        rows.map((r) => (r.id === editingItem.id ? { ...r, item } : r)),
      );
    else setPending((rows) => [...rows, { id: crypto.randomUUID(), item }]);
    setChanged(true);
    if (again && seed?.rest?.length) {
      const [next, ...rest] = seed.rest;
      setSeed({ ...next, rest });
      setEditorDirty(false);
    } else if (!again || editingItem) resetEditor();
  };
  if (error)
    return (
      <Result
        status="warning"
        title="暂时无法打开医生工作站"
        subTitle={error}
        extra={<Button onClick={() => setAttempt((v) => v + 1)}>重试</Button>}
      />
    );
  if (!options) return <Spin />;
  const patientSources = options.patient_sources ?? [];
  const related = context?.visit.related;
  const recordView = recordFiltersByKind[orderKind];
  const forKind = (orderKind: OrderKind): ListedOrder[] =>
    (context?.records || []).flatMap((row) => {
      const items =
        row.order_items?.filter((item) => item.kind === orderKind) || [];
      const nativeKind =
        row.kind === 'AssessmentOrder' ? 'Assessment' : row.kind;
      const matchesKind =
        row.kind === 'OrderDraft'
          ? items.length > 0 || !row.order_items?.length
          : nativeKind === orderKind;
      return matchesKind
        ? [
            {
              ...row,
              items,
              summary: items.length === 1 ? items[0] : undefined,
            },
          ]
        : [];
    });
  const patient = context?.visit.row;
  const diagnosis = clinicalText(context?.visit.values?.diagnosis);
  const term = queries[orderKind].trim().toLowerCase();
  const matched = forKind(orderKind).filter(
    (row) =>
      !term ||
      [
        row.name,
        row.title,
        ...row.items.flatMap((i) => [i.therapy_type, i.order_item, i.template]),
      ].some((v) => v?.toLowerCase().includes(term)),
  );
  const listedOrders = matched.filter((row) => inScope(row, recordView));
  return (
    <section className={layout.workspace} aria-label="医生工作站">
      <div className={layout.heading}>
        <h1>医生工作站</h1>
        <PlanConsult
          compact={!screens.sm}
          disabled={locked || contextLoading}
        />
        {options.can_review && (
          <ReviewInbox disabled={locked || contextLoading} />
        )}
        {options.can_review_plans && (
          <PlanReviewInbox disabled={locked || contextLoading || dirty} />
        )}
        {options.can_review_scales && (
          <ScaleReviewInbox disabled={locked || contextLoading || dirty} />
        )}
        {options.can_review_templates && (
          <TemplateReviewInbox disabled={locked || contextLoading || dirty} />
        )}
        {options.outpatient_followup && (
          <Button
            type="text"
            icon={<BellOutlined aria-hidden />}
            disabled={locked || contextLoading || dirty}
            onClick={() => setOutOpen(true)}
          >
            门诊随访{!!outDue && <Tag color="orange">{outDue}</Tag>}
          </Button>
        )}
        {options.followup && (
          <Button
            type="text"
            icon={<BellOutlined aria-hidden />}
            disabled={locked || contextLoading}
            onClick={() => setFollowOpen(true)}
          >
            出院随访{due > 0 && <Tag color="orange">{due}</Tag>}
          </Button>
        )}
        {context && (
          <Button
            type="text"
            icon={<RetweetOutlined aria-hidden />}
            disabled={locked || contextLoading}
            onClick={() => setClinicalTool('interruptions')}
          >
            中断交接
          </Button>
        )}
        <Button
          type="default"
          icon={
            patient ? (
              <SwapOutlined aria-hidden="true" />
            ) : (
              <SearchOutlined aria-hidden />
            )
          }
          loading={contextLoading}
          disabled={locked || !patientSources.length}
          onClick={() => setPatientPicker(true)}
        >
          {patient ? '切换患者' : '选择患者'}
        </Button>
      </div>
      {outOpen && (
        <Suspense fallback={<Spin />}>
          <OutpatientInbox close={() => setOutOpen(false)} />
        </Suspense>
      )}
      {followOpen && (
        <Suspense fallback={<Spin fullscreen />}>
          <Followup close={() => setFollowOpen(false)} />
        </Suspense>
      )}
      {options.notice && <Alert showIcon type="info" title={options.notice} />}
      {!patientSources.length && (
        <Alert
          showIcon
          type="warning"
          title="当前账号没有可查询的就诊来源"
          description="请联系管理员核对门诊接诊或住院记录及其状态字段的读取权限，授权后刷新页面。"
        />
      )}
      {handoffError && (
        <Alert
          showIcon
          type="warning"
          title="无法打开登记时选择的就诊"
          description={handoffError}
        />
      )}
      {uncertain && (
        <Alert
          type="warning"
          showIcon
          title="上次办理结果待核实，当前患者及输入已保留"
          action={
            <Space wrap>
              <Button loading={busy} onClick={() => recover(false)}>
                查询办理结果
              </Button>
              <Button disabled={busy} onClick={() => recover(true)}>
                使用原请求重试
              </Button>
            </Space>
          }
        />
      )}
      {contextLoading ? (
        <Spin />
      ) : context && patient ? (
        <>
          <ProCard
            className={layout.patient}
            variant="outlined"
            styles={{ body: { padding: 0 } }}
          >
            <div className={layout.patientSummary}>
              <div className={layout.identity}>
                <Avatar
                  size={38}
                  icon={<UserOutlined />}
                  className={layout.patientIcon}
                />
                <div className={layout.cell}>
                  <div className={layout.patientName}>
                    <strong>{patient.patient_name}</strong>
                    <Tag color="blue">
                      {patient.kind === 'inpatient' ? '住院' : '门诊'}
                    </Tag>
                    {patient.status && (
                      <Tag
                        color={
                          ['Open', 'Admitted'].includes(patient.status)
                            ? 'green'
                            : 'default'
                        }
                      >
                        {visitLabel(patient)}
                      </Tag>
                    )}
                  </div>
                  <span>
                    {sexLabel(patient.sex) || '—'} · {patient.age ?? '—'} 岁
                  </span>
                </div>
              </div>
              <div className={layout.metadata}>
                <span>患者编号 {patient.patient}</span>
                <span>本次就诊 {patient.name}</span>
                {patient.company && <span>{patient.company}</span>}
                {patient.department && <span>{patient.department}</span>}
                <IntakeRisk
                  key={patient.key}
                  context={context}
                  onOpen={openOrder}
                />
              </div>
              {diagnosis && (
                <div className={layout.diagnosis} title={diagnosis}>
                  诊断 <b>{diagnosis}</b>
                </div>
              )}
              <Button
                type="link"
                className={layout.reference}
                onClick={() => setReferenceOpen(true)}
              >
                诊疗参考 <RightOutlined aria-hidden />
              </Button>
            </div>
            {patient.completion_blocker && (
              <Alert type="info" showIcon title={patient.completion_blocker} />
            )}
          </ProCard>
          <div className={layout.navigation}>
            <Tabs
              activeKey={overview ? 'Overview' : orderKind}
              tabBarGutter={screens.sm ? 26 : 16}
              onChange={(key) => {
                setOverview(key === 'Overview');
                if (key === 'Treatment' || key === 'Assessment')
                  setOrderKind(key);
              }}
              items={[
                { key: 'Overview', label: '诊疗概览', disabled: locked },
                { key: 'Treatment', label: '康复医嘱', disabled: locked },
                { key: 'Assessment', label: '评估医嘱', disabled: locked },
              ]}
            />
            <div className={layout.clinical}>
              {(['outcome', 'course', 'close'] as const).map((tool) => (
                <Button
                  key={tool}
                  type="text"
                  aria-label={clinicalTools[tool]}
                  disabled={locked}
                  onClick={() => setClinicalTool(tool)}
                >
                  {tool === 'outcome'
                    ? '康复病历'
                    : tool === 'course'
                      ? '疗程计划'
                      : '结案管理'}
                </Button>
              ))}
            </div>
          </div>
          {overview ? (
            <ClinicalOverview
              key={selectedKey}
              pathway={(onGoals) => (
                <PendingPrescription.Provider value={pending}>
                  <ClinicalPathway
                    onGoals={onGoals}
                    context={context}
                    orders={forKind('Treatment').filter(
                      (row) => row.kind === 'Treatment',
                    )}
                    locked={locked}
                    pending={pending.length > 0 || changed}
                    episode={episode}
                    selectEpisode={setEpisode}
                    onActivity={setClinicalActivity}
                    onRefresh={refreshContext}
                    onCompleted={() => displayVisit()}
                    onAssess={openAssessment}
                    onOpen={openOrder}
                    onJump={(target, source, assessment) => {
                      setSummaryReport(assessment);
                      if (target === 'Treatment' && source) {
                        fromPlan(source);
                        return;
                      }
                      if (
                        target === 'Initial' ||
                        target === 'Interim' ||
                        target === 'Final' ||
                        target === 'Treatment' ||
                        target === 'Assessment'
                      ) {
                        setStagePreset(
                          target === 'Treatment' || target === 'Assessment'
                            ? undefined
                            : target,
                        );
                        setSeed(source);
                        setOrderKind(
                          target === 'Treatment' ? 'Treatment' : 'Assessment',
                        );
                        setOverview(false);
                        editItem();
                      } else setClinicalTool(target);
                    }}
                  />
                </PendingPrescription.Provider>
              )}
              now={options.site_now}
              context={context}
              locked={locked}
              treatments={forKind('Treatment')}
              onOpen={openOrder}
              onAssess={openAssessment}
              onReference={() => setReferenceOpen(true)}
              onCreate={(kind) => {
                setOrderKind(kind);
                editItem();
              }}
              onOrders={() => {
                setOrderKind('Treatment');
                setOverview(false);
                setQueries((q) => ({ ...q, Treatment: '' }));
                setRecordFiltersByKind((v) => ({ ...v, Treatment: 'all' }));
              }}
              onChart={() => setClinicalTool('outcome')}
            />
          ) : (
            <ProCard
              className={`${panel.workspacePanel} ${layout.tablePanel}`}
              variant="outlined"
              styles={{ body: { padding: 0 } }}
            >
              <div className={layout.toolbar}>
                <Segmented
                  aria-label="医嘱范围"
                  options={recordFilters
                    .filter(
                      (f) =>
                        f.value !== 'attention' || orderKind === 'Treatment',
                    )
                    .map(({ value, label }) => ({
                      value,
                      label: (
                        <span className={layout.filter}>
                          <span>
                            {value === 'active' && orderKind === 'Assessment'
                              ? '生效中'
                              : label}
                          </span>
                          <small>
                            {
                              matched.filter((row) => inScope(row, value))
                                .length
                            }
                          </small>
                        </span>
                      ),
                    }))}
                  value={recordView}
                  onChange={(value) =>
                    setRecordFiltersByKind((current) => ({
                      ...current,
                      [orderKind]: value,
                    }))
                  }
                />
                <div className={layout.actions}>
                  <Input
                    prefix={<SearchOutlined aria-hidden />}
                    aria-label="搜索医嘱"
                    placeholder={
                      orderKind === 'Treatment'
                        ? '项目名称、编码或医嘱号'
                        : '量表名称或医嘱号'
                    }
                    allowClear
                    maxLength={140}
                    value={queries[orderKind]}
                    onChange={(e) =>
                      setQueries({ ...queries, [orderKind]: e.target.value })
                    }
                  />
                  <Button
                    aria-label="刷新医嘱"
                    title="刷新医嘱"
                    icon={<ReloadOutlined />}
                    disabled={locked}
                    onClick={() => refreshContext().catch(fail)}
                  />
                  {orderKind === 'Assessment' && (
                    <TeamInbox
                      disabled={locked}
                      refresh={() => refreshContext().catch(fail)}
                    />
                  )}
                  {orderKind === 'Assessment' && context.can_open && (
                    <MyEvaluations
                      key={context.context.key}
                      context={context}
                      disabled={locked}
                      refresh={() => refreshContext().catch(fail)}
                    />
                  )}
                  {orderKind === 'Assessment' && (
                    <Button
                      disabled={locked}
                      onClick={() => setClinicalTool('initialReport')}
                    >
                      综合评定报告
                    </Button>
                  )}
                  {context.can_open && (
                    <Button
                      icon={
                        screens.sm ? <PlusOutlined aria-hidden /> : undefined
                      }
                      type="primary"
                      disabled={locked}
                      onClick={() => editItem()}
                    >
                      新建{S.kindName(orderKind)}
                    </Button>
                  )}
                </div>
              </div>
              <OrderTable
                key={JSON.stringify([selectedKey, orderKind, recordView, term])}
                kind={orderKind}
                rows={listedOrders}
                locked={locked}
                onOpen={openOrder}
                onEdit={loadDraft}
                onContinue={context.can_open ? continueOrder : undefined}
                onInterruptions={() => setClinicalTool('interruptions')}
                onAction={setAction}
              />
            </ProCard>
          )}
          {pending.length > 0 && (
            <PendingOrders
              rows={pending}
              records={context.records}
              draft={draft}
              changed={changed}
              locked={locked}
              busy={busy}
              onEdit={editItem}
              onRemove={(r) => {
                setPending((rows) => rows.filter((item) => item.id !== r.id));
                setChanged(true);
                if (editingItem?.id === r.id) resetEditor();
              }}
              onSave={saveDraft}
            />
          )}
        </>
      ) : queueParams &&
        patientSources.length &&
        !(initialPicker && patientPicker) ? (
        <Reception
          options={options}
          params={queueParams}
          update={setQueueParams}
          paused={patientPicker || followOpen || outOpen || locked}
          onSelect={(row) =>
            selectVisit(
              row.key,
              row.patient,
              row.action === 'start' ? row : undefined,
            )
          }
        />
      ) : null}
      {patientPicker && patientSources.length > 0 && (
        <PatientPicker
          sources={patientSources}
          siteDay={options.site_now?.slice(0, 10)}
          hasDoctor={Boolean(options.doctor.length)}
          locked={locked}
          onCancel={() => setPatientPicker(false)}
          onConfirm={selectVisit}
        />
      )}
      {context && clinicalTool === 'initialReport' && (
        <Suspense fallback={<Spin fullscreen />}>
          <InitialReport
            inspect={openAssessment}
            context={context}
            close={closeClinicalTool}
            onActivity={setClinicalActivity}
            goals={() => {
              setClinicalActivity('idle');
              setClinicalTool('course');
            }}
          />
        </Suspense>
      )}
      {context && clinicalTool && clinicalTool !== 'initialReport' && (
        <ClinicalDrawer
          open
          title={
            clinicalTool === 'outcome'
              ? '康复病历'
              : clinicalTools[clinicalTool]
          }
          kind={toolSkins[clinicalTool]}
          visit={context.visit.row}
          identityExtra={
            clinicalActivity === 'idle' ? null : (
              <Tag
                color={clinicalActivity === 'saving' ? 'processing' : 'warning'}
              >
                {clinicalActivity === 'saving' ? '保存中' : '有未保存修改'}
              </Tag>
            )
          }
          mask={{ closable: clinicalActivity === 'idle' }}
          size={
            clinicalTool === 'outcome'
              ? 'min(1440px,100vw)'
              : 'min(960px, 100vw)'
          }
          keyboard={clinicalActivity !== 'saving'}
          closable={clinicalActivity !== 'saving'}
          onClose={closeClinicalTool}
        >
          <Suspense fallback={<Spin />}>
            {clinicalTool === 'interruptions' ? (
              <Interruptions
                key={context.context.key}
                encounterKey={context.context.key}
                patient={context.context.patient}
                onActivityChange={setClinicalActivity}
              />
            ) : clinicalTool === 'course' || clinicalTool === 'continuation' ? (
              <PendingPrescription.Provider value={pending}>
                <PatientCourse
                  continueFrom={
                    clinicalTool === 'continuation' ? episode : undefined
                  }
                  context={context}
                  onIssue={fromPlan}
                  onSelect={(name) => {
                    setEpisode(name);
                    if (clinicalTool === 'continuation')
                      setClinicalTool('course');
                  }}
                  onAssess={openAssessment}
                  initialEpisode={episode}
                  key={context.context.key}
                  patient={context.context.patient}
                  encounterKey={context.context.key}
                  encounterName={context.visit.row.name}
                  onActivityChange={setClinicalActivity}
                />
              </PendingPrescription.Provider>
            ) : clinicalTool === 'outcome' ? (
              <PhysicianChart
                visitStatus={context.visit.row.status}
                key={context.context.key}
                patient={context.context.patient}
                encounter={context.context.key}
                onActivityChange={setClinicalActivity}
              />
            ) : (
              <PatientOutcome
                onContinue={(name) => {
                  setEpisode(name);
                  setClinicalActivity('idle');
                  setClinicalTool('continuation');
                }}
                initialAssessment={
                  clinicalTool === 'summary' ? summaryReport : undefined
                }
                visitStatus={context.visit.row.status}
                initialSection={clinicalTool}
                initialEpisode={episode}
                key={context.context.key}
                patient={context.context.patient}
                encounterKey={context.context.key}
                onActivityChange={setClinicalActivity}
              />
            )}
          </Suspense>
        </ClinicalDrawer>
      )}
      <ClinicalDrawer
        title="诊疗参考"
        kind="reference"
        visit={patient}
        open={referenceOpen}
        size="min(560px, 100vw)"
        onClose={() => setReferenceOpen(false)}
      >
        {!context ? (
          <Empty description="选择患者后显示" />
        ) : (
          <div className={ui.stack}>
            <Block title="就诊信息">
              <ProDescriptions
                column={1}
                size="small"
                dataSource={context.visit.values}
                columns={[
                  { title: '就诊原因', dataIndex: 'rehab_visit_reason' },
                  {
                    title: '主诉',
                    dataIndex: 'symptoms',
                    renderText: clinicalText,
                  },
                  {
                    title: '诊断',
                    dataIndex: 'diagnosis',
                    renderText: clinicalText,
                  },
                  { title: '接诊说明', dataIndex: 'encounter_comment' },
                ]}
              />
            </Block>
            <Block
              title="本次已有医嘱"
              extra={
                <Tag>
                  {
                    context.records.filter((r) => r.kind !== 'OrderDraft')
                      .length
                  }{' '}
                  条
                </Tag>
              }
            >
              {context.records.some((r) => r.kind !== 'OrderDraft') ? (
                context.records
                  .filter((r) => r.kind !== 'OrderDraft')
                  .map((r) => (
                    <button
                      key={r.name}
                      className={ui.linkRow}
                      type="button"
                      onClick={() => {
                        setReferenceOpen(false);
                        void openOrder(r);
                      }}
                    >
                      <span>
                        <b>
                          {r.order_items?.[0]?.therapy_type ||
                            r.order_items?.[0]?.template ||
                            r.title}
                        </b>
                        <small>
                          {r.title} · {r.name}
                        </small>
                      </span>
                      <StateTag
                        state={r.stop_state || r.status}
                        label={stopLabel(r) || S.states[r.status] || r.status}
                      />
                      <RightOutlined aria-hidden />
                    </button>
                  ))
              ) : (
                <Typography.Text type="secondary">暂无可见医嘱</Typography.Text>
              )}
            </Block>
            <Block title="本次评估任务与结果">
              {related?.assessments?.available ? (
                related.assessments.rows.length ? (
                  related.assessments.rows.map((r) => (
                    <button
                      key={r.name}
                      className={ui.linkRow}
                      type="button"
                      onClick={() => {
                        setReferenceOpen(false);
                        void openAssessment(r.name);
                      }}
                    >
                      <span>
                        <b>{r.name}</b>
                        <small>{stageNames[r.stage || ''] || r.stage}</small>
                      </span>
                      {r.status && (
                        <StateTag
                          state={r.status}
                          label={S.states[r.status] || r.status}
                        />
                      )}
                      <RightOutlined aria-hidden />
                    </button>
                  ))
                ) : (
                  <Typography.Text type="secondary">
                    本次就诊暂无评估任务
                  </Typography.Text>
                )
              ) : (
                <Typography.Text type="secondary">
                  未获评估记录读取权限
                </Typography.Text>
              )}
              {related?.assessments?.truncated && (
                <Alert
                  type="warning"
                  title="仅显示前100条评估，请从评估管理查询完整记录。"
                />
              )}
            </Block>
            <Block title="历次已完成评估">
              {context.assessment_history?.length ? (
                context.assessment_history.map((r) => (
                  <button
                    key={r.name}
                    className={ui.linkRow}
                    type="button"
                    onClick={() => {
                      setReferenceOpen(false);
                      void openAssessment(r.name);
                    }}
                  >
                    <span>
                      <b>{r.template_name_snapshot || r.assessment_template}</b>
                      <small>
                        {r.assessed_at || '未记录实际时间'} ·{' '}
                        {stageNames[r.stage] || r.stage}
                      </small>
                    </span>
                    {r.total_score != null && (
                      <strong>{r.total_score} 分</strong>
                    )}
                    <RightOutlined aria-hidden />
                  </button>
                ))
              ) : (
                <Typography.Text type="secondary">
                  暂无本机构获授权的已完成评估
                </Typography.Text>
              )}
              {context.history_truncated && (
                <Typography.Text type="secondary">
                  仅显示最近20条，完整记录请从评估管理查询。
                </Typography.Text>
              )}
            </Block>
          </div>
        )}
      </ClinicalDrawer>
      {context &&
        editorOpen &&
        orderKind === 'Assessment' &&
        !editingItem &&
        !single && (
          <Suspense fallback={<Spin />}>
            <AssessmentOrders
              onOpen={openOrder}
              context={context}
              stage={stagePreset}
              siteNow={options.site_now}
              disabled={locked}
              onDirty={setEditorDirty}
              onClose={closeEditor}
              pending={pending.map((r) => r.item)}
              single={async () => {
                if (
                  await confirmLeave(
                    '放弃本次选择，改为单项开立？',
                    editorDirty,
                  )
                ) {
                  setEditorDirty(false);
                  setSingle(true);
                }
              }}
              add={(items, mode) => {
                const combined = [
                  ...pending,
                  ...items.map((item) => ({ id: crypto.randomUUID(), item })),
                ];
                setPending(combined);
                setChanged(true);
                resetEditor();
                if (mode !== 'queue')
                  void saveDraft(mode === 'review', combined);
              }}
            />
          </Suspense>
        )}
      {context &&
        editorOpen &&
        (orderKind !== 'Assessment' || editingItem || single) && (
          <OrderEditor
            key={seed ? seed.ref.plan + '-' + seed.ref.line : 'regular'}
            context={context}
            kind={orderKind}
            stagePreset={stagePreset}
            seed={seed}
            initial={editingItem?.item || prepared?.item}
            prepared={prepared}
            siteNow={options.site_now}
            editingIndex={pending.findIndex(
              (row) => row.id === editingItem?.id,
            )}
            pending={pending
              .filter((row) => row.id !== editingItem?.id)
              .map((row) => row.item)}
            timezone={options.timezone}
            disabled={locked}
            onAdd={add}
            onClose={closeEditor}
            onDirty={setEditorDirty}
          />
        )}
      <ClinicalDrawer
        title={
          record
            ? record.row.kind === 'OrderDraft'
              ? '医嘱清单详情'
              : '医嘱详情'
            : assessment
              ? '评估结果'
              : '读取详情'
        }
        kind={assessment ? 'assessment' : 'source'}
        visit={record ? patient : undefined}
        open={Boolean(record || assessment || detailLoading)}
        size={screens.md ? 820 : '100%'}
        extra={
          sourceParent &&
          record && (
            <Button
              onClick={() => {
                setRecord(sourceParent);
                setSourceParent(undefined);
              }}
            >
              返回正式医嘱
            </Button>
          )
        }
        onClose={() => {
          detailGeneration.current++;
          setRecord(undefined);
          setSourceParent(undefined);
          setAssessment(undefined);
          setDetailLoading(false);
        }}
      >
        {detailLoading ? (
          <Spin />
        ) : record ? (
          <>
            <div className={ui.recordHeading}>
              <strong>{record.row.title}</strong>
              <StateTag
                state={record.row.stop_state || record.row.status}
                label={
                  record.row.stop_state
                    ? stopLabel(record.row)
                    : record.row.kind === 'OrderDraft' &&
                        record.row.status === 'Completed'
                      ? '开单清单已处理'
                      : S.states[record.row.status] || record.row.status
                }
              />
            </div>
            {record.row.stop_state && (
              <Alert
                showIcon
                type={
                  record.row.stop_state === 'Scheduled' ? 'warning' : 'info'
                }
                title={stopNotice(record.row)}
                description="停止生效后不可继续执行。已完成的治疗与收费记录保留。"
              />
            )}
            <OrderDetails
              bound={context?.context}
              key={record.row.name}
              record={record}
              onOpenSource={(source) => void openOrder(source, record)}
            />
          </>
        ) : assessment ? (
          <AssessmentDetails value={assessment.value} id={assessment.name} />
        ) : null}
      </ClinicalDrawer>
      <ModalForm<Record<string, unknown>>
        scrollToFirstError={{ focus: true, block: 'center' }}
        key={`${action?.row.name}:${action?.action}`}
        title={
          action ? (
            <SurfaceTitle kind={actionKind(action.action)}>
              {actionNames[action.action]}
            </SurfaceTitle>
          ) : (
            ''
          )
        }
        initialValues={action?.values}
        width={640}
        open={Boolean(action)}
        modalProps={{
          ...dialogProps,
          closable: !locked,
          keyboard: !locked,
          destroyOnHidden: true,
          onCancel: () => {
            actionGeneration.current++;
            setAction(undefined);
          },
          mask: { closable: false },
        }}
        submitter={{
          searchConfig: {
            submitText:
              action?.action === 'revise' ? '创建补充草稿' : '预览核对',
          },
          submitButtonProps: { disabled: locked },
          resetButtonProps: { disabled: locked },
        }}
        onFinish={async (values) => {
          if (!action) return false;
          const currentAction = ++actionGeneration.current;
          try {
            if (action.action === 'revise') {
              const id = crypto.randomUUID();
              await perform({
                id,
                execute: () =>
                  S.editOriginal(action.row, id, String(values.reason)),
                success: async (value) => {
                  const result = value as S.Draft;
                  const next = result.items
                    ? result
                    : await S.order({
                        name: String(result.name),
                        doctype: 'Rehab Clinical Workspace',
                      }).then((v) => ({
                        name: v.row.name,
                        modified: v.row.modified,
                        status: v.row.status,
                        items: v.content.items || [],
                      }));
                  applyDraft(next);
                  setAction(undefined);
                  await refreshContext();
                },
              });
              return true;
            }
            const checked = await S.previewAction({
              ...values,
              name: action.row.name,
              doctype: action.row.doctype,
              modified: action.row.modified,
              action: action.action,
            });
            if (currentAction !== actionGeneration.current) return false;
            backAction.current = { ...action, values };
            setPreview(checked);
            setAck(false);
            setAction(undefined);
            return true;
          } catch (e) {
            fail(e);
            return false;
          }
        }}
      >
        {context && <PatientBar row={context.visit.row} />}
        {action && <OrderTarget row={action.row} />}
        {action && (
          <div className={ui.hint} data-intent={action.action}>
            {actionHints[action.action]}
          </div>
        )}
        <div className={ui.fieldSet}>
          {action?.action === 'review' && (
            <ProFormRadio.Group
              name="decision"
              label="复核结论"
              options={[
                { value: 'accept', label: '复核通过' },
                { value: 'reject', label: '退回补充' },
              ]}
              fieldProps={{ optionType: 'button', buttonStyle: 'solid' }}
              rules={[{ required: true }]}
            />
          )}
          {action?.action === 'stop' &&
            action.row.doctype === 'Rehab Order' && (
              <ProFormDateTimePicker
                name="effective_at"
                label="停止生效时间（医院时间）"
                extra={options.timezone}
                rules={[{ required: true }]}
              />
            )}
          <ProFormTextArea
            name="reason"
            label={action && actionLabels[action.action]}
            placeholder={action ? `请填写${actionLabels[action.action]}` : ''}
            fieldProps={{
              maxLength: 2000,
              showCount: true,
              autoSize: { minRows: 3, maxRows: 6 },
            }}
            rules={[{ required: true, whitespace: true, max: 2000 }]}
          />
        </div>
      </ModalForm>
      <ModalForm
        title={
          <SurfaceTitle kind={actionKind(preview?.action || '')}>
            核对本次医嘱办理
          </SurfaceTitle>
        }
        open={Boolean(preview)}
        modalProps={{
          ...dialogProps,
          closable: !locked,
          keyboard: !locked,
          destroyOnHidden: true,
          mask: { closable: false },
          onCancel: () => {
            if (locked) return;
            if (preview?.action !== 'submit' && backAction.current)
              setAction(backAction.current);
            backAction.current = undefined;
            setAck(false);
            setPreview(undefined);
          },
          width: 900,
        }}
        submitter={{
          searchConfig: {
            submitText: preview ? confirmName(preview) : '确认办理',
            resetText:
              preview?.action !== 'submit' && backAction.current
                ? '返回修改'
                : '取消',
          },
          submitButtonProps: {
            disabled: !ack || locked,
            loading: busy,
            danger:
              preview?.action === 'stop' ||
              preview?.action === 'cancel' ||
              preview?.summary.decision === 'reject',
          },
          resetButtonProps: { disabled: locked },
        }}
        onFinish={async () => {
          if (!preview || !ack || locked) return false;
          const id = crypto.randomUUID(),
            captured = preview;
          await perform({
            id,
            execute: () => S.confirm({ token: captured.token, request_id: id }),
            success: async (value) => {
              const receipt = value as S.Receipt;
              backAction.current = undefined;
              setPreview(undefined);
              if (captured.action === 'submit') {
                setPending([]);
                setDraft(undefined);
                setChanged(false);
                resetEditor();
              }
              await refreshContext();
              if (receipt.blocked)
                message.warning(
                  receipt.message || '本次办理受限，请核对医嘱详情。',
                );
              else message.success(receipt.message || '本次办理已保存。');
            },
          });
          return false;
        }}
      >
        {preview && (
          <div className={ui.stack}>
            {context && <PatientBar row={context.visit.row} />}
            {preview.summary.row && <OrderTarget row={preview.summary.row} />}
            <Alert
              type={
                preview.action === 'stop' ||
                preview.action === 'cancel' ||
                preview.summary.decision === 'reject'
                  ? 'warning'
                  : 'info'
              }
              showIcon
              title={preview.notice}
            />
            <Block
              title={
                preview.action === 'submit'
                  ? '本次开立'
                  : actionNames[preview.action]
              }
              extra={
                <Tag
                  color={
                    preview.summary.decision === 'reject' ? 'orange' : 'cyan'
                  }
                >
                  {preview.summary.decision
                    ? preview.summary.decision === 'accept'
                      ? '复核通过'
                      : '退回补充'
                    : preview.summary.rows
                      ? `${preview.summary.rows.length} 项`
                      : '待确认'}
                </Tag>
              }
            >
              {preview.summary.effective_at && (
                <p className={ui.effective}>
                  停止生效时间　<strong>{preview.summary.effective_at}</strong>{' '}
                  · {options.timezone}
                </p>
              )}
              {preview.summary.reason && (
                <div className={ui.reason}>
                  <span>{actionLabels[preview.action] || '意见 / 原因'}</span>
                  {preview.summary.reason}
                </div>
              )}
              {preview.summary.rows && preview.summary.rows.length > 1 && (
                <BatchTotals rows={preview.summary.rows} />
              )}
              {preview.summary.rows && (
                <Table<S.PreviewRow>
                  rowKey="index"
                  pagination={false}
                  scroll={{ x: 500 }}
                  dataSource={preview.summary.rows}
                  columns={[
                    { title: '序号', width: 58, render: (_, r) => r.index + 1 },
                    {
                      title: '项目',
                      render: (_, r) => (
                        <div className={ui.previewItem}>
                          <strong>
                            {r.item.therapy_type ||
                              r.item.template ||
                              r.item.order_item}
                          </strong>
                          <small>
                            {r.item.kind === 'Treatment'
                              ? [
                                  r.item.order_item,
                                  r.item.sessions && `${r.item.sessions} 次`,
                                  [r.item.start_date, r.item.end_date]
                                    .filter(Boolean)
                                    .join(' 至 '),
                                ]
                                  .filter(Boolean)
                                  .join(' · ')
                              : [
                                  stageNames[r.item.stage || ''],
                                  r.item.due_date,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                          </small>
                          {r.item.continuation && (
                            <ChangeInfo
                              value={r.item.continuation}
                              baseline={r.baseline}
                            />
                          )}
                          {r.item.plan_ref && (
                            <small>
                              方案 {r.item.plan_ref.plan} · 第{' '}
                              {r.item.plan_ref.line} 项
                            </small>
                          )}
                        </div>
                      ),
                    },
                    {
                      title: '本次处理',
                      render: (_, row) => {
                        if (
                          row.action !== 'New' &&
                          row.action !== 'New Assessment Order'
                        )
                          return planNames[row.action] || row.action;
                        if (row.review_required === false)
                          return '医生本人下达';
                        if (row.review_required === true)
                          return (
                            <Space orientation="vertical" size={0}>
                              <span>
                                提交复核 · {row.item.clinical_reviewer}
                              </span>
                              {row.review_reason && (
                                <Typography.Text type="secondary">
                                  {row.review_reason}
                                </Typography.Text>
                              )}
                            </Space>
                          );
                        return planNames[row.action];
                      },
                    },
                    {
                      title: '已有相关记录',
                      render: (_, r) => (
                        <div className={batch.meta}>
                          {r.candidates.length > 0 && (
                            <span>
                              {r.candidates.map((c) => c.name).join('、')}
                            </span>
                          )}
                          {!!r.batch_overlaps?.length && (
                            <span className={batch.caution}>
                              与同批第 {r.batch_overlaps.join('、')}{' '}
                              项有效期重叠
                            </span>
                          )}
                          {!r.candidates.length &&
                            !r.batch_overlaps?.length &&
                            '无'}
                          {r.item.overlap_reason && (
                            <small>新开依据 · {r.item.overlap_reason}</small>
                          )}
                        </div>
                      ),
                    },
                  ]}
                  expandable={{
                    expandedRowRender: (row) => <ItemDetails item={row.item} />,
                  }}
                />
              )}
              {preview.summary.booking_order && (
                <ProDescriptions
                  column={2}
                  dataSource={preview.summary.booking_order}
                  columns={[
                    { title: '患者', dataIndex: 'patient_name' },
                    { title: '治疗项目', dataIndex: 'therapy_type' },
                    { title: '计划次数', dataIndex: 'sessions_planned' },
                    {
                      title: '有效期',
                      render: (_, row) =>
                        `${row.start_date} 至 ${row.end_date || '未设结束日期'}`,
                    },
                    {
                      title: '医嘱注意事项',
                      dataIndex: 'clinical_notes',
                      span: 2,
                    },
                  ]}
                />
              )}
              {preview.summary.plan && (
                <PlanDetails value={preview.summary.plan} />
              )}
            </Block>
            <Checkbox
              className={ui.ack}
              checked={ack}
              disabled={locked}
              onChange={(e) => setAck(e.target.checked)}
            >
              我已核对患者、本次就诊和逐项医嘱内容
              {preview.summary.rows?.some(
                (row) => row.item.continuation?.mode === 'adjust',
              ) && '，确认调整单生效日期晚于原医嘱停止时间'}
            </Checkbox>
          </div>
        )}
      </ModalForm>
    </section>
  );
}

function PlanDetails({ value }: { value: Record<string, unknown> }) {
  const affected = Array.isArray(value.affected)
    ? (value.affected as Record<string, unknown>[])
    : undefined;
  const missing = Array.isArray(value.missing)
    ? (value.missing as Record<string, unknown>[])
    : [];
  const existing = Array.isArray(value.existing)
    ? (value.existing as Record<string, unknown>[])
    : [];
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      {affected && (
        <>
          <div className={ui.impact}>
            涉及的未完成任务 <b>{affected.length} 条</b>
          </div>
          <Table
            rowKey="name"
            pagination={false}
            dataSource={affected}
            columns={[
              { title: '任务', dataIndex: 'name' },
              {
                title: '状态',
                dataIndex: 'status',
                render: (v) => S.states[v] || v,
              },
              ...(value.kind === 'Assessment'
                ? [
                    {
                      title: '要求完成日期',
                      dataIndex: 'due_date',
                      render: text,
                    },
                  ]
                : [
                    { title: '计划开始', dataIndex: 'starts_at', render: text },
                    { title: '计划结束', dataIndex: 'ends_at', render: text },
                  ]),
            ]}
            scroll={{ x: 500 }}
          />
        </>
      )}
      {!!value.awaiting_department && (
        <Alert
          type="warning"
          showIcon
          title="停止后将撤回待分派申请，科室将不能继续派工。"
        />
      )}
      {!!value.route_department && (
        <Alert
          type="info"
          title={'复核通过后由 ' + String(value.route_department) + ' 分派评估'}
        />
      )}
      {value.kind === 'Assessment' && (
        <Typography.Text type="secondary">
          保留已完成或关闭的评估 {Number(value.retained_count || 0)}{' '}
          项，保留引用的其他任务 {Number(value.shared_count || 0)} 项。
        </Typography.Text>
      )}
      {Boolean(missing.length || existing.length) && (
        <>
          <Typography.Text>
            确认后新增 {missing.length} 项评估待办，引用 {existing.length}{' '}
            项已有待办。
          </Typography.Text>
          <Table
            rowKey={(row) =>
              String(row.name || `${row.template}:${row.assignee}`)
            }
            pagination={false}
            dataSource={[...missing, ...existing]}
            columns={[
              {
                title: '量表 / 任务',
                render: (_, row) =>
                  text(row.template || row.assessment_template || row.name),
              },
              {
                title: '执行人',
                render: (_, row) => text(row.assignee || row.assigned_to),
              },
            ]}
          />
        </>
      )}
    </Space>
  );
}

function ItemDetails({ item }: { item: S.OrderItem }) {
  const risk = item.prescription?.risk;
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      {item.continuation && <ChangeInfo value={item.continuation} />}
      <ProDescriptions
        size="small"
        column={{ xs: 1, sm: 2 }}
        dataSource={{
          ...item,
          quantity:
            item.kind === 'Treatment'
              ? item.sessions != null
                ? `${item.sessions} 次`
                : '—'
              : '1 项',
          term:
            item.order_term === 'Long Term'
              ? '长期'
              : item.order_term === 'Temporary'
                ? '临时'
                : stageNames[item.stage || ''],
          dates:
            item.kind === 'Treatment'
              ? [item.start_date, item.end_date].filter(Boolean).join(' 至 ') ||
                '—'
              : item.due_date,
        }}
        columns={[
          { title: '类型', dataIndex: 'kind', renderText: S.kindName },
          ...(item.kind === 'Treatment'
            ? [
                { title: '医嘱项目', dataIndex: 'order_item' },
                { title: '执行治疗项目', dataIndex: 'therapy_type' },
              ]
            : [{ title: '量表', dataIndex: 'template' }]),
          { title: '期限 / 阶段', dataIndex: 'term' },
          { title: '计划量', dataIndex: 'quantity' },
          { title: '日期', dataIndex: 'dates' },
          { title: '临床要求', dataIndex: 'notes', span: 2 },
          ...(item.clinical_reviewer
            ? [{ title: '下达或复核医师账号', dataIndex: 'clinical_reviewer' }]
            : []),
          ...(item.kind === 'Assessment'
            ? [
                {
                  title: '评估执行人',
                  dataIndex: 'assignee',
                  render: () =>
                    item.route_department
                      ? '科室分派 · ' + item.route_department
                      : text(item.assignee),
                },
              ]
            : []),
          ...(item.team ? [{ title: '接收治疗组', dataIndex: 'team' }] : []),
          ...(item.assigned_therapist
            ? [{ title: '原指定治疗师', dataIndex: 'assigned_therapist' }]
            : []),
          ...(item.overlap_reason
            ? [{ title: '重叠新开依据', dataIndex: 'overlap_reason' }]
            : []),
        ]}
      />
      {item.prescription && (
        <ProDescriptions
          column={1}
          dataSource={item.prescription}
          columns={[
            { title: '单次预约分钟', dataIndex: 'planned_duration' },
            { title: '单次最短分钟', dataIndex: 'duration_min' },
            { title: '单次最长分钟', dataIndex: 'duration_max' },
            {
              title: '周期方式',
              dataIndex: 'period_kind',
              renderText: (v) =>
                v === 'Calendar'
                  ? '固定日历周期'
                  : v === 'Rolling'
                    ? '滚动时间窗'
                    : '—',
            },
            { title: '每周期天数', dataIndex: 'period_days' },
            { title: '每周期上限', dataIndex: 'period_limit' },
            { title: '最短间隔分钟', dataIndex: 'gap_minutes' },
            {
              title: '允许星期',
              dataIndex: 'weekdays',
              renderText: (v: number[]) =>
                (Array.isArray(v) ? v : [])
                  .map(
                    (n) =>
                      ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][
                        n
                      ],
                  )
                  .join('、'),
            },
            {
              title: '设备要求',
              dataIndex: 'equipment',
              renderText: (v) =>
                v === 'Required' ? '必须使用设备' : '按需使用',
            },
          ]}
        />
      )}
      {item.prescription?.specialty && (
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Text strong>原专科处方范围（保留）</Typography.Text>
          <Table
            rowKey={(r) => `${r.point}:${r.side}`}
            pagination={false}
            dataSource={item.prescription.specialty.points}
            columns={[
              { title: '穴位', dataIndex: 'point' },
              {
                title: '侧别',
                dataIndex: 'side',
                render: (v: string) =>
                  ({ Left: '左', Right: '右', Midline: '中线' })[v] || v,
              },
            ]}
          />
          <Table
            rowKey={(r) => `${r.resource}:${r.mode}`}
            pagination={false}
            dataSource={item.prescription.specialty.device_modes}
            columns={[
              { title: '设备', dataIndex: 'resource' },
              { title: '模式', dataIndex: 'mode' },
            ]}
          />
          <Table
            rowKey={(r) => `${r.scene}:${r.difficulty}`}
            pagination={false}
            dataSource={item.prescription.specialty.vr_scenes}
            columns={[
              { title: '场景', dataIndex: 'scene' },
              { title: '难度', dataIndex: 'difficulty' },
            ]}
          />
        </Space>
      )}
      {risk && (
        <>
          <ProDescriptions
            column={1}
            dataSource={risk}
            columns={[
              {
                title: '风险结论',
                dataIndex: 'disposition',
                renderText: (v) =>
                  ({
                    Clear: '已核对，无需额外处置',
                    Precautions: '按注意事项治疗',
                    'Do Not Treat': '暂不治疗',
                  })[v as string] || v,
              },
              { title: '实际核对时间', dataIndex: 'assessed_at' },
              { title: '注意及处置方案', dataIndex: 'precautions' },
            ]}
          />
          <Table
            rowKey="key"
            dataSource={risk.checks}
            pagination={false}
            columns={[
              { title: '风险项', dataIndex: 'label' },
              {
                title: '核对结果',
                dataIndex: 'result',
                render: (value: string) =>
                  S.riskCheckResults[value] || value || '—',
              },
              { title: '发现', dataIndex: 'finding' },
            ]}
          />
        </>
      )}
    </Space>
  );
}

function BatchTotals({ rows }: { rows: S.PreviewRow[] }) {
  const fresh = rows.filter(
    (r) => r.action === 'New' || r.action === 'New Assessment Order',
  );
  const reviews = fresh.filter((r) => r.review_required === true).length;
  const direct = fresh.filter((r) => r.review_required === false).length;
  const related = rows.filter(
    (r) => r.batch_overlaps?.length || r.candidates.length,
  ).length;
  return (
    <div className={batch.batch}>
      <div className={batch.metrics}>
        <strong>本次共 {rows.length} 项</strong>
        {direct > 0 && <span>本人下达 {direct} 项</span>}
        {reviews > 0 && <span>提交复核 {reviews} 项</span>}
        {rows.length > fresh.length && (
          <span>引用已有 {rows.length - fresh.length} 项</span>
        )}
        {related > 0 && (
          <span className={batch.caution}>
            有关联记录 {related} 项，请逐项核对
          </span>
        )}
      </div>
    </div>
  );
}

function OrderDetails({
  bound,
  record,
  onOpenSource,
}: {
  bound?: Bound;
  record: S.OrderDetail;
  onOpenSource: (source: Pick<S.OrderRow, 'name' | 'doctype'>) => void;
}) {
  const native = record.row.doctype === 'Rehab Order';
  const content = record.content;
  const item = native
    ? {
        kind: 'Treatment' as const,
        order_item: content.rehab_order_item as string,
        therapy_type: content.therapy_type as string,
        sessions: content.sessions_planned as number,
        order_term: content.order_term as string,
        start_date: content.start_date as string,
        end_date: content.end_date as string,
        notes: content.clinical_notes as string,
        clinical_reviewer: content.clinical_reviewer as string,
        prescription: content.prescription_json as S.Prescription,
      }
    : (content.item as S.OrderItem | undefined);
  return (
    <Tabs
      className={ui.details}
      size="small"
      tabBarGutter={20}
      items={[
        {
          key: 'content',
          label: '医嘱内容',
          children: (
            <Space orientation="vertical" style={{ width: '100%' }}>
              <div className={ui.detailSummary}>
                <ProDescriptions
                  column={{ xs: 1, sm: 2 }}
                  dataSource={record.row}
                  columns={[
                    { title: '编号', dataIndex: 'name' },
                    { title: '开立人', dataIndex: 'author' },
                  ]}
                />
              </div>
              {(content.items || (item ? [item] : [])).map((row, i) => (
                <ProCard
                  key={JSON.stringify(row)}
                  title={`${i + 1}. ${S.kindName(row.kind)}`}
                >
                  <ItemDetails item={row} />
                </ProCard>
              ))}
            </Space>
          ),
        },
        ...(record.opening_sources?.length
          ? [
              {
                key: 'opening-sources',
                label: '开单来源',
                children: (
                  <ProTable
                    rowKey="name"
                    search={false}
                    options={false}
                    pagination={{ pageSize: 10 }}
                    dataSource={record.opening_sources}
                    columns={[
                      {
                        title: '清单编号',
                        dataIndex: 'name',
                        render: (value, source) => (
                          <Button
                            type="link"
                            onClick={() => onOpenSource(source)}
                          >
                            {value}
                          </Button>
                        ),
                      },
                      {
                        title: '原清单行号',
                        render: (_, source) =>
                          source.positions?.join('、') || '—',
                      },
                      {
                        title: '治疗方案',
                        render: (_, source) =>
                          source.plans?.length
                            ? source.plans.map((p) => (
                                <div
                                  key={p.name + '-' + p.line}
                                  className={batch.meta}
                                >
                                  <strong>
                                    {p.title} · V{p.revision} · 第 {p.line} 项
                                  </strong>
                                  <small>
                                    {p.name} · {planState(p.status)} · 疗程{' '}
                                    {p.episode}
                                  </small>
                                </div>
                              ))
                            : '—',
                      },
                      { title: '开单时间', dataIndex: 'creation' },
                    ]}
                  />
                ),
              },
            ]
          : []),
        ...(native
          ? [
              {
                key: 'path',
                label: '医嘱时间线',
                children: <OrderJourney record={record} bound={bound} />,
              },
            ]
          : []),
        {
          key: 'tasks',
          label: '执行记录',
          children: (
            <Table
              rowKey="name"
              pagination={{ pageSize: 10 }}
              dataSource={record.tasks || []}
              columns={[
                { title: '任务', dataIndex: 'name' },
                {
                  title: '状态',
                  dataIndex: 'status',
                  render: (v) => S.states[String(v)] || text(v),
                },
                { title: '开始', dataIndex: 'starts_at', render: text },
                { title: '执行人', dataIndex: 'assigned_to' },
              ]}
              scroll={{ x: 500 }}
            />
          ),
        },
        {
          key: 'history',
          label: '操作记录',
          children: (
            <Table
              rowKey="name"
              pagination={{ pageSize: 10 }}
              dataSource={record.events || []}
              columns={[
                { title: '记录', dataIndex: 'name' },
                {
                  title: '动作',
                  dataIndex: 'action',
                  render: (value) =>
                    value === 'Booking Confirmed' ? '确认可预约' : text(value),
                },
                { title: '人员', dataIndex: 'actor' },
                { title: '时间', dataIndex: 'event_time', render: text },
                { title: '说明', dataIndex: 'comment' },
              ]}
              scroll={{ x: 500 }}
            />
          ),
        },
      ]}
    />
  );
}

function AssessmentDetails({
  value,
  id,
}: {
  value: Record<string, unknown>;
  id: string;
}) {
  const task = (value.task || value) as Record<string, unknown>;
  const rules = task.rule_result as ScoreDetails | undefined;
  return (
    <div className={ui.stack}>
      <div className={ui.target}>
        <div className={ui.targetName}>
          <strong>
            {text(task.template_name_snapshot || task.assessment_template)}
          </strong>
          <StateTag
            state={String(task.status)}
            label={S.states[String(task.status)] || text(task.status)}
          />
        </div>
        <div className={ui.meta}>
          <span>评估编号 {id}</span>
          {task.patient_encounter || task.inpatient_record ? (
            <span>
              来源就诊 {text(task.patient_encounter || task.inpatient_record)}
            </span>
          ) : null}
        </div>
      </div>
      <Block
        title="评估概况"
        extra={
          task.total_score != null ? (
            <strong className={ui.score}>{text(task.total_score)} 分</strong>
          ) : undefined
        }
      >
        <ProDescriptions
          column={{ xs: 1, sm: 2 }}
          dataSource={task}
          columns={[
            { title: '患者', dataIndex: 'patient_name' },
            { title: '量表', dataIndex: 'assessment_template' },
            {
              title: '阶段',
              dataIndex: 'stage',
              renderText: (v) => stageNames[v] || v,
            },
            { title: '评估人', dataIndex: 'assigned_to' },
            { title: '实际评估时间', dataIndex: 'assessed_at' },
            { title: '结论', dataIndex: 'conclusion', span: 2 },
            { title: '建议', dataIndex: 'recommendations', span: 2 },
          ]}
        />
      </Block>
      <Block title="评分明细">
        {rules ? (
          <ScoreBreakdown value={rules} />
        ) : (
          <Table
            rowKey="idx"
            pagination={false}
            size="small"
            tableLayout="fixed"
            dataSource={(task.responses || []) as Record<string, unknown>[]}
            columns={[
              { title: '评估项目', dataIndex: 'parameter' },
              {
                title: '是否已评',
                width: 92,
                dataIndex: 'answered',
                render: (v) => (v ? '已评' : '未评'),
              },
              {
                title: '分值',
                dataIndex: 'score',
                render: (v, row) => (row.answered ? text(v) : '未评'),
              },
            ]}
          />
        )}
      </Block>
    </div>
  );
}
