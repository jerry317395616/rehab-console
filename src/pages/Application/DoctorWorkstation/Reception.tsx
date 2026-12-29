import {
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  MedicineBoxOutlined,
  ReloadOutlined,
  SearchOutlined,
  UserOutlined,
} from '@ant-design/icons';
import {
  ProCard,
  type ProColumns,
  ProTable,
  StatisticCard,
} from '@ant-design/pro-components';
import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Input,
  Segmented,
  Select,
  Tabs,
  Tag,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import QueueActions from '../PatientIntake/QueueActions';
import { sexLabel } from '../PatientRegistration/fields';
import {
  states as nativeStates,
  receptionLabels,
} from '../PatientVisits/service';
import { formatVisitTime } from '../PatientVisits/visitTime';
import panel from '../QueueWorkspace.module.css';
import css from './Reception.module.css';
import * as R from './receptionApi';
import type { Options, VisitKind } from './service';

const labels: Record<string, string> = {
  ...nativeStates,
  ...receptionLabels,
  waiting: '待接诊',
  active: '接诊中',
  completed: '已完成',
  cancelled: '已作废',
  other: '其他',
};
const tones: Record<string, string> = {
  registered: 'default',
  called: 'blue',
  missed: 'orange',
  absent: 'orange',
  waiting: 'gold',
  active: 'blue',
  completed: 'cyan',
  Admitted: 'blue',
  'Discharge Scheduled': 'gold',
  Discharged: 'cyan',
};
const actions = {
  start: '开始接诊',
  continue: '继续接诊',
  enter: '进入诊疗',
  view: '查看',
};
type Props = {
  options: Options;
  params: R.ReceptionQuery;
  update: (p: R.ReceptionQuery) => void;
  paused: boolean;
  onSelect: (row: R.Entry) => Promise<void>;
};

function useQueue(
  params: R.ReceptionQuery,
  paused: boolean,
  update: Props['update'],
) {
  const [snapshot, set] = useState<{
    filter: R.ReceptionQuery;
    data: R.Queue;
  }>();
  const [error, fail] = useState('');
  const [loading, spin] = useState(true);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    if (paused) return;
    let live = true,
      working = false;
    async function read() {
      if (working) return;
      working = true;
      spin(true);
      try {
        const data = await R.query(params);
        if (!live) return;
        if (params.page > 1 && !data.rows.length) {
          update({
            ...params,
            page: Math.max(1, Math.ceil(data.total / params.size)),
          });
          return;
        }
        set({ filter: params, data });
        fail('');
      } catch (e) {
        if (live) {
          set(undefined);
          fail(
            errorMessage(
              e,
              '没有读取本次就诊队列的权限，请核对医师档案及就诊来源。',
            ),
          );
        }
      } finally {
        working = false;
        if (live) spin(false);
      }
    }
    read();
    const visible = () => {
      if (!document.hidden && !document.querySelector('[role="dialog"]'))
        read();
    };
    const timer = window.setInterval(visible, 30000);
    document.addEventListener('visibilitychange', visible);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [params, paused, update, refresh]);
  return {
    data: snapshot?.filter === params ? snapshot.data : undefined,
    error,
    loading,
    retry: () => reload((n) => n + 1),
  };
}

function Metrics({
  params,
  data,
  filter,
}: {
  params: R.ReceptionQuery;
  data?: R.Queue;
  filter: (state: string) => void;
}) {
  const ward = params.kind === 'inpatient';
  const history = params.view === 'history';
  const all = ward
    ? history
      ? '住院历史'
      : '当前在院'
    : history
      ? '门诊历史'
      : params.view === 'current'
        ? '全部未完成'
        : params.date && params.date !== data?.today
          ? '当日门诊'
          : '今日门诊';
  const cards = ward
    ? history
      ? ['', 'Discharged', 'Cancelled']
      : ['', 'Admitted', 'Discharge Scheduled']
    : history
      ? ['', 'completed', 'cancelled']
      : params.view === 'current'
        ? ['', 'waiting', 'active']
        : ['', 'waiting', 'active', 'completed'];
  const icons: Record<string, typeof CalendarOutlined> = {
    waiting: ClockCircleOutlined,
    active: MedicineBoxOutlined,
    completed: CheckCircleOutlined,
    cancelled: CloseCircleOutlined,
    Admitted: MedicineBoxOutlined,
    'Discharge Scheduled': ClockCircleOutlined,
    Discharged: CheckCircleOutlined,
    Cancelled: CloseCircleOutlined,
  };
  return (
    <section className={css.metrics} aria-label="接诊统计">
      {cards.map((state) => {
        const title = state ? labels[state] : all;
        const count = data ? (state ? data.counts[state] || 0 : data.all) : '—';
        const Icon = icons[state] || CalendarOutlined;
        return (
          <button
            type="button"
            key={state}
            className={css.metric}
            data-tone={tones[state]}
            aria-label={`${title} ${count}`}
            aria-pressed={params.state === state}
            onClick={() => filter(state)}
          >
            <span className={css.glyph}>
              <Icon />
            </span>
            <StatisticCard size="small" statistic={{ title, value: count }} />
          </button>
        );
      })}
    </section>
  );
}

