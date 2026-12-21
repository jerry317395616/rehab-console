import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  InfoCircleOutlined,
  LineChartOutlined,
  ScheduleOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Alert, Button, Empty, Input, Pagination, Skeleton, Tag } from 'antd';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import css from './department.module.css';
import {
  type Contact,
  type DepartmentReport,
  type OnDispatch,
  type Orders,
  type Outcomes,
  ratio,
  validReport,
  type WindowFilter,
  type Work,
} from './departmentModel';
import { Results as OrderQueue } from './OrderQuality';
import { rules, type Signal } from './qualityModel';
import { useRead } from './useRead';

type Props = { filter: WindowFilter; zone: string; onDispatch?: OnDispatch };
const labels = {
  restricted: '权限受限',
  limit: '超出查询范围',
  unverified: '来源待核对',
};
const reasons = {
  restricted: '请联系管理员核对专项授权及来源记录的读取权限。',
  limit: '记录较多，请缩短统计周期或在原业务列表分项核对。',
  unverified: '来源状态或关联记录无法核实，请在原工作站核对后刷新。',
};
function Notice({
  state,
  extra,
}: {
  state: keyof typeof labels;
  extra: string;
}) {
  return (
    <Alert
      showIcon
      type="info"
      title={labels[state]}
      description={extra + ' ' + reasons[state]}
    />
  );
}
function Missing({ text }: { text: string }) {
  return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={text} />;
}
function Rows<T>({
  items,
  render,
}: {
  items: T[];
  render: (x: T) => ReactNode;
}) {
  const [page, set] = useState(1);
  return (
    <>
      {items.slice((page - 1) * 6, page * 6).map(render)}
      {items.length > 6 && (
        <Pagination
          size="small"
          current={page}
          pageSize={6}
          total={items.length}
          onChange={set}
          showSizeChanger={false}
        />
      )}
    </>
  );
}
function Bar({ count, total }: { count: number; total: number }) {
  return (
    <div className={css.bar} aria-hidden>
      <span style={{ width: (total ? (100 * count) / total : 0) + '%' }} />
    </div>
  );
}
function OrdersPanel({
  data,
  drill,
}: {
  data: Orders;
  drill?: (s: Signal) => void;
}) {
  return (
    <>
      <div className={css.note}>
        已完成 {data.completed} / 计划 {data.planned} 次 · 已占用未完成{' '}
        {data.reserved} 次 · 纳入 {data.orders} 条 · 排除 {data.excluded} 条
      </div>
      {data.projects.length > 0 ? (
        <Rows
          items={data.projects}
          render={(p) => (
            <div key={p.project} className={css.item}>
              <div className={css.line}>
                <strong>{p.project}</strong>
                <b>{ratio(p.completed, p.planned)}</b>
              </div>
              <Bar count={p.completed} total={p.planned} />
              <small>
                {p.orders} 条医嘱 · 完成 {p.completed} / {p.planned} 次 · 占用{' '}
                {p.reserved} 次
              </small>
            </div>
          )}
        />
      ) : (
        <Missing text="暂无符合条件的已下达医嘱" />
      )}
      <h4 tabIndex={-1}>
        医嘱异常与待办{' '}
        <Tag color={data.flagged ? 'orange' : 'default'}>{data.flagged} 条</Tag>
      </h4>
      {data.signals.length ? (
        <>
          <p>按医嘱去重，一条医嘱可有多个提示。</p>
          {data.signals.map((s) => (
            <div key={s.code} className={css.issue}>
              <div>
                <strong>
                  {rules[s.code][0]} · {s.count} 条
                </strong>
                <p>{rules[s.code][1]}</p>
              </div>
              {drill && (
                <Button
                  size="small"
                  type="link"
                  aria-label={'核对' + rules[s.code][0]}
                  onClick={() => drill(s.code)}
                >
                  核对 <ArrowRightOutlined aria-hidden />
                </Button>
              )}
            </div>
          ))}
        </>
      ) : (
        <p>当前可见范围内没有医嘱异常或待办。</p>
      )}
    </>
  );
}
function People({ data }: { data: Work }) {
  const [term, set] = useState('');
  if (!data.workers.length) return <Missing text="暂无已结束的治疗执行" />;
  const rows = data.workers.filter((w) => w.label.includes(term.trim()));
  return (
    <>
      <div className={css.line}>
        <span>
          治疗 {data.patients} 人 · 共 {data.executions} 次 · {data.minutes}{' '}
          分钟
        </span>
        <Input
          placeholder="搜索治疗师"
          aria-label="搜索治疗师"
          allowClear
          value={term}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      {rows.length ? (
        <Rows
          key={term}
          items={rows}
          render={(w) => (
            <div key={data.workers.indexOf(w)} className={css.item}>
              <div className={css.line}>
                <strong>{w.label}</strong>
                <b>
                  {w.executions} 次 · {w.minutes} 分钟
                </b>
              </div>
              <Bar count={w.executions} total={data.executions} />
              <small>
                {w.patients} 位患者 · 门诊 {w.outpatient} 次 · 住院{' '}
                {w.inpatient} 次 · 占治疗次数{' '}
                {ratio(w.executions, data.executions)}
              </small>
            </div>
          )}
        />
      ) : (
        <Missing text="没有匹配的治疗师" />
      )}
      <p>
        按实际结束日归入原执行人，时长为执行起止时间差之和。同一患者跨治疗师分别计数。姓名不可见的执行合并显示。这里不计算绩效分摊。
      </p>
    </>
  );
}
const comparable = (d: Outcomes) => d.improved + d.same + d.declined;
function Scores({ data }: { data: Outcomes }) {
  const n = comparable(data);
  return (
    <>
      <div className={css.note}>
        可判断方向 {n} 份 · 计分方向未定 {data.unknown} 份 · 无可比初评{' '}
        {data.unmatched} 份
      </div>
      {data.scales.length ? (
        <Rows
          items={data.scales}
          render={(s) => (
            <div key={s.title + s.version} className={css.item}>
              <div className={css.line}>
                <strong>{s.title}</strong>
                <Tag>版本 {s.version}</Tag>
              </div>
              <div className={css.distribution}>
                <span>
                  改善 <b>{s.improved}</b>
                </span>
                <span>
                  持平 <b>{s.same}</b>
                </span>
                <span>
                  变差 <b>{s.declined}</b>
                </span>
                <span>
                  方向未定 <b>{s.unknown}</b>
                </span>
              </div>
            </div>
          )}
        />
      ) : (
        <Missing text="暂无可配对的初评和终评" />
      )}
      <p>
        按期间终评份数统计，配对同一患者、就诊及疗程内更早的最近可比初评。按量表版本和作答范围核对，时间冲突的记录不配对。分值变化供医师核对，不能据此判定临床疗效。
      </p>
    </>
  );
}
const due = (c: Contact) => c.completed + c.pending + c.failed;
function Contacts({ data }: { data: DepartmentReport }) {
  return (
    <>
      {(['outpatient', 'inpatient'] as const).map((k) => {
        const item = data[k],
          name = k === 'outpatient' ? '门诊结案随访' : '住院出院随访';
        return (
          <div key={k} className={css.item}>
            <strong>{name}</strong>
            {item.state === 'ok' ? (
              <>
                <div className={css.line}>
                  <span>
                    成功联系 {item.data.completed} / 应随访 {due(item.data)} 次
                  </span>
                  <b>{ratio(item.data.completed, due(item.data))}</b>
                </div>
                <Bar count={item.data.completed} total={due(item.data)} />
                <small>
                  待联系 {item.data.pending} 次 · 其中逾期 {item.data.overdue}{' '}
                  次 · 未完成关闭 {item.data.failed} 次
                </small>
              </>
            ) : (
              <Notice
                state={item.state}
                extra={
                  k === 'outpatient'
                    ? '需要原门诊接诊和患者资料读取权限。'
                    : '需要原出院记录及随访任务读取权限。'
                }
              />
            )}
          </div>
        );
      })}
      <p>
        按当前计划联系日统计。分母为期间已成功、待联系和未完成关闭的节点。未接通后补访不重复计数，已取消、已替代及尚未启用的节点不纳入。仅统计可见来源。
      </p>
    </>
  );
}
function presentation(r: DepartmentReport) {
  const {
    orders: o,
    workload: w,
    outcomes: s,
    outpatient: a,
    inpatient: b,
  } = r;
  const contacts = [a, b].flatMap((c) => (c.state === 'ok' ? [c.data] : []));
  const amount = contacts.reduce((n, c) => n + due(c), 0),
    done = contacts.reduce((n, c) => n + c.completed, 0);
  const overdue = contacts.reduce((n, c) => n + c.overdue, 0);
  return [
    {
      title: '医嘱执行率',
      icon: <ScheduleOutlined />,
      value: o.state === 'ok' ? ratio(o.data.completed, o.data.planned) : '—',
      detail:
        o.state === 'ok'
          ? o.data.completed + ' / ' + o.data.planned + ' 次'
          : labels[o.state],
      warning:
        o.state === 'ok' && o.data.flagged
          ? o.data.flagged + ' 条医嘱待核对'
          : '',
    },
    {
      title: '治疗师工作量',
      icon: <TeamOutlined />,
      value: w.state === 'ok' ? w.data.executions + ' 次' : '—',
      detail: w.state === 'ok' ? w.data.minutes + ' 分钟' : labels[w.state],
      warning: '',
    },
    {
      title: '量表改善占比',
      icon: <LineChartOutlined />,
      value:
        s.state === 'ok' ? ratio(s.data.improved, comparable(s.data)) : '—',
      detail:
        s.state === 'ok'
          ? s.data.improved + ' / ' + comparable(s.data) + ' 份'
          : labels[s.state],
      warning:
        s.state === 'ok' && s.data.declined
          ? s.data.declined + ' 份终评分值变化待核对'
          : '',
    },
    {
      title: '随访完成率',
      icon: <CheckCircleOutlined />,
      value: contacts.length === 2 ? ratio(done, amount) : '—',
      detail:
        contacts.length === 2
          ? done + ' / ' + amount + ' 次'
          : contacts.length
            ? '仅部分来源可见'
            : '来源不可用',
      warning: overdue ? overdue + ' 次随访逾期待处理' : '',
    },
  ];
}
function Content({
  data,
  filter,
  onDispatch,
}: { data: DepartmentReport } & Omit<Props, 'zone'>) {
  const [tab, choose] = useState(0);
  const [signal, inspect] = useState<Signal>();
  const detail = useRef<HTMLDivElement>(null);
  function showWarning(index: number) {
    choose(index);
    requestAnimationFrame(() => {
      const block = detail.current;
      if (!block) return;
      const target = block.querySelector('h4') ?? block;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    });
  }
  const scope = useMemo(() => ({ ...filter, project: '' }), [filter]);
  const items = presentation(data);
  const { orders, workload, outcomes } = data;
  if (signal && onDispatch)
    return (
      <>
        <div className={css.line}>
          <Button
            icon={<ArrowLeftOutlined />}
            onClick={() => inspect(undefined)}
          >
            返回科室质控
          </Button>
          <strong>
            {data.department} · {rules[signal][0]}
          </strong>
        </div>
        <OrderQueue
          filter={scope}
          initialSignal={signal}
          onDispatch={onDispatch}
        />
      </>
    );
  return (
    <section className={css.board} aria-label="科室质控指标">
      <div className={css.line}>
        <strong>
          {data.company} · {data.department}
        </strong>
        <span>
          <CalendarOutlined /> {data.start} 至 {data.end}
        </span>
      </div>
      <div className={css.tiles}>
        {items.map((item, i) => (
          <button
            type="button"
            key={item.title}
            aria-pressed={i === tab}
            onClick={() => choose(i)}
          >
            <span>
              {item.icon} {item.title}
            </span>
            <strong>{item.value}</strong>
            <small>{item.detail}</small>
          </button>
        ))}
      </div>
      {items.some((x) => x.warning) && (
        <div className={css.flags}>
          {items.map(
            (item, i) =>
              item.warning && (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => showWarning(i)}
                >
                  <ExclamationCircleOutlined /> {item.warning}{' '}
                  <ArrowRightOutlined />
                </button>
              ),
          )}
        </div>
      )}
      <div ref={detail} tabIndex={-1}>
        <ProCard
          size="small"
          variant="outlined"
          title={
            [
              '医嘱执行与异常',
              '治疗师实际工作量',
              '初评与终评对照',
              '随访节点完成情况',
            ][tab]
          }
        >
          {tab === 0 &&
            (orders.state === 'ok' ? (
              <OrdersPanel
                data={orders.data}
                drill={onDispatch ? inspect : undefined}
              />
            ) : (
              <Notice state={orders.state} extra="请核对医嘱质控与分派权限。" />
            ))}
          {tab === 1 &&
            (workload.state === 'ok' ? (
              <People data={workload.data} />
            ) : (
              <Notice
                state={workload.state}
                extra="个人工作量需绩效审核专项授权和原执行记录读取权限。"
              />
            ))}
          {tab === 2 &&
            (outcomes.state === 'ok' ? (
              <Scores data={outcomes.data} />
            ) : (
              <Notice
                state={outcomes.state}
                extra="请核对评估报告及疗程读取权限。"
              />
            ))}
          {tab === 3 && <Contacts data={data} />}
        </ProCard>
      </div>
      <details>
        <summary>
          <InfoCircleOutlined /> 统计口径与处理建议
        </summary>
        <p>
          仅统计本人授权范围。医嘱按有效期与区间有交集的已下达医嘱，累计完成次数除以计划次数。含跨期累计，不等于期间实际治疗次数。已停止、数据异常或未核实的医嘱不参与计算。占用中的预约不算完成。
        </p>
        <p>
          医嘱提示可进入对应队列核对。量表变化由有权医师回到医生工作站查看原评估，随访逾期由负责人在门诊或出院随访待办中办理。本页不变更业务状态。缺少分母或来源不完整时不显示比例。
        </p>
      </details>
      <small>
        更新于 {data.as_of} · {data.timezone}
      </small>
    </section>
  );
}
export default function DepartmentBoard({ filter, zone, onDispatch }: Props) {
  const { state, retry } = useRead<DepartmentReport>(
    'department_quality.get_board',
    filter,
  );
  if (state === 'loading') return <Skeleton active />;
  if (state === 'expired') return null;
  if (typeof state !== 'object' || !validReport(state, filter, zone))
    return (
      <Alert
        type="warning"
        showIcon
        title={
          state === 'denied'
            ? '当前账号无权查看该科室质控数据'
            : '暂时无法核对科室质控数据'
        }
        description="请核对机构、科室及授权范围后重试。"
        action={<Button onClick={retry}>重试质控查询</Button>}
      />
    );
  return <Content data={state} filter={filter} onDispatch={onDispatch} />;
}
