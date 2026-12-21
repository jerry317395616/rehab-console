import {
  AimOutlined,
  AuditOutlined,
  CalendarOutlined,
  FieldTimeOutlined,
  HistoryOutlined,
  MedicineBoxOutlined,
  ReloadOutlined,
  SortAscendingOutlined,
  SortDescendingOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Alert, Button, Empty, Input, Segmented, Space, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import { ClinicalDrawer } from './ClinicalSurface';
import ui from './CourseJourney.module.css';
import { booking, events, planState } from './PlanControl';
import { type Bound, decisions, stages } from './pathway';
import type { Context } from './service';

const categories = {
  course: '疗程',
  assessment: '评估',
  goal: '目标',
  plan: '方案',
  treatment: '治疗',
};
const actions: Record<string, string> = {
  ...events,
  ...stages,
  Opened: '建立疗程',
  Closed: '疗程结案',
  Summary: '小结归档',
  Followup: '建立随访计划',
  Evaluated: '评价目标',
  Order: '创建医嘱',
  Assignment: '责任分派',
  Booking: '预约时段',
  Session: '治疗执行',
};
const caution: Record<string, string> = {
  tasks: '预约',
  sessions: '治疗记录',
  assignments: '责任分派',
  goal: '目标评价',
};
const icons = {
  course: CalendarOutlined,
  assessment: AuditOutlined,
  goal: AimOutlined,
  plan: FieldTimeOutlined,
  treatment: MedicineBoxOutlined,
};
type Event = {
  group: keyof typeof categories;
  action: string;
  title: string;
  at: string;
  ref: string;
  actor?: string;
  status?: string;
  percent?: number;
  outcome?: string;
  revision?: number;
  score?: number;
  order?: string;
  ends?: string;
  stop?: string;
  sessions?: number;
  assessment?: string;
};
type Story = Bound & {
  episode: string;
  now: string;
  events: Event[];
  limited: string[];
};
type Props = {
  bound: Bound;
  episode: { name: string; title: string; status: string };
  context?: Context;
  onAssess?: (name: string) => void;
};
function eventLabel(e: Event) {
  if (e.group === 'goal' && e.action === 'Created') return '制定目标';
  return actions[e.action] || e.action;
}
function status(e: Event) {
  if (e.stop === 'Stopped') return '已停止';
  if (e.stop === 'Scheduled') return '已安排停嘱';
  if (e.status)
    return e.action === 'Booking'
      ? booking[e.status] || e.status
      : planState(e.status);
  if (e.outcome) return decisions[e.outcome] || e.outcome;
  return '';
}
function Feed({
  episode,
  bound: { key, patient },
  context,
  onAssess,
  close,
}: Props & { close: () => void }) {
  const [story, load] = useState<Story>();
  const [error, fail] = useState('');
  const [revision, refresh] = useState(0);
  const [filter, select] = useState('all');
  const [text, search] = useState('');
  const [desc, sort] = useState(true);
  const [size, limit] = useState(40);
  const name = episode.name;
  useEffect(() => {
    let active = true;
    load(undefined);
    fail('');
    get<Story>('course_journey', 'timeline', { patient, key, episode: name })
      .then((v) => {
        if (!active) return;
        if (
          v?.patient !== patient ||
          v.key !== key ||
          v.episode !== name ||
          !Array.isArray(v.events)
        ) {
          fail('患者、就诊或疗程不一致，请关闭后重新选择。');
          return;
        }
        load(v);
      })
      .catch((e) => {
        if (active) fail(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [patient, key, name, revision]);
  const found = (story?.events || []).filter(
    (e) =>
      (filter === 'all' || filter === e.group) &&
      [
        eventLabel(e),
        e.at,
        e.title,
        e.ref,
        e.order,
        e.actor,
        e.assessment,
        status(e),
      ]
        .join(' ')
        .toLowerCase()
        .includes(text.trim().toLowerCase()),
  );
  if (!desc) found.reverse();
  const retry = (
    <Button
      icon={<ReloadOutlined aria-hidden />}
      loading={!story && !error}
      onClick={() => refresh((r) => r + 1)}
    >
      刷新时间轴
    </Button>
  );
  return (
    <ClinicalDrawer
      kind="trace"
      visit={context?.visit.row}
      title="康复疗程时间轴"
      size="min(840px, 100vw)"
      open
      onClose={close}
      extra={retry}
    >
      <div className={ui.head}>
        <div className={ui.bar}>
          <Space wrap>
            <strong>{episode.title}</strong>
            <Tag color={episode.status === 'Active' ? 'processing' : 'default'}>
              {episode.status === 'Active' ? '进行中' : '已结束'}
            </Tag>
          </Space>
          <span className={ui.hint}>疗程 {name}</span>
        </div>
        <div className={ui.bar}>
          <Segmented
            value={filter}
            options={[
              { value: 'all', label: '全部' },
              ...Object.entries(categories).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
            onChange={(v) => {
              select(v);
              limit(40);
            }}
          />
          <Space.Compact>
            <Input
              allowClear
              value={text}
              placeholder="项目、单号或日期"
              aria-label="搜索疗程事件"
              onChange={(e) => {
                search(e.target.value);
                limit(40);
              }}
            />
            <Button
              icon={
                desc ? (
                  <SortDescendingOutlined aria-hidden />
                ) : (
                  <SortAscendingOutlined aria-hidden />
                )
              }
              onClick={() => sort(!desc)}
            >
              {desc ? '最新在前' : '最早在前'}
            </Button>
          </Space.Compact>
        </div>
      </div>
      {error ? (
        <Alert
          type="error"
          showIcon
          title="暂时无法加载时间轴"
          description={error}
        />
      ) : !story ? (
        <Spin />
      ) : (
        <>
          <div className={ui.caption}>
            可见 {found.length} 条 ·
            仅展示本疗程已授权资料。预约按预约时段排列，执行以已提交治疗记录为准。
          </div>
          {!!story.limited.length && (
            <Alert
              type="warning"
              showIcon
              title={
                story.limited.map((v) => caution[v]).join('、') +
                '未能完整读取，请核对授权及来源。'
              }
            />
          )}
          {!found.length && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="没有匹配的可见记录"
            />
          )}
          <ol className={ui.feed} key={desc ? 'desc' : 'asc'}>
            {found.slice(0, size).map((e, i) => {
              const Icon = icons[e.group];
              const day = e.at?.slice(0, 10);
              const previous = found[i - 1]?.at?.slice(0, 10);
              const report = e.group === 'assessment' ? e.ref : e.assessment;
              return (
                <li
                  key={[e.ref, e.action, e.at, i].join(':')}
                  data-group={e.group}
                >
                  {(i === 0 || day !== previous) && (
                    <h4>{day || '日期待核对'}</h4>
                  )}
                  <article>
                    <time>{e.at?.slice(11, 16) || '—'}</time>
                    <span className={ui.dot}>
                      <Icon />
                    </span>
                    <ProCard size="small" variant="outlined">
                      <div className={ui.bar}>
                        <Space wrap size={6}>
                          <b>{eventLabel(e)}</b>
                          {!!e.revision && <Tag>第 {e.revision} 版</Tag>}
                          {status(e) && <Tag>{status(e)}</Tag>}
                          {e.score != null && (
                            <Tag color="cyan">{e.score} 分</Tag>
                          )}
                          {e.percent != null && (
                            <span>数值进度 {e.percent}%</span>
                          )}
                        </Space>
                        {report && onAssess && (
                          <Button
                            type="link"
                            size="small"
                            onClick={() => {
                              close();
                              onAssess(report);
                            }}
                          >
                            查看评估结果
                          </Button>
                        )}
                      </div>
                      <div>
                        {e.title}
                        {e.sessions != null && ` · 计划 ${e.sessions} 次`}
                        {e.ends &&
                          ' · ' +
                            e.at.slice(11, 16) +
                            ' 至 ' +
                            e.ends.slice(
                              day === e.ends.slice(0, 10) ? 11 : 0,
                              16,
                            )}
                      </div>
                      <div className={ui.hint}>
                        {[
                          e.ref,
                          e.order && `医嘱 ${e.order}`,
                          e.actor,
                          e.assessment && `依据 ${e.assessment}`,
                        ]
                          .filter(Boolean)
                          .join('　·　')}
                      </div>
                    </ProCard>
                  </article>
                </li>
              );
            })}
          </ol>
          {found.length > size && (
            <Button block onClick={() => limit((s) => s + 40)}>
              加载更多（剩余 {found.length - size} 条）
            </Button>
          )}
        </>
      )}
    </ClinicalDrawer>
  );
}

export default function CourseJourney(props: Props) {
  const [open, show] = useState(false);
  return (
    <>
      <Button icon={<HistoryOutlined aria-hidden />} onClick={() => show(true)}>
        疗程时间轴
      </Button>
      {open && (
        <Feed
          key={[props.bound.patient, props.bound.key, props.episode.name].join(
            ':',
          )}
          {...props}
          close={() => show(false)}
        />
      )}
    </>
  );
}
