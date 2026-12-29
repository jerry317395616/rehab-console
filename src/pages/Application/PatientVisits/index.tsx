import {
  AuditOutlined,
  CalendarOutlined,
  CloseOutlined,
  FileTextOutlined,
  FilterOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SolutionOutlined,
} from '@ant-design/icons';
import {
  type ActionType,
  DrawerForm,
  ModalForm,
  type ProColumns,
  ProDescriptions,
  ProFormDatePicker,
  ProFormDateRangePicker,
  ProFormSelect,
  ProFormTextArea,
  ProFormTimePicker,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Col,
  Drawer,
  Dropdown,
  Empty,
  Form,
  Grid,
  Result,
  Segmented,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import calendar from '../DateRange.module.css';
import { ClinicalRows } from '../PatientIntake/ClinicalRows';
import {
  ClinicalFormGroup,
  ClinicalPreview,
  ClinicalTitle,
} from '../PatientIntake/ClinicalSection';
import { ConsultRequest } from '../PatientIntake/Consultations';
import DirectorySearch from '../PatientIntake/DirectorySearch';
import IntakePanel from '../PatientIntake/IntakePanel';
import ui from '../PatientIntake/intake.module.css';
import {
  PatientIdentity,
  VisitIdentity,
} from '../PatientIntake/PatientIdentity';
import { sexLabel } from '../PatientRegistration/fields';
import { CompletionChecks, canConfirm } from './CompletionChecks';
import IntakeAdvice from './IntakeAdvice';
import * as S from './service';
import VisitIntake from './VisitIntake';
import VisitSteps from './VisitSteps';
import { formatVisitTime } from './visitTime';

type VisitFilters = {
  company?: string;
  department?: string;
  practitioner?: string;
  status?: string;
  dates?: [string, string];
};

const views = [
  { value: 'today', label: '今日就诊' },
  { value: 'current', label: '进行中／在院' },
  { value: 'all', label: '全部就诊' },
  { value: 'history', label: '历史就诊' },
];

const filterStatuses: Record<string, string> = {
  ...S.states,
  'reception:registered': '待签到',
  'reception:called': '已叫号',
  'reception:missed': '已过号',
  'reception:absent': '未到诊',
  'reception:withdrawn': '已退诊',
  'reception:waiting': '待接诊',
  'reception:active': '接诊中',
};

const statusColors: Record<string, string> = {
  Open: 'processing',
  Admitted: 'processing',
  Ordered: 'blue',
  Completed: 'success',
  Discharged: 'success',
  'Admission Scheduled': 'warning',
  'Discharge Scheduled': 'warning',
};
const receptionColors: Record<string, string> = {
  registered: 'default',
  waiting: 'gold',
  called: 'blue',
  active: 'processing',
  completed: 'success',
  missed: 'warning',
  absent: 'warning',
  withdrawn: 'default',
  cancelled: 'default',
};

function visitStatus(row: S.Row) {
  return (
    <Tag
      color={
        receptionColors[row.reception_state || ''] || statusColors[row.status]
      }
    >
      {S.visitLabel(row)}
    </Tag>
  );
}

const labels: Record<string, string> = {
  patient: '患者',
  company: '机构',
  practitioner: '接诊医生',
  appointment_type: '接诊类型',
  appointment: '关联预约',
  encounter_date: '接诊日期',
  encounter_time: '接诊时间',
  rehab_visit_type: '初诊／复诊',
  rehab_visit_reason: '就诊原因',
  symptoms: '主诉',
  diagnosis: '诊断',
  encounter_comment: '接诊说明',
};
const changeColumns = [
  {
    title: '属性',
    dataIndex: 'label',
    render: (_: unknown, r: S.Change) => r.label || labels[r.field],
  },
  { title: '原值', dataIndex: 'before' },
  { title: '新值', dataIndex: 'after' },
];

export default function PatientVisits({
  actionHost,
  patient: fixedPatient,
  patientLabel,
  initialKey,
  initialPatient,
  initialKind = 'all',
  allowRegistration = false,
  onBooking,
  onCapabilities,
  detailOnly,
  onOpenWorkstation,
}: {
  actionHost?: HTMLDivElement | null;
  patient?: string;
  patientLabel?: string;
  initialKey?: string;
  initialPatient?: S.Choice;
  initialKind?: string;
  allowRegistration?: boolean;
  detailOnly?: () => void;
  onCapabilities?: (value: S.Options) => void;
  onBooking?: import('../PatientVisits/service').BookingLink;
  onOpenWorkstation?: (encounterKey: string) => void;
}) {
  const { message, modal } = App.useApp(),
    screens = Grid.useBreakpoint();
  const table = useRef<ActionType>(undefined),
    busyRef = useRef(false),
    requestId = useRef(''),
    detailId = useRef(0);
  const [form] = Form.useForm();
  const [consult, requestConsult] = useState<S.Row>();
  const [keyword, setKeyword] = useState('');
  const [kind, setKind] = useState(initialKind);
  const [moreOpen, setMoreOpen] = useState(false);
  const [filters, setFilters] = useState<VisitFilters>({});

  const listRequest = useRef(0);
  const appointmentQuery = useRef(0);
  const [scopeNotice, setScopeNotice] = useState('');
  const [listError, setListError] = useState('');
  const [filtered, setFiltered] = useState(false);
  const dirty = useRef(false);
  const [opts, setOpts] = useState<S.Options>(),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0);
  const defaultView =
    fixedPatient || initialKind === 'inpatient' ? 'all' : 'today';
  const [view, setView] = useState(defaultView),
    [selected, setSelected] = useState<S.Detail>(),
    [tab, setTab] = useState('base');
  const [editing, setEditing] = useState<S.Row>(),
    [editOpen, setEditOpen] = useState(false),
    [allowed, setAllowed] = useState<string[]>([]);
  const [preview, setPreview] = useState<S.Preview>(),
    [ack, setAck] = useState(false),
    [busy, setBusy] = useState(false);
  const [action, setAction] = useState<{
      row: S.Row;
      action: 'complete' | 'cancel';
    }>(),
    [actionPreview, setActionPreview] = useState<S.Preview>();
  const [reviewed, setReviewed] = useState(false);
  const [appointments, setAppointments] = useState<S.Choice[]>([]);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const pendingRegistration = useRef(initialPatient);
  const [registrationTarget, setRegistrationTarget] = useState<S.Choice>();
  const [searchSeed, setSearchSeed] = useState('');
  const [intakePatient, setIntakePatient] = useState<S.Choice>();
  const [saved, setSaved] = useState<{ key: string; patient: S.Choice }>();
  const patient = Form.useWatch('patient', form),
    company = Form.useWatch('company', form),
    department = Form.useWatch('department', form),
    doctor = Form.useWatch('practitioner', form),
    date = Form.useWatch('encounter_date', form);
  const leaveIntake = (next: () => void) => {
    if (busyRef.current) return;
    const go = () => {
      setEditOpen(false);
      setIntakeOpen(false);
      next();
    };
    if (!dirty.current) go();
    else
      modal.confirm({
        title: '离开未保存的门诊登记？',
        content: '本次未保存的登记信息将被放弃。',
        okText: '放弃并继续',
        cancelText: '继续登记',
        onOk: go,
      });
  };
  useEffect(() => {
    if (
      view === 'history' ||
      selected ||
      action ||
      editOpen ||
      intakeOpen ||
      moreOpen
    )
      return;
    const refresh = () => {
      if (!document.hidden && !busyRef.current) table.current?.reload();
    };
    const interval = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [view, selected, action, editOpen, intakeOpen, moreOpen]);
  const fail = (e: unknown) => message.error(errorMessage(e));
  useEffect(() => {
    let active = true;
    S.options()
      .then((v) => {
        if (active) {
          setOpts(v);
          onCapabilities?.(v);
          // Recheck access on the visit tab before using an archive selection.
          const target = pendingRegistration.current;
          pendingRegistration.current = undefined;
          if (target) {
            if (v.can_create && v.can_read_outpatient) {
              setRegistrationTarget(target);
              setIntakeOpen(true);
            } else {
              message.warning('当前无法登记门诊，请核对就诊权限。');
            }
          }
          setError('');
        }
      })
      .catch((e) => active && setError(errorMessage(e)));
    return () => {
      active = false;
    };
  }, [attempt]);
  async function openDetail(key: string) {
    const id = ++detailId.current;
    try {
      const result = await S.detail(key);
      if (id === detailId.current) {
        setSelected(result);
        setTab('base');
      }
    } catch (e) {
      fail(e);
      detailOnly?.();
    }
  }
  useEffect(() => {
    if (initialKey) void openDetail(initialKey);
  }, [initialKey]);
  function closeDetail() {
    detailId.current++;
    setSelected(undefined);
    detailOnly?.();
  }
  async function edit(row?: S.Row, identified?: S.Choice, seed = '') {
    if (busyRef.current || !opts) return;
    try {
      const ctx = row ? await S.editContext(row.key) : undefined;
      const current = ctx || identified ? opts : await S.options();
      if (!ctx) {
        setOpts(current);
        if (!current.can_create) {
          message.warning('新增门诊权限已变化，请核对授权。');
          return;
        }
        if (!identified) {
          setRegistrationTarget(undefined);
          setSearchSeed(fixedPatient ? '' : seed);
          setIntakeOpen(true);
          setSaved(undefined);
          return;
        }
      }
      appointmentQuery.current++;
      dirty.current = false;
      form.resetFields();
      setPreview(undefined);
      setAck(false);
      setAppointments([]);
      form.setFieldsValue(
        ctx
          ? { ...ctx.values, department: ctx.row.department }
          : {
              patient: identified?.value,
              company:
                current.companies.length === 1
                  ? current.companies[0].value
                  : undefined,
              encounter_date: current.site_now.slice(0, 10),
              encounter_time: current.site_now.slice(11, 19),
              rehab_visit_type: '初诊',
              reason: '门诊登记',
            },
      );
      setEditing(ctx?.row);
      setIntakePatient(identified);
      setAllowed(ctx?.write_fields || current.write_fields);
      requestId.current = crypto.randomUUID();
      setEditOpen(true);
    } catch (e) {
      fail(e);
    }
  }
  const enabled = (k: string) => allowed.includes(k);
  async function check(values: Record<string, unknown>) {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      const fields = allowed.filter((k) =>
        !editing ? values[k] !== undefined : form.isFieldTouched(k),
      );
      const patch = Object.fromEntries(
        fields.map((k) => [k, values[k] ?? null]),
      );
      setPreview(
        await S.preview({
          key: editing?.key,
          modified: editing?.modified,
          values: patch,
          reason: values.reason,
          request_id: requestId.current,
        }),
      );
      setAck(false);
    } catch (e) {
      fail(e);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    return false;
  }
  async function confirm() {
    if (!preview || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      let key: string;
      try {
        key = (await S.confirm(preview.token, ack)).key;
      } catch (e) {
        const found = await S.receipt(requestId.current).catch(() => undefined);
        if (!found?.key) throw e;
        key = found.key;
      }
      setEditOpen(false);
      setPreview(undefined);
      table.current?.reload();
      message.success('接诊资料已保存');
      if (!editing && intakePatient) {
        setIntakeOpen(false);
        setSaved({ key, patient: intakePatient });
      } else {
        await openDetail(key);
      }
    } catch (e) {
      fail(e);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const request = (kind: string, extra: Record<string, unknown> = {}) => ({
    request: ({ keyWords }: { keyWords?: string }) =>
      S.references(kind, { keyword: keyWords || '', ...extra }),
    fieldProps: {
      showSearch: true,
      filterOption: false,
      'aria-label': (
        {
          patient: '患者',
          practitioner: '接诊医生',
          diagnosis: '诊断',
          complaint: '主诉',
        } as Record<string, string>
      )[kind],
    },
  });
  async function loadAppointments() {
    const current = ++appointmentQuery.current;
    try {
      const list = await S.references('appointment', {
        patient: editing?.patient || patient,
        company: editing?.company || company,
        practitioner: doctor,
        date: typeof date === 'string' ? date : date?.format?.('YYYY-MM-DD'),
      });
      if (current !== appointmentQuery.current) return;
      setAppointments(list);
      if (!list.length) message.info('暂无匹配的可用预约');
    } catch (e) {
      if (current === appointmentQuery.current) fail(e);
    }
  }
  function doAction(row: S.Row, value: 'complete' | 'cancel') {
    requestId.current = crypto.randomUUID();
    setActionPreview(undefined);
    setAction({ row, action: value });
  }
  const columns: ProColumns<S.Row>[] = [
    {
      title: '患者',
      dataIndex: 'patient_name',
      width: screens.md && !screens.xl ? '34%' : undefined,
      render: (_, r) => (
        <div className={ui.patientInfo}>
          <div className={ui.patientLine}>
            <Button
              type="link"
              className={ui.patientLink}
              onClick={() => openDetail(r.key)}
            >
              {r.patient_name || r.patient}
            </Button>
            {!screens.xl && (
              <span className={ui.visitType}>
                {r.kind === 'inpatient' ? '住院' : '门诊'}
              </span>
            )}
            {!screens.md && visitStatus(r)}
          </div>
          {!screens.xl && (
            <div className={ui.patientLine}>
              <small className={ui.meta}>患者编号 {r.patient}</small>
              <small className={ui.meta}>就诊号 {r.name}</small>
            </div>
          )}
          {!screens.md && (
            <div className={ui.patientLine}>
              <span>
                {r.department} {r.practitioner_name}
              </span>
              <small className={ui.meta}>
                {r.date} {formatVisitTime(r.time)}
              </small>
            </div>
          )}
        </div>
      ),
    },
    {
      title: '患者编号',
      dataIndex: 'patient',
      hideInTable: !screens.xl,
      className: ui.identifier,
    },
    {
      title: '就诊号',
      dataIndex: 'name',
      width: 174,
      hideInTable: !screens.xl,
      className: ui.identifier,
    },
    {
      title: '就诊类型',
      dataIndex: 'kind',
      hideInTable: !screens.xl,
      width: 76,
      render: (_, r) => (r.kind === 'inpatient' ? '住院' : '门诊'),
    },
    {
      title: '接诊科室／医生',
      key: 'team',
      hideInTable: !screens.md,
      render: (_, r) => (
        <div className={ui.pair}>
          <span>{r.department || '未记录科室'}</span>
          <small className={ui.meta}>
            {r.practitioner_name || '未记录医生'}
          </small>
        </div>
      ),
    },
    {
      title: '就诊时间',
      dataIndex: 'date',
      className: ui.identifier,
      hideInTable: !screens.md,
      render: (_, r) => (
        <div className={ui.pair}>
          <span>{r.date || '未记录'}</span>
          {r.time && (
            <small className={ui.meta}>{formatVisitTime(r.time)}</small>
          )}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      hideInTable: !screens.md,
      width: 84,
      render: (_, r) => visitStatus(r),
    },
    {
      title: '操作',
      valueType: 'option',
      width: screens.md ? (onOpenWorkstation ? 188 : 114) : 104,
      render: (_, r) => {
        const more = [
          ...(r.can_edit
            ? [{ key: 'edit', label: '修改资料', onClick: () => edit(r) }]
            : []),
          ...(r.can_complete
            ? [
                {
                  key: 'complete',
                  label: '完成接诊',
                  onClick: () => doAction(r, 'complete'),
                },
              ]
            : []),
          ...(r.can_cancel
            ? [
                {
                  key: 'cancel',
                  label: '作废接诊',
                  danger: true,
                  onClick: () => doAction(r, 'cancel'),
                },
              ]
            : []),
        ];
        return (
          <div className={ui.actions}>
            {onOpenWorkstation && S.canOpenClinicalVisit(r) && (
              <Button
                type="primary"
                ghost
                size={screens.md ? 'small' : 'middle'}
                onClick={() => onOpenWorkstation(r.key)}
              >
                进入诊疗
              </Button>
            )}
            <Button
              type="link"
              size={screens.md ? 'small' : 'middle'}
              onClick={() => openDetail(r.key)}
            >
              查看详情
            </Button>
            {more.length > 0 && (
              <Dropdown trigger={['click']} menu={{ items: more }}>
                <Button
                  type="text"
                  size={screens.md ? 'small' : 'middle'}
                  icon={<MoreOutlined />}
                  aria-label={`更多就诊操作 ${r.name}`}
                />
              </Dropdown>
            )}
          </div>
        );
      },
    },
  ];
  if (error)
    return (
      <Result
        status="warning"
        title="暂时无法读取患者就诊"
        subTitle={error}
        extra={<Button onClick={() => setAttempt((x) => x + 1)}>重试</Button>}
      />
    );
  const related = (bucket: string) => {
    const section = selected?.related[bucket];
    return !section?.available ? (
      <Alert
        type="info"
        title={section?.notice || '当前账号未获得此类关联来源的访问权限。'}
      />
    ) : (
      <>
        <Table<S.RelatedRow>
          rowKey="name"
          size="small"
          scroll={{ x: 600 }}
          dataSource={section.rows}
          columns={[
            { title: '记录编号', dataIndex: 'name' },
            {
              title: '状态',
              dataIndex: 'status',
              render: (v: string) =>
                (
                  ({
                    ...S.states,
                    Authorized: '已下达',
                    'Pending Review': '待审核',
                    'Awaiting Signature': '待核对原确认',
                    Scheduled: '已预约',
                    Accepted: '已接收',
                    Assigned: '已分配',
                    'In Progress': '进行中',
                    Active: '进行中',
                    Closed: '已结束',
                    Completed: '已完成',
                    Cancelled: '已取消',
                    Draft: '草稿',
                  }) as Record<string, string>
                )[v] || v,
            },
            { title: '日期', dataIndex: 'date' },
            ...(bucket === 'treatments'
              ? [{ title: '关联医嘱', dataIndex: 'order' }]
              : []),
            ...(bucket === 'consultations'
              ? [
                  { title: '接诊医生', dataIndex: 'doctor' },
                  { title: '接诊说明', dataIndex: 'note' },
                ]
              : []),
            ...(bucket === 'episodes'
              ? [{ title: '诊疗过程', dataIndex: 'title' }]
              : []),
          ]}
        />
        {section.truncated && (
          <Alert
            type="warning"
            title="当前展示最近100条可读关联记录；请在相应业务列表中继续核对。"
          />
        )}
      </>
    );
  };
  const values = selected?.values;
  const filterLabels: Record<keyof VisitFilters, string | undefined> = {
    company:
      filters.company &&
      (opts?.companies.find((c) => c.value === filters.company)?.label ||
        filters.company),
    department:
      filters.department &&
      (opts?.departments.find((d) => d.value === filters.department)?.label ||
        filters.department),
    practitioner: filters.practitioner && `医生 ${filters.practitioner}`,
    dates: filters.dates?.join(' 至 '),
    status:
      filters.status && (filterStatuses[filters.status] || filters.status),
  };
  const activeFilters = (
    Object.keys(filterLabels) as (keyof VisitFilters)[]
  ).filter((key) => filterLabels[key]);
  const filterCount = activeFilters.length;
  return (
    <>
      {!detailOnly && (
        <>
          {saved && (
            <Alert
              type="success"
              showIcon
              closable={{ afterClose: () => setSaved(undefined) }}
              title={`${saved.patient.label}的门诊登记已保存 · ${saved.key.replace(/^pe:/, '')}`}
              action={
                <Space wrap>
                  <Button onClick={() => openDetail(saved.key)}>
                    查看本次就诊
                  </Button>
                  {onOpenWorkstation && (
                    <Button
                      type="primary"
                      onClick={() => onOpenWorkstation(saved.key)}
                    >
                      进入医生工作站
                    </Button>
                  )}
                  {!fixedPatient && (
                    <Button onClick={() => edit()}>继续登记下一位</Button>
                  )}
                </Space>
              }
            />
          )}
          <IntakePanel
            actionHost={actionHost}
            icon={<CalendarOutlined />}
            title={fixedPatient ? '患者就诊记录' : '就诊工作台'}
            context={opts?.site_now && `医院日期 ${opts.site_now.slice(0, 10)}`}
            action={
              opts?.can_create && (
                <Button
                  type="primary"
                  icon={<PlusOutlined aria-hidden="true" />}
                  onClick={() => edit(undefined, undefined, keyword)}
                >
                  登记就诊
                </Button>
              )
            }
          >
            {scopeNotice && (
              <Alert
                className={ui.notice}
                showIcon
                type="info"
                title={scopeNotice}
              />
            )}
            {listError && (
              <Alert
                className={ui.notice}
                type="error"
                showIcon
                title={listError}
                action={
                  <Button onClick={() => table.current?.reload()}>
                    重新查询
                  </Button>
                }
              />
            )}
            <div className={ui.toolbar}>
              <Segmented
                aria-label="就诊范围"
                className={ui.views}
                options={views}
                value={view}
                onChange={(next) => {
                  setView(next);
                  if (next === 'today' && filters.dates)
                    setFilters(({ dates: _dates, ...rest }) => rest);
                }}
              />
              <DirectorySearch
                label="姓名、患者编号或就诊号"
                onSearch={setKeyword}
                active={
                  !!keyword ||
                  !!filterCount ||
                  kind !== initialKind ||
                  view !== defaultView
                }
                onReset={() => {
                  setKeyword('');
                  setFilters({});
                  setKind(initialKind);
                  setView(defaultView);
                }}
              />
              <Select
                variant="outlined"
                className={ui.quickSelect}
                aria-label="就诊类型"
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'all', label: '全部类型' },
                  { value: 'outpatient', label: '门诊' },
                  { value: 'inpatient', label: '住院' },
                ]}
              />
              <Button
                icon={<FilterOutlined aria-hidden="true" />}
                onClick={() => setMoreOpen(true)}
              >
                更多筛选{filterCount > 0 && `（${filterCount}）`}
              </Button>
              <Button
                aria-label="刷新就诊记录"
                title="刷新就诊记录"
                icon={<ReloadOutlined />}
                onClick={() => table.current?.reload()}
              />
            </div>
            {filterCount > 0 && (
              <fieldset aria-label="当前就诊筛选" className={ui.activeFilters}>
                {activeFilters.map((key) => (
                  <Button
                    key={key}
                    size="small"
                    type="text"
                    aria-label={`移除筛选 ${filterLabels[key]}`}
                    onClick={() =>
                      setFilters((previous) => {
                        const next = { ...previous };
                        delete next[key];
                        return next;
                      })
                    }
                  >
                    {filterLabels[key]}
                    <CloseOutlined aria-hidden="true" />
                  </Button>
                ))}
              </fieldset>
            )}
            <ProTable<
              S.Row,
              VisitFilters & {
                view: string;
                patient?: string;
                keyword: string;
                kind: string;
              }
            >
              actionRef={table}
              rowKey="key"
              columns={columns}
              loading={!opts ? true : undefined}
              params={{
                view,
                patient: fixedPatient,
                keyword,
                kind,
                ...filters,
              }}
              pagination={{
                defaultPageSize: 50,
                showSizeChanger: !!screens.md,
                pageSizeOptions: [10, 20, 50, 100],
                showLessItems: true,
                size: 'small',
                showTotal: (total) => `共 ${total} 条就诊`,
              }}
              search={false}
              toolBarRender={false}
              scroll={actionHost !== undefined ? { y: '100%' } : undefined}
              cardProps={{ styles: { body: { padding: 0 } } }}
              size="small"
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      listError
                        ? '就诊记录加载失败'
                        : filtered
                          ? '当前筛选无匹配就诊，调整条件后重新查询'
                          : view === 'today'
                            ? '今日暂无可见就诊记录'
                            : '此范围暂无可见就诊记录'
                    }
                  />
                ),
              }}
              request={async (p) => {
                const current = ++listRequest.current;
                try {
                  const list = await S.visits({
                    ...p,
                    dates: undefined,
                    pageSize: undefined,
                    page_size: p.pageSize,
                    date_from: p.dates?.[0],
                    date_to: p.dates?.[1],
                  });
                  if (current === listRequest.current) {
                    setScopeNotice(list.scope_notice || '');
                    setListError('');
                    setFiltered(
                      Boolean(
                        p.keyword ||
                          p.company ||
                          p.department ||
                          p.status ||
                          p.practitioner ||
                          p.dates?.length ||
                          (p.kind && p.kind !== 'all'),
                      ),
                    );
                  }
                  return list;
                } catch (e) {
                  if (current === listRequest.current) {
                    setScopeNotice('');
                    setListError(errorMessage(e));
                  }
                  return { data: [], total: 0, success: false };
                }
              }}
            />
          </IntakePanel>
          {moreOpen && (
            <ModalForm<VisitFilters>
              title={
                <ClinicalTitle icon={<FilterOutlined aria-hidden="true" />}>
                  更多就诊筛选
                </ClinicalTitle>
              }
              open
              width={480}
              initialValues={filters}
              onOpenChange={setMoreOpen}
              submitter={{
                searchConfig: { submitText: '应用筛选' },
                render: (_, buttons) => [
                  <Button
                    key="clear"
                    onClick={() => {
                      setFilters({});
                      setMoreOpen(false);
                    }}
                  >
                    清除高级筛选
                  </Button>,
                  ...buttons,
                ],
              }}
              onFinish={async (values) => {
                if (values.dates?.length && view === 'today') setView('all');
                setFilters(values);
                setMoreOpen(false);
                return true;
              }}
            >
              <ProFormSelect
                name="company"
                label="机构"
                options={opts?.companies}
                showSearch
                allowClear
              />
              <ProFormSelect
                name="department"
                label="科室"
                options={opts?.departments}
                showSearch
                allowClear
              />
              <ProFormSelect
                name="practitioner"
                label="接诊医生"
                {...request('practitioner')}
                allowClear
              />
              <ProFormDateRangePicker
                fieldProps={{
                  classNames: { popup: { root: calendar.datePopup } },
                  style: { width: '100%' },
                }}
                name="dates"
                label="日期范围"
                extra={
                  view === 'today'
                    ? '指定日期范围后，将切换到「全部就诊」查询。'
                    : undefined
                }
              />
              <ProFormSelect
                name="status"
                label="就诊状态"
                allowClear
                options={Object.entries(filterStatuses)
                  .filter(([v]) => !['Open', 'Ordered'].includes(v))
                  .map(([value, label]) => ({
                    value,
                    label,
                  }))}
              />
            </ModalForm>
          )}
          {opts && intakeOpen && (
            <VisitIntake
              open={!editOpen}
              fixedPatient={fixedPatient || registrationTarget?.value}
              patientLabel={patientLabel || registrationTarget?.label}
              initialKeyword={searchSeed}
              today={opts.site_now.slice(0, 10)}
              onBooking={onBooking}
              allowRegistration={allowRegistration}
              onClose={() => setIntakeOpen(false)}
              onCreate={(identified) => edit(undefined, identified)}
              onContinue={(key) => {
                setIntakeOpen(false);
                void openDetail(key);
              }}
            />
          )}
          <DrawerForm
            name="patient-visit-edit"
            disabled={busy}
            scrollToFirstError={{ focus: true, block: 'center' }}
            title={
              <div className={ui.editorHeading}>
                <ClinicalTitle icon={<SolutionOutlined />}>
                  {editing ? '修改门诊接诊' : '新建门诊接诊'}
                </ClinicalTitle>
                <PatientIdentity
                  name={editing?.patient_name || intakePatient?.label}
                  patient={editing?.patient || intakePatient?.value}
                  kind="outpatient"
                  visit={editing?.name}
                >
                  {!editing && <small>保存为接诊草稿</small>}
                </PatientIdentity>
              </div>
            }
            width={screens.md ? 840 : '100%'}
            form={form}
            open={editOpen}
            onOpenChange={(v) => {
              if (busyRef.current) return;
              if (!v && dirty.current) {
                modal.confirm({
                  title: '放弃本次接诊更改？',
                  okText: '放弃更改',
                  cancelText: '继续编辑',
                  onOk: () => setEditOpen(false),
                });
              } else setEditOpen(v);
            }}
            grid
            rowProps={{ gutter: 16 }}
            drawerProps={{
              classNames: { body: ui.editorBody },
              destroyOnHidden: true,
              closable: !busy,
              mask: { closable: !busy },
            }}
            onFinish={check}
            onValuesChange={(changed) => {
              dirty.current = true;
              setPreview(undefined);
              setAck(false);
              if (
                [
                  'patient',
                  'practitioner',
                  'encounter_date',
                  'company',
                  'department',
                ].some((key) => key in changed)
              )
                appointmentQuery.current++;
              if ('company' in changed || 'department' in changed) {
                form.setFieldValue('practitioner', undefined);
                form.setFieldValue('appointment', undefined);
                setAppointments([]);
              }
              if (
                'patient' in changed ||
                'practitioner' in changed ||
                'encounter_date' in changed
              ) {
                if ('patient' in changed)
                  form.setFieldValue('practitioner', undefined);
                form.setFieldValue('appointment', undefined);
                setAppointments([]);
              }
            }}
            submitter={{
              render: (_, buttons) =>
                preview ? (
                  <Space wrap>
                    <Button
                      disabled={busy}
                      onClick={() => setPreview(undefined)}
                    >
                      返回填写
                    </Button>
                    <Button
                      type="primary"
                      loading={busy}
                      disabled={!!preview.has_possible_duplicates && !ack}
                      onClick={confirm}
                    >
                      确认保存接诊
                    </Button>
                  </Space>
                ) : (
                  buttons
                ),
              searchConfig: { submitText: '核对并预览', resetText: '取消' },
              submitButtonProps: { loading: busy, disabled: busy },
              resetButtonProps: { disabled: busy },
            }}
          >
            <Col span={24}>
              <VisitSteps current={preview ? 2 : 1} />
            </Col>
            {!editing &&
              editOpen &&
              intakePatient &&
              company &&
              enabled('company') && (
                <Col span={24} style={{ marginBottom: 12 }}>
                  <IntakeAdvice
                    key={JSON.stringify([intakePatient.value, company])}
                    patient={intakePatient.value}
                    company={company}
                    disabled={busy || !!preview}
                    onCourse={
                      onOpenWorkstation
                        ? (key) => leaveIntake(() => onOpenWorkstation(key))
                        : undefined
                    }
                    onBooking={
                      onBooking
                        ? (target) => leaveIntake(() => onBooking(target))
                        : undefined
                    }
                    onUse={(recent) => {
                      const change = () => {
                        if (recent.doctor && enabled('practitioner')) {
                          appointmentQuery.current++;
                          setAppointments([]);
                          form.setFieldsValue({
                            department: recent.department,
                            practitioner: recent.doctor.value,
                            appointment: undefined,
                          });
                        }
                        if (enabled('rehab_visit_type'))
                          form.setFieldValue('rehab_visit_type', '复诊');
                        dirty.current = true;
                        setPreview(undefined);
                        setAck(false);
                      };
                      if (
                        recent.doctor &&
                        ((doctor && doctor !== recent.doctor.value) ||
                          form.getFieldValue('appointment'))
                      ) {
                        modal.confirm({
                          title: '改用上次接诊医生？',
                          content:
                            '将同时更新科室并清除已关联的门诊预约，请重新核对。',
                          onOk: change,
                        });
                      } else change();
                    }}
                  />
                </Col>
              )}
            {enabled('patient') && (
              <ProFormSelect
                name="patient"
                label="患者"
                hidden
                options={intakePatient ? [intakePatient] : undefined}
                rules={[{ required: true }]}
                disabled
              />
            )}
            {[
              'company',
              'practitioner',
              'appointment_type',
              'encounter_date',
              'encounter_time',
            ].some(enabled) && (
              <ClinicalFormGroup title="接诊安排" icon={<CalendarOutlined />}>
                {enabled('company') && (
                  <ProFormSelect
                    name="company"
                    label="机构"
                    options={opts?.companies}
                    showSearch
                    rules={[{ required: true }]}
                    colProps={{ xs: 24, md: 12 }}
                  />
                )}
                {enabled('practitioner') && (
                  <>
                    <ProFormSelect
                      name="department"
                      label="科室（筛选医生）"
                      options={opts?.departments}
                      showSearch
                      colProps={{ xs: 24, md: 12 }}
                    />
                    <ProFormSelect
                      key={`${editing?.company || company}:${department}:${editing?.patient || patient}`}
                      name="practitioner"
                      label="接诊医生"
                      {...request('practitioner', {
                        company: editing?.company || company,
                        department,
                        patient: editing?.patient || patient,
                      })}
                      rules={[{ required: true }]}
                      colProps={{ xs: 24, md: 12 }}
                      tooltip="接诊科室取所选医生档案中的科室。"
                    />
                  </>
                )}
                {enabled('appointment_type') && (
                  <ProFormSelect
                    name="appointment_type"
                    label="接诊类型"
                    options={opts?.appointment_types}
                    showSearch
                    rules={[{ required: true }]}
                    colProps={{ xs: 24, md: 12 }}
                  />
                )}
                {enabled('encounter_date') && (
                  <ProFormDatePicker
                    name="encounter_date"
                    label="接诊日期"
                    rules={[{ required: true }]}
                    colProps={{ xs: 24, md: 12 }}
                  />
                )}
                {enabled('encounter_time') && (
                  <ProFormTimePicker
                    name="encounter_time"
                    label="接诊时间"
                    rules={[{ required: true }]}
                    colProps={{ xs: 24, md: 12 }}
                  />
                )}
              </ClinicalFormGroup>
            )}
            {[
              'rehab_visit_type',
              'rehab_visit_reason',
              'appointment',
              'symptoms',
              'diagnosis',
              'encounter_comment',
            ].some(enabled) && (
              <ClinicalFormGroup title="就诊资料" icon={<FileTextOutlined />}>
                {enabled('rehab_visit_type') && (
                  <ProFormSelect
                    name="rehab_visit_type"
                    label="初诊／复诊"
                    options={['初诊', '复诊']}
                    rules={[{ required: true }]}
                  />
                )}
                {enabled('rehab_visit_reason') && (
                  <ProFormTextArea
                    name="rehab_visit_reason"
                    label="就诊原因"
                    rules={[{ required: true, whitespace: true }]}
                    fieldProps={{ maxLength: 2000, rows: 2 }}
                  />
                )}
                {enabled('appointment') && (
                  <>
                    <Col span={24}>
                      <Button
                        onClick={loadAppointments}
                        disabled={!patient || !company || !doctor}
                      >
                        查找匹配预约
                      </Button>
                    </Col>
                    <ProFormSelect
                      name="appointment"
                      label="关联预约（可选）"
                      options={appointments}
                      fieldProps={{
                        onChange: (v) => {
                          const item = appointments.find((a) => a.value === v);
                          if (item) {
                            form.setFields([
                              {
                                name: 'appointment_type',
                                value: item.appointment_type,
                                touched: true,
                              },
                            ]);
                            setPreview(undefined);
                          }
                        },
                      }}
                    />
                  </>
                )}
                {enabled('symptoms') && (
                  <ProFormSelect
                    name="symptoms"
                    label="主诉"
                    mode="multiple"
                    {...request('complaint')}
                  />
                )}
                {enabled('diagnosis') && (
                  <ProFormSelect
                    name="diagnosis"
                    label="诊断"
                    mode="multiple"
                    {...request('diagnosis')}
                  />
                )}
                {enabled('encounter_comment') && (
                  <ProFormTextArea
                    name="encounter_comment"
                    label="接诊说明"
                    fieldProps={{ maxLength: 2000, rows: 3 }}
                  />
                )}
              </ClinicalFormGroup>
            )}
            <ProFormTextArea
              name="reason"
              label="操作说明"
              rules={[{ required: true, whitespace: true }]}
              fieldProps={{ maxLength: 2000, rows: 2 }}
            />
            {preview && (
              <Col span={24}>
                <ClinicalPreview title="接诊资料核对">
                  <Space orientation="vertical" style={{ width: '100%' }}>
                    <strong>
                      {editing?.patient_name || intakePatient?.label} · 患者编号{' '}
                      {editing?.patient || intakePatient?.value} · 门诊
                    </strong>
                    <Alert
                      type={
                        preview.has_possible_duplicates ? 'warning' : 'success'
                      }
                      title={preview.notice}
                    />
                    {!!preview.candidates?.length && (
                      <ClinicalRows
                        rowKey={(r) => r.key}
                        rows={preview.candidates}
                        fields={[
                          { title: '已有就诊', value: (r) => r.name },
                          { title: '时间', value: (r) => r.date },
                          {
                            title: '操作',
                            value: (r) => (
                              <Button
                                type="link"
                                size={screens.md ? 'small' : 'middle'}
                                onClick={() => openDetail(r.key)}
                              >
                                查看已有接诊
                              </Button>
                            ),
                          },
                        ]}
                      />
                    )}
                    <ClinicalRows
                      rowKey={(r) => r.field}
                      rows={preview.changes || []}
                      fields={[
                        {
                          title: '属性',
                          value: (r) => r.label || labels[r.field],
                        },
                        { title: '原值', value: (r) => r.before || '—' },
                        {
                          title: '新值',
                          value: (r) => <strong>{r.after || '—'}</strong>,
                        },
                      ]}
                    />
                    {preview.has_possible_duplicates && (
                      <Checkbox
                        checked={ack}
                        onChange={(e) => setAck(e.target.checked)}
                      >
                        已核实已有接诊，确认本次操作
                      </Checkbox>
                    )}
                  </Space>
                </ClinicalPreview>
              </Col>
            )}
          </DrawerForm>
        </>
      )}
      {consult && (
        <ConsultRequest row={consult} close={() => requestConsult(undefined)} />
      )}
      <Drawer
        title={
          <ClinicalTitle icon={<SolutionOutlined />}>
            患者就诊详情
          </ClinicalTitle>
        }
        size={screens.md ? 900 : '100%'}
        open={!!selected}
        onClose={closeDetail}
        extra={
          <Space wrap>
            {selected &&
              opts?.can_consult &&
              selected.row.can_request_consult && (
                <Button onClick={() => requestConsult(selected.row)}>
                  申请会诊
                </Button>
              )}
            {selected && onOpenWorkstation && (
              <Button
                type="primary"
                onClick={() => onOpenWorkstation(selected.row.key)}
              >
                进入医生工作站
              </Button>
            )}
            <Button onClick={closeDetail}>关闭</Button>
          </Space>
        }
        destroyOnHidden
      >
        {selected && (
          <>
            <VisitIdentity
              row={selected.row}
              extra={<Tag>{S.visitLabel(selected.row)}</Tag>}
            />
            <Tabs
              activeKey={tab}
              onChange={setTab}
              items={[
                {
                  key: 'base',
                  label: '就诊资料',
                  children: (
                    <>
                      <ProDescriptions<S.Row>
                        column={screens.md ? 2 : 1}
                        dataSource={selected.row}
                        columns={[
                          { title: '患者编号', dataIndex: 'patient' },
                          {
                            title: '性别',
                            dataIndex: 'sex',
                            render: (_, row) => sexLabel(row.sex) || '—',
                          },
                          {
                            title: '年龄',
                            render: () =>
                              selected.row.age == null
                                ? '未记录'
                                : `${selected.row.age} 岁`,
                          },
                          { title: '机构', dataIndex: 'company' },
                          { title: '科室', dataIndex: 'department' },
                          { title: '接诊医生', dataIndex: 'practitioner_name' },
                          { title: '就诊日期', dataIndex: 'date' },
                          { title: '时间', dataIndex: 'time' },
                          {
                            title: '初诊／复诊',
                            render: () =>
                              String(values?.rehab_visit_type || '—'),
                          },
                          {
                            title: '就诊原因',
                            render: () =>
                              String(values?.rehab_visit_reason || '—'),
                          },
                          {
                            title: '关联预约',
                            render: () => String(values?.appointment || '—'),
                          },
                        ]}
                      />
                      {selected.row.limitation && (
                        <Alert type="info" title={selected.row.limitation} />
                      )}
                      {selected.row.completion_blocker && (
                        <Alert
                          type="info"
                          showIcon
                          title={selected.row.completion_blocker}
                        />
                      )}
                    </>
                  ),
                },
                {
                  key: 'clinical',
                  label: '接诊记录',
                  children: (
                    <>
                      <ProDescriptions
                        column={1}
                        columns={['symptoms', 'diagnosis', 'encounter_comment']
                          .filter((k) => k in (values || {}))
                          .map((k) => ({
                            title: labels[k],
                            render: () =>
                              Array.isArray(values?.[k])
                                ? (values[k] as string[]).join('、') || '—'
                                : String(values?.[k] || '—'),
                          }))}
                      />
                      {selected.row.kind === 'inpatient' &&
                        related('consultations')}
                    </>
                  ),
                },
                {
                  key: 'orders',
                  label: '评估与医嘱',
                  children: (
                    <>
                      <Typography.Title level={5}>评估</Typography.Title>
                      {related('assessments')}
                      <Typography.Title level={5}>医嘱</Typography.Title>
                      {related('orders')}
                    </>
                  ),
                },
                {
                  key: 'treatments',
                  label: '治疗安排',
                  children: related('treatments'),
                },
                {
                  key: 'episodes',
                  label: '康复诊疗过程',
                  children: related('episodes'),
                },
                {
                  key: 'history',
                  label: '操作历史',
                  children: (
                    <Table
                      rowKey="name"
                      size="small"
                      scroll={{ x: 600 }}
                      dataSource={selected.history}
                      columns={[
                        {
                          title: '操作',
                          dataIndex: 'action',
                          render: (v) => S.actions[v] || v,
                        },
                        { title: '操作人', dataIndex: 'actor' },
                        { title: '时间', dataIndex: 'date' },
                        { title: '说明', dataIndex: 'reason' },
                      ]}
                      expandable={{
                        expandedRowRender: (r) => (
                          <Table
                            rowKey="field"
                            columns={changeColumns}
                            dataSource={r.changes}
                            pagination={false}
                          />
                        ),
                      }}
                    />
                  ),
                },
              ]}
            />
          </>
        )}
      </Drawer>
      <ModalForm
        name="patient-visit-action"
        scrollToFirstError={{ focus: true }}
        disabled={busy}
        key={`${action?.row.key}:${action?.action}`}
        title={
          <ClinicalTitle icon={<AuditOutlined />}>
            {action?.action === 'cancel' ? '作废接诊' : '完成接诊'}
          </ClinicalTitle>
        }
        open={!!action}
        onOpenChange={(v) => {
          if (!v && !busyRef.current) setAction(undefined);
        }}
        modalProps={{
          destroyOnHidden: true,
          mask: { closable: !busy },
          closable: !busy,
        }}
        submitter={{
          searchConfig: { submitText: '预览操作' },
          submitButtonProps: { loading: busy },
        }}
        onFinish={async (v) => {
          if (!action || busyRef.current) return false;
          busyRef.current = true;
          setBusy(true);
          try {
            setReviewed(false);
            setActionPreview(
              await S.previewAction({
                key: action.row.key,
                modified: action.row.modified,
                action: action.action,
                reason: v.reason,
                request_id: requestId.current,
              }),
            );
          } catch (e) {
            fail(e);
          } finally {
            busyRef.current = false;
            setBusy(false);
          }
          return false;
        }}
        onValuesChange={() => setActionPreview(undefined)}
      >
        {action && (
          <VisitIdentity row={action.row} spaced>
            <span>{action.row.department}</span>
            <span>
              {action.row.date} {action.row.time}
            </span>
          </VisitIdentity>
        )}
        <ProFormTextArea
          name="reason"
          label="操作依据"
          rules={[{ required: true, whitespace: true }]}
          fieldProps={{ maxLength: 2000 }}
        />
        {actionPreview && (
          <Space orientation="vertical">
            <CompletionChecks
              checks={actionPreview.checks}
              checked={reviewed}
              onChange={setReviewed}
              disabled={busy}
            />
            <Alert type="warning" title={actionPreview.notice} />
            <Button
              type="primary"
              disabled={!canConfirm(actionPreview.checks, reviewed)}
              danger={action?.action === 'cancel'}
              loading={busy}
              onClick={async () => {
                if (busyRef.current) return;
                busyRef.current = true;
                setBusy(true);
                try {
                  const result = await S.confirmAction(
                    actionPreview.token,
                    reviewed,
                  );
                  setAction(undefined);
                  table.current?.reload();
                  await openDetail(result.key);
                  message.success('接诊状态已更新');
                } catch (e) {
                  fail(e);
                } finally {
                  busyRef.current = false;
                  setBusy(false);
                }
              }}
            >
              确认{action?.action === 'cancel' ? '作废' : '完成'}接诊
            </Button>
          </Space>
        )}
      </ModalForm>
    </>
  );
}
