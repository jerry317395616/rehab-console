import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { ProTable } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Drawer,
  Input,
  Radio,
  Select,
  Space,
  Steps,
  Tag,
  TimePicker,
} from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import { errorMessage, kinds } from '../RosterPlans/service';
import s from './Roster.module.css';
import {
  type Board,
  clock,
  configure,
  confirm,
  iso,
  type Mode,
  operations,
  type Period,
  type PeriodChange,
  type Plan,
  presets,
  preview,
  type Report,
  type Slot,
  title,
} from './service';

export type Flow = {
  mode: Mode | 'roll' | 'template';
  plan: Plan;
  user?: string;
  date?: string;
  slot?: string;
  projects?: string[];
};
type Props = {
  flow: Flow;
  board: Board;
  today: string;
  siteNow?: string;
  close: () => void;
  done: () => void;
};
function Hours({
  value,
  change,
  single = false,
}: {
  value: Period[];
  change: (v: Period[]) => void;
  single?: boolean;
}) {
  const keys = useRef(['start', 'second', 'third', 'last']);
  return (
    <div className={s.actions}>
      {value.map((r, i) => (
        <Space.Compact key={keys.current[i]}>
          <TimePicker.RangePicker
            aria-label={'时段 ' + (i + 1)}
            allowClear={false}
            minuteStep={1}
            format="HH:mm"
            value={[
              dayjs('2000-01-01 ' + r.start),
              dayjs('2000-01-01 ' + r.end),
            ]}
            onChange={(v) => {
              if (v?.[0] && v[1]) {
                const time = {
                  start: v[0].format('HH:mm'),
                  end: v[1].format('HH:mm'),
                };
                change(value.map((x, j) => (j === i ? time : x)));
              }
            }}
            style={{ width: 206 }}
          />
          {value.length > 1 && (
            <Button
              icon={<DeleteOutlined />}
              aria-label="删除时段"
              onClick={() => change(value.filter((_, j) => i !== j))}
            />
          )}
        </Space.Compact>
      ))}
      {!single && value.length < 4 && (
        <Button
          type="dashed"
          icon={<PlusOutlined />}
          onClick={() => change([...value, { start: '14:00', end: '18:00' }])}
        >
          添加时段
        </Button>
      )}
    </div>
  );
}
function Delta({ value }: { value?: PeriodChange }) {
  return value ? (
    <div>
      <b>
        {title(value.kind)} · {value.time}
      </b>
      <span className={s.sub}>{value.projects.join('、')}</span>
    </div>
  ) : (
    <>—</>
  );
}
export function Controls({
  flow,
  done,
  close,
}: Pick<Props, 'flow' | 'done' | 'close'>) {
  const p = flow.plan,
    rolling = flow.mode === 'roll';
  const [days, setDays] = useState(p.days),
    [label, setLabel] = useState(''),
    [kind, setKind] = useState('Work'),
    [periods, hours] = useState(presets[0].periods),
    [reason, note] = useState(''),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(false);
  const { modal, message } = App.useApp();
  async function submit(remove?: string) {
    if (busy) return;
    setBusy(true);
    fail('');
    try {
      await configure(
        p,
        rolling
          ? { action: 'renew', days, reason: reason.trim() }
          : remove
            ? { action: 'remove', label: remove }
            : { action: 'template', label: label.trim(), periods, kind },
      );
      message.success(
        rolling ? '续排设置已更新' : remove ? '已删除模板' : '已保存班次模板',
      );
      done();
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer
      open
      title={rolling ? '自动续排' : '班次模板'}
      size="min(640px,100vw)"
      onClose={() => !busy && close()}
      footer={
        <div className={s.between}>
          <Button disabled={busy} onClick={close}>
            取消
          </Button>
          <Button
            type="primary"
            loading={busy}
            disabled={
              rolling ? !reason.trim() || (!days && !p.days) : !label.trim()
            }
            onClick={() => {
              if (rolling && days)
                modal.confirm({
                  title: '确认开启自动续排？',
                  content:
                    p.label +
                    ' 将每天按第 ' +
                    p.revision +
                    ' 版规则生成未来 ' +
                    days +
                    ' 天范围内的班次，已有明细保留。',
                  okText: '开启续排',
                  cancelText: '返回核对',
                  onOk: () => submit(),
                });
              else void submit();
            }}
          >
            {rolling ? '保存续排设置' : '保存模板'}
          </Button>
        </div>
      }
    >
      <div className={s.stack}>
        <div className={s.box}>
          <h3>{p.label}</h3>
          <span className={s.muted}>
            版本 {p.revision} · {p.starts_on} 至 {p.ends_on}
          </span>
        </div>
        {error && <Alert type="error" title={error} showIcon />}
        {rolling ? (
          <>
            <Alert
              showIcon
              type="info"
              title="每天按站点时间 02:10 检查"
              description="按开启人的最新权限运行，周期含当天且不超出计划有效期。保留已有明细，跳过已开始时段和冲突班次。计划变更后须重新开启。"
            />
            <div className={s.box}>
              <h3>续排周期</h3>
              <Radio.Group
                value={days}
                onChange={(e) => setDays(e.target.value)}
                optionType="button"
                options={[0, 7, 14, 30].map((value) => ({
                  value,
                  label: value ? value + ' 天' : '关闭',
                }))}
              />
              <span className={s.muted}>
                当前{p.days ? '已开启 ' + p.days + ' 天滚动排班' : '未开启'} ·{' '}
                {p.last_run
                  ? '上次检查 ' +
                    p.last_run.slice(0, 16) +
                    '，新增 ' +
                    p.last_count +
                    ' 个班次'
                  : '暂无运行记录'}
              </span>
              {p.notice && <span className={s.bad}>{p.notice}</span>}
              <Input.TextArea
                aria-label="续排说明"
                value={reason}
                maxLength={1000}
                onChange={(e) => note(e.target.value)}
                placeholder="填写本次设置原因（必填）"
              />
            </div>
          </>
        ) : (
          <>
            <div className={s.box}>
              <h3>新建模板</h3>
              <Input
                value={label}
                maxLength={36}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="输入模板名称"
              />
              <Select
                aria-label="模板类型"
                options={Object.entries(kinds).map(([value, label]) => ({
                  value,
                  label,
                }))}
                value={kind}
                onChange={setKind}
              />
              <Hours value={periods} change={hours} />
              <span className={s.muted}>
                模板仅保存工作类型和时段，适用于此计划下的批量排班。保存不会修改已有班次。
              </span>
            </div>
            <div className={s.box}>
              <h3>计划模板 · {p.templates.length}</h3>
              {!p.templates.length && (
                <span className={s.muted}>
                  暂无自定义模板，可直接选用系统预设。
                </span>
              )}
              {p.templates.map((r) => (
                <div className={s.between} key={r.label}>
                  <span>
                    {r.label} · {title(r.kind)}
                    <span className={s.sub}>
                      {r.periods.map((x) => x.start + '–' + x.end).join('、')}
                    </span>
                  </span>
                  <Button
                    type="text"
                    danger
                    onClick={() =>
                      modal.confirm({
                        title: '删除模板「' + r.label + '」？',
                        content: '已有排班保持不变。',
                        onOk: () => submit(r.label),
                      })
                    }
                  >
                    删除
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}

export function initialHours(siteNow?: string) {
  if (siteNow) {
    const now = dayjs(siteNow);
    const from = now
      .startOf('hour')
      .add((Math.floor(now.minute() / 15) + 1) * 15, 'minute');
    if (
      now.hour() >= 8 &&
      now.isSame(from, 'day') &&
      from.format('HH:mm') < '23:45'
    ) {
      const end = from.add(1, 'hour');
      return [
        {
          start: from.format('HH:mm'),
          end: from.isSame(end, 'day') ? end.format('HH:mm') : '23:45',
        },
      ];
    }
  }
  return [presets[1].periods[0]];
}
export default function Batch({
  flow,
  board,
  today,
  siteNow,
  done,
  close,
}: Props) {
  const p = flow.plan,
    mode = flow.mode as Mode;
  const add = mode === 'add',
    copy = mode === 'copy',
    create = add || copy;
  const [report, show] = useState<Report>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [evidence, verify] = useState(''),
    [reason, note] = useState('');
  const [staff, select] = useState<string[]>(
    flow.user ? [flow.user] : p.staff.length === 1 ? [p.staff[0].value] : [],
  );
  const [dates, pick] = useState<string[]>(flow.date ? [flow.date] : []),
    [periods, hours] = useState<Period[]>(() =>
      initialHours(flow.date === today ? siteNow : undefined),
    );
  const [kind, setKind] = useState('Work'),
    [assignment, setAssignment] = useState(
      flow.projects?.length ? 'only' : 'auto',
    ),
    [projects, setProjects] = useState<string[]>(flow.projects || []);
  const [chosen, check] = useState<string[]>(flow.slot ? [flow.slot] : []);
  const lock = useRef(false);
  const { message, modal } = App.useApp();
  const working = kind === 'Work' || kind === 'Duty';
  const rows = board.rows.filter(
    (r) =>
      r.plan === p.name &&
      r.enabled &&
      (mode === 'append'
        ? r.can_edit_projects
        : r.can_edit && (mode !== 'remove' || r.can_edit_projects)),
  );
  const selected = rows.filter((r) => chosen.includes(r.name));
  const projectOptions =
    mode === 'remove'
      ? Array.from(
          new Map(
            selected.flatMap((r) => r.projects).map((r) => [r.value, r]),
          ).values(),
        )
      : board.coverage;
  const needProjects =
    (add && working && assignment !== 'auto') ||
    mode === 'append' ||
    mode === 'remove';
  const needEvidence =
    (add && working) || copy || mode === 'append' || mode === 'sync';
  const dirty = useRef(false);
  const dismiss = () => {
    if (busy) return;
    if (dirty.current || report)
      modal.confirm({
        title: '放弃本次排班操作？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: close,
      });
    else close();
  };
  async function submit() {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail('');
    try {
      if (report) {
        const result = await confirm(report.token);
        message.success('已办理 ' + result.count + ' 个班次');
        done();
      } else {
        const result = await preview({
          action: mode,
          name: p.name,
          modified: p.modified,
          reason: reason.trim(),
          evidence: evidence.trim(),
          periods,
          kind,
          staff,
          projects,
          mode: assignment,
          dates: copy ? [board.start] : dates,
          selection: selected.map(({ name, modified }) => ({ name, modified })),
        });
        show(result);
      }
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  const valid =
    reason.trim() &&
    (!needEvidence || evidence.trim()) &&
    (!needProjects || projects.length) &&
    (create ? staff.length && (!add || dates.length) : selected.length);
  const warnings = report?.rows.filter((r) => r.issue).length || 0;
  const ready = report?.rows.filter((r) => !r.issue && !r.skip).length || 0;
  return (
    <Drawer
      open
      title={operations[mode]}
      size="min(880px,100vw)"
      onClose={dismiss}
      keyboard={!busy}
      closable={!busy}
      footer={
        <div className={s.between}>
          <Button disabled={busy} onClick={dismiss}>
            取消
          </Button>
          <Space>
            {report && (
              <Button
                disabled={busy}
                onClick={() => {
                  show(undefined);
                  fail('');
                }}
              >
                返回修改
              </Button>
            )}
            <Button
              type="primary"
              loading={busy}
              onClick={submit}
              disabled={report ? !report.can_confirm : !valid}
            >
              {report ? '确认办理' : '预览变更'}
            </Button>
          </Space>
        </div>
      }
    >
      <div
        className={s.stack}
        onChange={() => {
          dirty.current = true;
        }}
      >
        <Steps
          size="small"
          responsive={false}
          current={report ? 1 : 0}
          items={[{ title: '选择范围与规则' }, { title: '核对并确认' }]}
        />
        <div className={s.between}>
          <b>
            {p.label} · 第 {p.revision} 版
          </b>
          <span className={s.muted}>
            {p.starts_on} 至 {p.ends_on}
          </span>
        </div>
        {error && <Alert type="error" title={error} showIcon />}
        {report ? (
          <>
            <Alert
              showIcon
              type={report.can_confirm ? 'info' : 'warning'}
              title={
                '可办理 ' +
                ready +
                ' 个 · 冲突 ' +
                warnings +
                ' 个 · 无变化 ' +
                (report.rows.length - ready - warnings) +
                ' 个'
              }
              description={
                report.can_confirm
                  ? '确认前将再次检查权限、排班和预约。预览 5 分钟内有效。'
                  : warnings
                    ? '请处理冲突或缩小范围后重新预览，当前尚未写入。'
                    : '所选班次无需变更。'
              }
            />
            <ProTable<Report['rows'][number]>
              search={false}
              options={false}
              cardProps={false}
              size="small"
              toolBarRender={false}
              dataSource={report.rows}
              rowKey={(_, i) => String(i)}
              pagination={false}
              scroll={{ x: 620, y: 440 }}
              columns={[
                {
                  title: '人员 / 日期',
                  width: 122,
                  render: (_, r) => (
                    <>
                      {r.person}
                      <span className={s.sub}>{r.date}</span>
                    </>
                  ),
                },
                ...(!create
                  ? [
                      {
                        title: '原班次',
                        render: (_: unknown, r: Report['rows'][number]) => (
                          <Delta value={r.before} />
                        ),
                      },
                    ]
                  : []),
                {
                  title: '变更后',
                  render: (_, r) =>
                    r.skip ? (
                      '保持原状'
                    ) : mode === 'disable' ? (
                      '停用'
                    ) : (
                      <Delta value={r.after} />
                    ),
                },
                {
                  title: '核对结果',
                  width: 196,
                  render: (_, r) =>
                    r.issue ? (
                      <span className={s.bad}>{r.issue}</span>
                    ) : (
                      <>
                        <Tag color={r.skip ? 'default' : 'cyan'}>
                          {r.skip ? '跳过' : '可办理'}
                        </Tag>
                        {r.booked != null && (
                          <div>原时段可见预约 {r.booked} 条</div>
                        )}
                        {r.note && <span className={s.sub}>{r.note}</span>}
                      </>
                    ),
                },
              ]}
            />
          </>
        ) : (
          <>
            {create ? (
              <div className={s.box}>
                <h3>适用人员 · {staff.length} 人</h3>
                <Select
                  aria-label="适用治疗师"
                  mode="multiple"
                  maxTagCount="responsive"
                  options={p.staff}
                  value={staff}
                  placeholder="选择计划内治疗师"
                  showSearch={{ optionFilterProp: 'label' }}
                  onChange={select}
                  allowClear
                />
                {copy ? (
                  <Alert
                    type="info"
                    showIcon
                    title={'目标周 ' + board.start + ' 至 ' + board.end}
                    description="按计划复制上一周实际启用的上班和值班时段、人员及项目，不复制请假和调休。遇到冲突不会覆盖原班次。若目标周的班次已经开始，请切换至下一周再复制。"
                  />
                ) : (
                  <>
                    <div className={s.between}>
                      <h3>排班日期</h3>
                      <Button
                        size="small"
                        type="link"
                        onClick={() =>
                          pick(
                            Array.from({ length: 5 }, (_, i) =>
                              iso(dayjs(board.start).add(i, 'day')),
                            ).filter(
                              (d) =>
                                d >= today &&
                                d >= p.starts_on &&
                                d <= p.ends_on,
                            ),
                          )
                        }
                      >
                        工作日
                      </Button>
                    </div>
                    <div className={s.chips}>
                      {Array.from('一二三四五六日', (label, i) => {
                        const date = iso(dayjs(board.start).add(i, 'day'));
                        return (
                          <button
                            type="button"
                            key={date}
                            className={s.chip}
                            aria-pressed={dates.includes(date)}
                            disabled={
                              date < today ||
                              date < p.starts_on ||
                              date > p.ends_on
                            }
                            onClick={() =>
                              pick(
                                dates.includes(date)
                                  ? dates.filter((d) => d !== date)
                                  : [...dates, date],
                              )
                            }
                          >
                            周{label}
                            <b>{date.slice(5)}</b>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className={s.box}>
                {mode === 'sync' && (
                  <Alert
                    showIcon
                    type="info"
                    title="按当前计划核对时段和项目"
                    description="仅处理明确匹配的未来班次。替班、换班和无法唯一匹配的日期需单独核对。时段和项目都变化时先同步时段，再核对项目。"
                  />
                )}
                <h3>本周可调整的班次 · 已选 {selected.length} 个</h3>
                <ProTable<Slot>
                  rowKey="name"
                  search={false}
                  options={false}
                  toolBarRender={false}
                  tableAlertRender={false}
                  cardProps={false}
                  dataSource={rows}
                  rowSelection={{
                    selectedRowKeys: chosen,
                    onChange: (keys) => check(keys.map(String)),
                  }}
                  size="small"
                  pagination={false}
                  scroll={{ y: 215, x: 485 }}
                  columns={[
                    { title: '日期', dataIndex: 'work_date', width: 116 },
                    { title: '人员', dataIndex: 'person', width: 125 },
                    { title: '时段', width: 110, render: (_, r) => clock(r) },
                    {
                      title: '项目',
                      render: (_, r) =>
                        r.projects.map((x) => x.label).join('、') ||
                        title(r.work_kind),
                    },
                  ]}
                />
                <span className={s.muted}>
                  {mode === 'append'
                    ? '进行中的班次从确认后生效。'
                    : '已开始、已结束和停用班次不参与本次变更。'}
                </span>
              </div>
            )}
            {(add || mode === 'time') && (
              <div className={s.box}>
                <div className={s.between}>
                  <h3>班次时段</h3>
                  {add && (
                    <Select
                      style={{ width: 132 }}
                      aria-label="工作类型"
                      options={Object.entries(kinds).map(([value, label]) => ({
                        value,
                        label,
                      }))}
                      value={kind}
                      onChange={setKind}
                    />
                  )}
                </div>
                <Space wrap>
                  {[...p.templates, ...presets].map((t) =>
                    t.periods.length > 1 && !add ? null : (
                      <Button
                        size="small"
                        key={
                          (p.templates.includes(t) ? 'custom' : 'preset') +
                          t.label
                        }
                        type={
                          JSON.stringify(t.periods) ===
                            JSON.stringify(periods) && kind === t.kind
                            ? 'primary'
                            : 'default'
                        }
                        onClick={() => {
                          hours(t.periods);
                          setKind(t.kind);
                        }}
                      >
                        {t.label}
                      </Button>
                    ),
                  )}
                </Space>
                <Hours value={periods} change={hours} single={!add} />
                <span className={s.muted}>
                  仅限尚未开始的时段，单段不跨日且最长 12
                  小时。排班中的请假与调休不替代人事审批。
                </span>
              </div>
            )}
            {((add && working) || needProjects) && (
              <div className={s.box}>
                <h3>可安排项目</h3>
                {add && (
                  <Radio.Group
                    value={assignment}
                    onChange={(e) => {
                      setAssignment(e.target.value);
                      setProjects([]);
                    }}
                    options={[
                      { value: 'auto', label: '按人员授权' },
                      { value: 'only', label: '指定项目' },
                      { value: 'except', label: '排除项目' },
                    ]}
                  />
                )}
                {needProjects && (
                  <Select
                    aria-label="选择治疗项目"
                    mode="multiple"
                    showSearch={{ optionFilterProp: 'label' }}
                    value={projects}
                    onChange={setProjects}
                    options={projectOptions}
                    placeholder={
                      assignment === 'except'
                        ? '选择要排除的项目'
                        : '选择治疗项目'
                    }
                    allowClear
                  />
                )}
                {add && (
                  <span className={s.muted}>
                    按人员项目对照和岗位核对，每个工作班次最多 20
                    项。未设置限制的人员可能匹配本科室全部项目，请在预览时逐人确认。
                  </span>
                )}
              </div>
            )}
            <div className={s.box}>
              {needEvidence && (
                <>
                  <b>资质核验依据</b>
                  <Input
                    aria-label="资质核验依据"
                    value={evidence}
                    maxLength={140}
                    onChange={(e) => verify(e.target.value)}
                    placeholder="请输入本次核验的实际依据"
                  />
                </>
              )}
              <b>办理原因</b>
              <Input.TextArea
                value={reason}
                maxLength={1000}
                onChange={(e) => note(e.target.value)}
                placeholder="请填写本次排班或变更原因"
                autoSize={{ minRows: 2, maxRows: 4 }}
              />
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
