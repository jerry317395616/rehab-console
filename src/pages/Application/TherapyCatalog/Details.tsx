import { ProTable } from '@ant-design/pro-components';
import { history } from '@umijs/max';
import {
  Alert,
  Button,
  DatePicker,
  Descriptions,
  Drawer,
  Empty,
  Select,
  Skeleton,
  Space,
  Tabs,
  Tag,
  Timeline,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import s from './Center.module.css';
import { ChargeLines, Influence, Lookup } from './Checks';
import {
  center,
  errorMessage,
  type Overview,
  type Rights,
  type Routes,
  scenes,
  type Treatment,
} from './service';

type Staff = {
  value: string;
  label: string;
  eligible: boolean;
  teams: string[];
};
type Resource = {
  name: string;
  resource_name: string;
  resource_type: string;
  equipment_category: string;
};
type Shift = { label: string; start: string; end: string };
type Check = {
  staff: Staff[];
  resources: Resource[] | null;
  shifts: Shift[] | null;
  warnings: string[];
  issues: string[];
};
function jump(routes: Routes, k: string, label: string) {
  return routes[k] ? (
    <Button
      size="small"
      key={k}
      onClick={() => history.push(routes[k] as string)}
    >
      {label}
    </Button>
  ) : null;
}
export function NextActions({ routes }: { routes: Routes }) {
  return (
    <Space wrap>
      {jump(routes, 'staff', '人员项目对照')}
      {jump(routes, 'plans', '排班计划')}
      {jump(routes, 'shifts', '排班明细')}
    </Space>
  );
}
const days = '一二三四五六日';
export function time(t: string) {
  return /^\d{1,2}:\d\d/.test(t)
    ? t.padStart(t.length > 5 ? 8 : 5, '0').slice(0, 5)
    : t;
}
export function Details({
  name,
  rights,
  routes,
  first,
  book,
  day,
  edit,
  copy,
  close,
}: {
  name: string;
  rights: Rights;
  routes: Routes;
  first: string;
  book?: string;
  day?: string;
  edit: () => void;
  copy: () => void;
  close: () => void;
}) {
  const [tab, setTab] = useState(first),
    [info, setInfo] = useState<Overview>(),
    [error, setError] = useState(''),
    [attempt, retry] = useState(0);
  const [company, setCompany] = useState<string>(),
    [dep, setDep] = useState<string>(),
    [date, setDate] = useState(rights.site_date),
    [person, setPerson] = useState<string>(),
    [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<Check>(),
    [failure, setFailure] = useState('');
  const active = ['staff', 'resources', 'shifts'].includes(tab);
  useEffect(() => {
    let ok = true;
    setError('');
    center<Overview>('overview', { name, price_list: book, on_date: day })
      .then((data) => {
        if (!ok) return;
        setInfo(data);
        const deps = data.item.rehab_departments;
        const d = deps?.find((r) => r.is_default) ?? deps?.[0];
        setCompany(d?.company);
        setDep(d?.department);
      })
      .catch((e) => {
        if (ok) setError(errorMessage(e));
      });
    return () => {
      ok = false;
    };
  }, [name, day, book, attempt]);
  useEffect(() => {
    let ok = true;
    setResult(undefined);
    setFailure('');
    if (!active || !company || !dep || !date) return;
    center<Check>('preflight', {
      name,
      company,
      department: dep,
      on_date: date,
      therapist: person,
    })
      .then((d) => {
        if (ok) setResult(d);
      })
      .catch((e) => {
        if (ok) setFailure(errorMessage(e));
      });
    return () => {
      ok = false;
    };
  }, [active, name, company, dep, date, person, refresh]);
  const row = info?.item,
    booking = info?.booking;
  const kinds: Record<string, string> = {
    'Rehab Therapist': '康复治疗师',
    'Rehab Nurse': '兼具护理授权',
    'Rehab Physician': '兼具医师岗位',
  };
  const label = (k: keyof Treatment, value: string) =>
    info?.read_fields.includes(k) ? value : '受限';
  const preflight = (
    <div className={s.stack}>
      <section className={s.card}>
        <h3>预约条件预检</h3>
        <div className={s.tools}>
          <Lookup
            field="company"
            value={company}
            onChange={(v) => {
              setCompany(v);
              setDep(undefined);
              setPerson(undefined);
            }}
            placeholder="选择机构"
          />
          <Lookup
            field="department"
            value={dep}
            company={company}
            disabled={!company}
            onChange={(v) => {
              setDep(v);
              setPerson(undefined);
            }}
            placeholder="选择科室"
          />
          <DatePicker
            aria-label="预检日期"
            value={date ? dayjs(date) : undefined}
            allowClear={false}
            onChange={(d) => setDate(d?.format('YYYY-MM-DD'))}
          />
          <Select
            aria-label="预检治疗师"
            placeholder="全部可见人员"
            style={{ width: 166 }}
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            value={person}
            options={result?.staff}
            onChange={setPerson}
          />
          <Button
            onClick={() => setRefresh((x) => x + 1)}
            disabled={!company || !dep}
          >
            重新预检
          </Button>
        </div>
        <span className={s.muted}>
          按所选日期和默认时长核对资源、项目授权与排班。患者分派、医嘱有效期、实时占用和设备可用性仍以治疗预约为准。
        </span>
        {failure ? (
          <Alert type="error" title={failure} />
        ) : !company || !dep ? (
          <Alert
            type="info"
            title="请选择机构和执行科室，查看该范围内的安排。"
          />
        ) : !result ? (
          <Skeleton active paragraph={{ rows: 1 }} />
        ) : (
          <Alert
            type={
              result.issues.length || result.warnings.length
                ? 'warning'
                : 'success'
            }
            showIcon
            title={
              result.issues.length
                ? '发现可能影响预约的情况'
                : result.warnings.length
                  ? '部分条件无法核对'
                  : '基础条件未发现异常'
            }
            description={[...result.issues, ...result.warnings].map((v) => (
              <div key={v}>{v}</div>
            ))}
          />
        )}
        <Space wrap>
          <NextActions routes={routes} />
          {jump(routes, 'teams', '治疗组管理')}
          {jump(routes, 'resources', '治疗资源档案')}
        </Space>
      </section>
      {result && tab === 'staff' && (
        <section className={s.card}>
          <h3>项目人员 · {result.staff.length}</h3>
          <span className={s.muted}>
            来源为可见的治疗组、人员项目对照与项目班次。岗位与项目匹配不代表已有班次。
          </span>
          <ProTable<Staff>
            rowKey="value"
            dataSource={result.staff}
            size="small"
            search={false}
            toolBarRender={false}
            pagination={{ pageSize: 8, hideOnSinglePage: true }}
            columns={[
              { title: '人员', dataIndex: 'label' },
              { title: '治疗组', render: (_, r) => r.teams.join('、') || '—' },
              {
                title: '岗位与项目',
                render: (_, r) => (
                  <Tag color={r.eligible ? 'cyan' : 'orange'}>
                    {r.eligible ? '符合' : '需核对'}
                  </Tag>
                ),
              },
            ]}
          />
        </section>
      )}
      {result && tab === 'resources' && (
        <section className={s.card}>
          <h3>启用场地与设备</h3>
          <ProTable<Resource>
            rowKey="name"
            dataSource={result.resources || []}
            size="small"
            search={false}
            toolBarRender={false}
            pagination={{ pageSize: 8, hideOnSinglePage: true }}
            columns={[
              { title: '资源名称', dataIndex: 'resource_name' },
              {
                title: '类别',
                render: (_, r) =>
                  r.resource_type === 'Room' ? '治疗场地' : '设备',
              },
              { title: '设备类型', dataIndex: 'equipment_category' },
            ]}
          />
        </section>
      )}
      {result && tab === 'shifts' && (
        <section className={s.card}>
          <h3>已核验班次 · 所选日起 7 天</h3>
          {result.shifts?.length ? (
            <ProTable<Shift>
              rowKey={(r, i) => r.label + r.start + i}
              dataSource={result.shifts}
              size="small"
              search={false}
              toolBarRender={false}
              pagination={{ pageSize: 10, hideOnSinglePage: true }}
              columns={[
                { title: '日期', render: (_, r) => r.start.slice(0, 10) },
                { title: '治疗师', dataIndex: 'label' },
                {
                  title: '时段',
                  render: (_, r) =>
                    `${r.start.slice(11, 16)} – ${r.end.slice(0, 10) === r.start.slice(0, 10) ? '' : '次日 '}${r.end.slice(11, 16)}`,
                },
              ]}
            />
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                result.shifts ? '未见覆盖该项目的有效班次' : '班次读取受限'
              }
            />
          )}
        </section>
      )}
    </div>
  );
  return (
    <Drawer
      open
      title="治疗项目详情"
      onClose={close}
      size="min(970px,100vw)"
      extra={
        <Space>
          {rights.can_create && !info?.hidden_links && info && (
            <Button onClick={copy}>复制新增</Button>
          )}
          {info?.can_edit && (
            <Button type="primary" onClick={edit}>
              编辑项目
            </Button>
          )}
        </Space>
      }
    >
      {error ? (
        <Alert
          type="error"
          title={error}
          action={<Button onClick={() => retry((x) => x + 1)}>重试</Button>}
        />
      ) : !info || !row ? (
        <Skeleton active />
      ) : (
        <div className={s.stack}>
          <div className={s.summary}>
            <div className={s.between}>
              <h3>
                {row.rehab_display_label || row.name}　
                {info.enabled != null && (
                  <Tag color={info.enabled ? 'cyan' : 'default'}>
                    {info.enabled ? '启用' : '停用'}
                  </Tag>
                )}
              </h3>
              <Button onClick={() => setTab('shifts')}>预约预检</Button>
            </div>
            <span className={s.muted}>
              {[
                row.rehab_treatment_code,
                row.category_label,
                scenes(row),
                row.default_duration && `${row.default_duration} 分钟`,
              ]
                .filter(Boolean)
                .join('　·　')}
            </span>
          </div>
          <Tabs
            activeKey={tab}
            onChange={setTab}
            items={[
              '项目概览',
              '医嘱与收费',
              '执行与预约',
              '人员配置',
              '场地与设备',
              '排班情况',
              '操作记录',
            ].map((item, i) => ({
              label: item,
              key: [
                'overview',
                'charges',
                'rules',
                'staff',
                'resources',
                'shifts',
                'history',
              ][i],
            }))}
          />
          {tab === 'overview' && (
            <>
              {[...(row.config || []), ...(row.fees || [])].length > 0 && (
                <Alert
                  showIcon
                  type="warning"
                  title={[...(row.config || []), ...(row.fees || [])].join(
                    ' · ',
                  )}
                />
              )}
              <Descriptions column={2} size="small" bordered>
                <Descriptions.Item label="项目性质">
                  {row.rehab_project_kind === 'Assessment' ? '评估' : '治疗'}
                </Descriptions.Item>
                <Descriptions.Item label="简称 / 拼音码">
                  {row.rehab_short_name || '—'} / {row.rehab_search_code || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="适用场景">
                  {scenes(row) || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="时长">
                  {row.default_duration} 分钟{' '}
                  {row.rehab_duration_min
                    ? `（可调 ${row.rehab_duration_min}–${row.rehab_duration_max} 分钟）`
                    : ''}
                </Descriptions.Item>
                {row.rehab_assessment_template && (
                  <Descriptions.Item label="评估模板">
                    {row.rehab_assessment_template}
                  </Descriptions.Item>
                )}
                <Descriptions.Item label="项目说明" span={2}>
                  {row.description || '—'}
                </Descriptions.Item>
              </Descriptions>
              <Influence impact={info.impact} />
            </>
          )}
          {tab === 'charges' && (
            <>
              <div className={s.card}>
                <div className={s.between}>
                  <h3>关联医嘱</h3>
                  <Space>
                    {jump(routes, 'orders', '医嘱项目管理')}
                    {jump(routes, 'charges', '收费项目管理')}
                  </Space>
                </div>
                {row.rehab_order_items?.map((r) => (
                  <div key={r.order_item}>
                    {r.item_name || r.order_item}　
                    {r.order_item === row.rehab_default_order_item && (
                      <Tag color="cyan">首选</Tag>
                    )}
                    <span className={s.muted}>{r.order_item}</span>
                  </div>
                ))}
                {info.hidden_links && '部分关联超出可见范围'}
              </div>
              <ChargeLines
                ids={(row.rehab_order_items || [])
                  .map((r) => r.order_item || '')
                  .filter(Boolean)}
                source={info.charges}
                day={day}
                book={book}
                canPreview={rights.can_preview_prices}
              />
            </>
          )}
          {tab === 'rules' && (
            <>
              <div className={s.card}>
                <h3>执行范围</h3>
                <span>
                  {info.hidden_links
                    ? '部分关联不可见'
                    : label(
                        'rehab_departments',
                        row.rehab_departments
                          ?.map((d) =>
                            [
                              d.company,
                              d.department,
                              d.is_default ? '默认' : '',
                            ]
                              .filter(Boolean)
                              .join(' · '),
                          )
                          .join('、') || '沿用就诊科室',
                      )}
                </span>
                <span>
                  {label(
                    'rehab_requires_therapist',
                    row.rehab_requires_therapist
                      ? `${kinds[row.rehab_execution_role || ''] || '治疗师'} × ${row.rehab_therapist_count}`
                      : '无需治疗师',
                  )}
                  　
                  {label(
                    'rehab_requires_equipment',
                    row.rehab_requires_equipment
                      ? row.rehab_equipment_mode === 'All'
                        ? '全部设备类型'
                        : `任选 ${row.rehab_equipment_count} 台`
                      : '无需设备',
                  )}
                </span>
                <span>
                  {row.rehab_equipment_types
                    ?.map((x) => `${x.equipment_type} × ${x.quantity}`)
                    .join('、')}
                </span>
                <span className={s.muted}>
                  场地准备 {row.rehab_room_buffer ?? '—'} 分钟 · 设备准备{' '}
                  {row.rehab_equipment_buffer ?? '—'} 分钟 · 患者间隔{' '}
                  {row.rehab_gap_minutes ?? '—'} 分钟
                </span>
              </div>
              <div className={s.card}>
                <h3>预约规则</h3>
                {label(
                  'rehab_booking_required',
                  row.rehab_booking_required ? '须预约' : '允许非预约执行',
                )}
                {booking ? (
                  <>
                    <span>
                      {booking.rehab_group_enabled
                        ? `团体预约 · ${booking.rehab_group_capacity} 人 · ${booking.rehab_group_equipment_mode === 'Shared' ? '共用设备' : '按人使用设备'}`
                        : '单人预约'}
                      　
                      {booking.rehab_fixed_slots_only
                        ? '仅固定时段'
                        : '按排班可用时段'}
                    </span>
                    {booking.rehab_fixed_slots.map((r) => (
                      <span key={r.name}>
                        {r.company} · {r.department}　周{days[r.weekday]}{' '}
                        {time(r.starts_at)}–{time(r.ends_at)}　{r.valid_from} 至{' '}
                        {r.valid_to} {!r.enabled && '停用'}
                      </span>
                    ))}
                  </>
                ) : (
                  '预约规则不可见'
                )}
              </div>
            </>
          )}
          {active && preflight}
          {tab === 'history' && (
            <Timeline
              style={{ marginTop: 16 }}
              items={info.history.map((h) => ({
                content: (
                  <>
                    <b>{h.action}</b>
                    <span className={s.meta}>
                      {h.creation.slice(0, 16)} · {h.owner}
                    </span>
                  </>
                ),
              }))}
            />
          )}
        </div>
      )}
    </Drawer>
  );
}