function columnSet(
  width: number,
  ward: boolean,
  paused: boolean,
  select: Props['onSelect'],
  refresh: () => void,
): ProColumns<R.Entry>[] {
  const compact = width < 790;
  const mobile = width < 570;
  const roomy = width >= 1060;
  const status = (r: R.Entry) => (
    <Tag color={tones[r.state]}>
      {r.state === 'other'
        ? nativeStates[r.native_status] || '其他'
        : labels[r.state]}
    </Tag>
  );
  const columns: ProColumns<R.Entry>[] = [
    {
      title: '患者信息',
      width: mobile ? undefined : compact ? '42%' : roomy ? '21%' : '25%',
      render: (_, r) => (
        <div className={css.patient}>
          {!compact && (
            <span className={css.person}>
              <UserOutlined />
            </span>
          )}
          <div>
            <div className={css.name}>
              <strong>{r.patient_name}</strong>
              <span>
                {sexLabel(r.sex) || '—'} ·{' '}
                {r.age == null ? '年龄未知' : `${r.age} 岁`}
              </span>
            </div>
            <small>
              {r.patient}
              {compact && r.visit_type && ` · ${r.visit_type}`}
            </small>
            {mobile && (
              <small>
                {r.name} · {r.date.slice(0, 10)} {formatVisitTime(r.time)}
              </small>
            )}
            {r.flow?.ticket && <Tag color="cyan">候诊号 {r.flow.ticket}</Tag>}
            {mobile && status(r)}
          </div>
        </div>
      ),
    },
  ];
  if (!mobile)
    columns.push({
      title: ward ? '住院编号' : '本次就诊',
      width: compact ? undefined : roomy ? '19%' : '25%',
      render: (_, r) => (
        <div className={css.cell}>
          <span>{r.name}</span>
          <small>
            {[r.visit_type, r.date.slice(0, 10), formatVisitTime(r.time)]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
      ),
    });
  if (!ward && roomy)
    columns.push({
      title: '就诊原因',
      ellipsis: true,
      dataIndex: 'reason',
      renderText: (v) => v || '—',
    });
  if (!compact)
    columns.push({
      title: ward ? '科室 / 主管医师' : '科室 / 接诊医师',
      render: (_, r) => (
        <div className={css.cell}>
          <span>{r.department || '—'}</span>
          <small>
            {r.practitioner_name || '—'}
            {roomy && ` · ${r.company}`}
          </small>
        </div>
      ),
    });
  if (width >= 990)
    columns.push({
      title: ward ? '入院 / 出院时间' : '登记时间',
      width: 150,
      render: (_, r) => (
        <div className={css.cell}>
          <span>{r.registered?.slice(0, 16) || '—'}</span>
          {r.flow?.arrival && !r.started && (
            <small>到诊于 {r.flow.arrival.slice(5, 16)}</small>
          )}
          {r.started && <small>接诊于 {r.started.slice(5, 16)}</small>}
          {r.discharge && <small>{r.discharge.slice(0, 16)}</small>}
        </div>
      ),
    });
  if (!mobile)
    columns.push({ title: '状态', width: 92, render: (_, r) => status(r) });
  columns.push({
    title: '操作',
    width: mobile ? 105 : ward ? 122 : 160,
    align: 'center',
    render: (_, r) => (
      <div className={css.operation}>
        <Button
          type={
            r.action === 'start'
              ? 'primary'
              : r.action === 'view'
                ? 'link'
                : 'default'
          }
          disabled={paused}
          onClick={() => select(r)}
        >
          {actions[r.action]}
        </Button>
        {!ward && !!r.actions?.length && (
          <QueueActions
            compact
            row={{ ...r, kind: 'outpatient' }}
            done={refresh}
            disabled={paused}
          />
        )}
        {r.future && <small>未到接诊时间</small>}
      </div>
    ),
  });
  return columns;
}

export default function Reception({
  options,
  params,
  update,
  paused,
  onSelect,
}: Props) {
  const [keyword, type] = useState(params.keyword);
  const [width, resize] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const observer = new ResizeObserver(() => resize(el.clientWidth));
    resize(el.clientWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { data, loading, error, retry } = useQueue(params, paused, update);
  const change = (patch: Partial<R.ReceptionQuery>) =>
    update({ ...params, page: 1, ...patch });
  const ward = params.kind === 'inpatient';
  const canDate = options.patient_sources.some(
    (s) => s.kind === 'outpatient' && s.today,
  );
  const views = ward
    ? [
        { label: '当前在院', value: 'current' },
        { label: '出院历史', value: 'history' },
      ]
    : [
        ...(canDate ? [{ label: '按日', value: 'day' }] : []),
        { label: '跨日未完成', value: 'current' },
        { label: '历史', value: 'history' },
      ];
  const day = params.date || data?.today || options.site_now?.slice(0, 10);
  const query = () => change({ keyword: keyword.trim() });
  const reset = () => {
    type('');
    update({
      ...R.defaults(options, params.kind),
      scope: params.scope,
      size: params.size,
    });
  };
  const empty = error
    ? '无法加载接诊队列'
    : params.state || params.keyword
      ? '没有符合当前筛选条件的就诊'
      : ward
        ? params.view === 'current'
          ? '暂无可见的在院患者'
          : '暂无可见的住院历史'
        : params.view === 'day'
          ? '当日暂无门诊登记'
          : params.view === 'current'
            ? '暂无未完成的门诊接诊'
            : '暂无门诊历史';
  return (
    <div className={css.reception} ref={root}>
      <Metrics
        params={params}
        data={data}
        filter={(state) => change({ state })}
      />
      <ProCard
        className={`${css.board} ${panel.workspacePanel}`}
        variant="outlined"
        styles={{ body: { padding: 0 } }}
      >
        <div className={css.band}>
          <Tabs
            id="doctor-queue-kind"
            activeKey={params.kind}
            items={options.patient_sources.map(({ kind }) => ({
              key: kind,
              label: kind === 'outpatient' ? '门诊患者' : '住院患者',
            }))}
            onChange={(key) => {
              type('');
              update({
                ...R.defaults(options, key as VisitKind),
                scope: params.scope,
                size: params.size,
              });
            }}
          />
          <div className={css.utilities}>
            <Segmented
              aria-label="接诊范围"
              value={params.scope}
              options={[
                {
                  label: '本人接诊',
                  value: 'mine',
                  disabled: !options.doctor.length,
                },
                { label: '授权范围', value: 'authorized' },
              ]}
              onChange={(scope) =>
                change({ scope: scope as R.ReceptionQuery['scope'] })
              }
            />
            <span className={css.sync} title="每 30 秒自动刷新">
              {data?.updated
                ? `更新于 ${data.updated.slice(11, 19)}`
                : '每 30 秒刷新'}
            </span>
            <Tooltip title="刷新队列">
              <Button
                aria-label="刷新队列"
                type="text"
                disabled={paused}
                icon={<ReloadOutlined spin={loading} />}
                onClick={retry}
              />
            </Tooltip>
          </div>
        </div>
        <div className={css.filters}>
          <Input
            value={keyword}
            onChange={(e) => type(e.target.value)}
            onPressEnter={query}
            onClear={() => change({ keyword: '' })}
            prefix={<SearchOutlined />}
            aria-label="搜索患者或就诊"
            placeholder={
              ward ? '姓名、患者编号或住院编号' : '姓名、患者编号或就诊编号'
            }
            maxLength={120}
            allowClear
          />
          <Segmented
            aria-label="就诊时间范围"
            value={params.view}
            options={views}
            onChange={(view) =>
              change({
                view: view as R.ReceptionQuery['view'],
                state: '',
                date: '',
              })
            }
          />
          {params.view === 'day' && (
            <DatePicker
              id="doctor-queue-date"
              aria-label="接诊日期"
              allowClear={false}
              value={day ? dayjs(day) : null}
              showNow={false}
              onChange={(d) => change({ date: d?.format('YYYY-MM-DD') || '' })}
            />
          )}
          <Select
            id="doctor-queue-state"
            aria-label="接诊状态"
            value={params.state}
            options={[
              '',
              ...Object.keys(data?.counts || {}).filter(
                (k) => data?.counts[k] || params.state === k,
              ),
            ].map((value) => ({
              value,
              label: value ? labels[value] : '全部状态',
            }))}
            onChange={(state) => change({ state })}
          />
          <div className={css.buttons}>
            <Button type="primary" icon={<SearchOutlined />} onClick={query}>
              查询
            </Button>
            <Button onClick={reset}>重置</Button>
          </div>
        </div>
        {error && (
          <Alert
            type="warning"
            showIcon
            title={error}
            action={
              <Button size="small" onClick={retry}>
                重试
              </Button>
            }
          />
        )}
        <ProTable<R.Entry>
          size="small"
          rowKey="key"
          cardProps={false}
          tableLayout="fixed"
          search={false}
          toolBarRender={false}
          options={false}
          columns={columnSet(width, ward, paused, onSelect, retry)}
          dataSource={data?.rows || []}
          loading={loading && !data}
          scroll={{ y: '100%' }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={loading ? '加载中…' : empty}
              >
                {!error &&
                  !loading &&
                  !data?.total &&
                  !params.keyword &&
                  !params.state &&
                  params.view === 'day' && (
                    <Button
                      onClick={() => change({ view: 'current', date: '' })}
                    >
                      查看跨日未完成
                    </Button>
                  )}
              </Empty>
            ),
          }}
          pagination={{
            current: params.page,
            pageSize: params.size,
            total: data?.total || 0,
            showSizeChanger: width >= 660,
            pageSizeOptions: [10, 20, 50, 100],
            showLessItems: true,
            showTotal: (n) => `共 ${n} 次就诊`,
            size: 'small',
            simple: width < 570,
            onChange: (page, size) =>
              change({ page: size === params.size ? page : 1, size }),
          }}
        />
      </ProCard>
    </div>
  );
}
