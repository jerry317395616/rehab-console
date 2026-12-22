import { ReloadOutlined, ScheduleOutlined } from '@ant-design/icons';
import { type ProColumns, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Grid,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { post } from '../ChargeCatalog/service';
import * as V from '../PatientVisits/service';
import css from './ClinicBoard.module.css';
import DirectorySearch from './DirectorySearch';
import IntakePanel from './IntakePanel';
import ui from './intake.module.css';
import QueueActions, { type Flow } from './QueueActions';
import ReceptionTools, { ScanVisit } from './ReceptionTools';

type Entry = V.Row & {
  flow?: Flow;
  actions?: string[];
  can_receive?: boolean;
  accepted?: { at: string; mode: string };
  active_course?: string;
};
type Result = {
  rows: Entry[];
  total: number;
  counts?: Record<string, number>;
  strict?: boolean;
  day?: string;
  updated?: string;
  modes?: string[];
};
const phases = [
  'waiting',
  'called',
  'active',
  'missed',
  'absent',
  'withdrawn',
  'completed',
  'cancelled',
];
const wards = [
  'Admitted',
  'Discharge Scheduled',
  'Admission Scheduled',
  'Discharged',
];
const colors: Record<string, string> = {
  registered: 'default',
  waiting: 'gold',
  called: 'blue',
  active: 'cyan',
  completed: 'green',
  absent: 'orange',
  missed: 'orange',
  Admitted: 'cyan',
  'Discharge Scheduled': 'orange',
};

export default function ClinicBoard({
  ward = false,
  opts,
  onOpen,
  host,
  onDetail,
  onConsult,
}: {
  opts: V.Options;
  ward?: boolean;
  onOpen?: (key: string) => void;
  host: HTMLDivElement | null;
  onDetail: (key: string) => void;
  onConsult?: (row: V.Row) => void;
}) {
  const wide = Grid.useBreakpoint().lg;

  const [filters, set] = useState({
    keyword: '',
    status: '',
    company: '',
    department: '',
    date: '',
    page: 1,
  });
  const [version, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  const [snapshot, put] = useState<{
    filters: typeof filters;
    result: Result;
  }>();
  const [loading, spin] = useState(true);
  const [error, fail] = useState('');
  const current = snapshot?.filters === filters ? snapshot.result : undefined;
  const change = (v: Partial<typeof filters>) =>
    set((f) => ({ ...f, page: 1, ...v }));
  useEffect(() => {
    let live = true;
    spin(true);
    fail('');
    async function load() {
      const { status, date, ...common } = filters;
      const result = await post<Result>(
        ward ? 'ward_intake' : 'outpatient_queue',
        'board',
        {
          ...common,
          size: 30,
          ...(ward ? { status } : { state: status, date: date || undefined }),
        },
      );
      if (!live) return;
      const lastPage = Math.max(1, Math.ceil(result.total / 30));
      if (filters.page > lastPage) {
        set({ ...filters, page: lastPage });
        return;
      }
      put({ filters, result });
    }
    load()
      .catch((e) => {
        if (live) {
          fail(errorMessage(e));
          put(undefined);
        }
      })
      .finally(() => {
        if (live) spin(false);
      });
    return () => {
      live = false;
    };
  }, [filters, version, ward, opts]);
  useEffect(() => {
    const tick = () => {
      if (!document.hidden && !document.querySelector('[role="dialog"]'))
        bump((n) => n + 1);
    };
    const t = window.setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const status = (r: Entry) => (
    <Tag color={colors[r.reception_state || r.status]}>{V.visitLabel(r)}</Tag>
  );
  const timing = (r: Entry) =>
    ward ? (
      <div className={ui.patientInfo}>
        <span>
          {r.accepted?.mode ||
            (r.active_course ? '已建疗程' : r.can_receive ? '待接收' : '—')}
        </span>
        <small className={ui.meta}>
          {r.active_course || r.accepted?.at.slice(0, 16)}
        </small>
      </div>
    ) : (
      <div className={ui.patientInfo}>
        <span>
          {r.flow?.ticket && <Tag color="cyan">候诊号 {r.flow.ticket}</Tag>}
          {r.flow?.arrival
            ? `到诊 ${r.flow.arrival.slice(11, 16)}`
            : '未登记签到'}{' '}
          {r.flow?.event === 'priority' && <Tag color="orange">优先</Tag>}
        </span>
        <small className={ui.meta}>
          {r.flow?.called
            ? `最近叫号 ${r.flow.called.slice(11, 16)}`
            : `登记 ${r.time?.slice(0, 5) || '—'}`}
        </small>
      </div>
    );
  const columns: ProColumns<Entry>[] = [
    {
      title: '患者 / 就诊',
      render: (_, r) => (
        <div className={ui.patientInfo}>
          <div>
            <strong>{r.patient_name}</strong> {!wide && status(r)}
          </div>
          <small className={ui.meta}>
            {r.patient} · {r.name}
          </small>
          {!wide && (
            <>
              <span>
                {r.department} · {r.practitioner_name}
              </span>
              {timing(r)}
            </>
          )}
        </div>
      ),
    },
    {
      title: ward ? '住院科室 / 主管医生' : '接诊科室 / 医生',
      hideInTable: !wide,
      render: (_, r) => (
        <div className={ui.patientInfo}>
          <span>
            {r.department} · {r.practitioner_name || '—'}
          </span>
          <small className={ui.meta}>{r.company}</small>
        </div>
      ),
    },
    {
      title: '入院时间',
      hideInTable: !wide || !ward,
      render: (_, r) => r.date?.slice(0, 16) || '—',
    },
    {
      title: ward ? '康复接收' : '到诊与叫号',
      hideInTable: !wide,
      render: (_, r) => timing(r),
    },
    {
      title: '状态',
      width: 98,
      hideInTable: !wide,
      render: (_, r) => status(r),
    },
    {
      title: '操作',
      width: wide ? 245 : 117,
      render: (_, r) => (
        <Space wrap size={4}>
          <QueueActions
            row={
              ward ? { ...r, actions: r.can_receive ? ['ward_accept'] : [] } : r
            }
            modes={current?.modes}
            done={refresh}
          />
          {!ward &&
            opts.can_intake_services &&
            r.actions?.includes('arrive') && (
              <ScanVisit row={r} refresh={refresh} />
            )}
          {onOpen && V.canOpenClinicalVisit(r) && (
            <Button type="link" size="small" onClick={() => onOpen(r.key)}>
              进入诊疗
            </Button>
          )}
          {ward &&
            onConsult &&
            ['Admitted', 'Discharge Scheduled'].includes(r.status) &&
            (r.can_receive || r.accepted) && (
              <Button size="small" type="link" onClick={() => onConsult(r)}>
                申请会诊
              </Button>
            )}
          <Button type="link" size="small" onClick={() => onDetail(r.key)}>
            详情
          </Button>
        </Space>
      ),
    },
  ];
  const chips = ward
    ? wards
    : current?.strict
      ? ['registered', ...phases]
      : phases;
  return (
    <IntakePanel
      icon={<ScheduleOutlined />}
      title={ward ? '住院康复' : '候诊管理'}
      actionHost={host}
      action={
        <Space size={6}>
          {!ward && opts.can_intake_services && (
            <ReceptionTools
              opts={opts}
              refresh={refresh}
              initial={{
                company: filters.company,
                department: filters.department,
              }}
            />
          )}
          <Button icon={<ReloadOutlined />} onClick={refresh} loading={loading}>
            刷新
          </Button>
        </Space>
      }
    >
      <div className={ui.toolbar}>
        {!ward && (
          <DatePicker
            aria-label="候诊日期"
            allowClear={false}
            value={
              filters.date || opts
                ? dayjs(
                    filters.date || current?.day || opts.site_now.slice(0, 10),
                  )
                : null
            }
            onChange={(value) =>
              change({ date: value?.format('YYYY-MM-DD') || '' })
            }
          />
        )}
        <DirectorySearch
          label="查找就诊"
          placeholder={
            ward ? '姓名、患者编号或住院号' : '姓名、患者编号、就诊号或 #候诊号'
          }
          active={
            !!(
              filters.keyword ||
              filters.status ||
              filters.date ||
              filters.company ||
              filters.department
            )
          }
          onSearch={(keyword) => change({ keyword })}
          onReset={() =>
            change({
              keyword: '',
              status: '',
              company: '',
              department: '',
              date: '',
            })
          }
        />
        {(['company', 'department'] as const).map((k) => (
          <Select
            key={k}
            className={ui.quickSelect}
            aria-label={k === 'company' ? '机构' : '科室'}
            options={k === 'company' ? opts?.companies : opts?.departments}
            placeholder={k === 'company' ? '全部机构' : '全部科室'}
            showSearch
            allowClear
            value={filters[k] || undefined}
            onChange={(v) => change({ [k]: v || '' })}
          />
        ))}
        <Typography.Text className={ui.toolbarHint} type="secondary">
          {ward
            ? '住院资料来自已授权的住院记录'
            : !current
              ? ''
              : current.strict
                ? '签到后接诊'
                : '支持直接接诊 · 叫号后请现场通知'}
        </Typography.Text>
      </div>
      <div className={css.chips}>
        {['', ...chips].map((key) => (
          <Button
            key={key}
            size="small"
            type={filters.status === key ? 'primary' : 'text'}
            aria-pressed={filters.status === key}
            onClick={() => change({ status: key })}
          >
            {key
              ? V.receptionLabels[key] || V.states[key]
              : ward
                ? '当前在院'
                : '全部'}
            {!ward && key && <span>{current?.counts?.[key] ?? '–'}</span>}
          </Button>
        ))}
      </div>
      {error && (
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            <Button size="small" onClick={refresh}>
              重试
            </Button>
          }
        />
      )}
      <ProTable<Entry>
        rowKey="key"
        size="small"
        search={false}
        toolBarRender={false}
        loading={loading}
        dataSource={current?.rows || []}
        columns={columns}
        scroll={{ y: '100%' }}
        cardProps={{ styles: { body: { padding: 0 } } }}
        pagination={{
          current: filters.page,
          pageSize: 30,
          total: current?.total || 0,
          size: 'small',
          showSizeChanger: false,
          showTotal: (n) => `共 ${n} 条`,
          onChange: (page) => change({ page }),
        }}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                error
                  ? '暂时无法读取'
                  : ward
                    ? '未找到匹配的住院记录'
                    : '未找到匹配的门诊记录'
              }
            />
          ),
        }}
      />
    </IntakePanel>
  );
}
