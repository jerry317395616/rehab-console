import { ReloadOutlined } from '@ant-design/icons';
import { ProCard, ProTable } from '@ant-design/pro-components';
import { Alert, Button, Progress, Space, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import { Details } from './PathwayFollowThrough';
import { planState } from './PlanControl';
import ui from './ProgressPanel.module.css';
import type * as P from './pathway';
import type { Choice } from './service';

type Counts = {
  planned: number;
  completed: number;
  reserved: number;
  remaining: number;
  booked: number;
};
type Row = {
  line: number;
  project: string;
  sessions: number;
  ends_on: string;
  order?: string;
  status?: string;
  stop?: string;
  stage?: string;
  state:
    | 'tracked'
    | 'unlinked'
    | 'restricted'
    | 'different'
    | 'shared'
    | 'inactive'
    | 'incomplete';
  progress?: Counts;
  booked?: number;
};
type View = P.Bound & {
  episode: string;
  name: string;
  modified: string;
  now: string;
  rows: Row[];
};
const status: Record<string, string> = {
  Scheduled: '已预约',
  Accepted: '已接单',
  Completed: '已完成',
  Reserved: '次数已占用',
  Running: '执行中',
  Ended: '待提交',
  Interrupted: '已中断',
  'Awaiting Assignment': '待分派',
  'Awaiting Booking': '待预约',
};
const notice: Record<string, string> = {
  unlinked: '尚未关联医嘱',
  restricted: '无权查看或来源不符',
  shared: '多个项目共用医嘱',
  different: '医嘱与项目次数不一致',
  incomplete: '预约或治疗记录不完整，请核对读取权限',
};
const finished = (r: Row) =>
  r.state === 'unlinked' ? 0 : r.progress?.completed;
const booked = (r: Row) =>
  r.state === 'unlinked' ? 0 : (r.progress?.booked ?? r.booked);
function total(rows: Row[], read: (r: Row) => number | undefined) {
  return rows.some((r) => read(r) == null)
    ? undefined
    : rows.reduce((v, r) => v + (read(r) ?? 0), 0);
}
export default function PlanProgress({
  actions,
  plan,
  projects,
}: {
  actions: P.Actions;
  plan: P.Plan;
  projects: Choice[];
}) {
  const { patient, key } = actions.bound;
  const episode = actions.data.focus;
  const { name, modified } = plan;
  const [open, toggle] = useState(false);
  const [view, load] = useState<View>();
  const [error, fail] = useState('');
  const [selected, select] = useState<string>();
  const [version, refresh] = useState(0);
  useEffect(() => {
    if (!open || !episode) return;
    let active = true;
    load(undefined);
    fail('');
    select(undefined);
    get<View>('plan_progress', 'view', {
      patient,
      key,
      name,
      episode,
      modified,
    })
      .then((v) => {
        if (!active) return;
        if (
          v.patient !== patient ||
          v.key !== key ||
          v.episode !== episode ||
          v.name !== name ||
          v.modified !== modified ||
          !Array.isArray(v.rows)
        )
          throw Error();
        load(v);
      })
      .catch((e) => {
        if (active) fail(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [patient, key, episode, name, modified, open, version]);
  if (
    !episode ||
    !['Effective', 'Suspended', 'Exited', 'Completed', 'Superseded'].includes(
      plan.status,
    )
  )
    return null;
  const rows = view?.rows || [];
  const complete = total(rows, finished);
  const scheduled = total(rows, booked);
  const planned = total(rows, (r) => r.sessions) || 0;
  const partial = complete === undefined || scheduled === undefined;
  const issued = new Set(
    rows
      .filter((r) => r.order && r.status === 'Authorized')
      .map((r) => r.order),
  ).size;
  const detail = rows.find((r) => r.order === selected);
  return (
    <div>
      <div className={ui.header}>
        <Button
          type="default"
          aria-expanded={open}
          onClick={() => toggle((v) => !v)}
        >
          {open ? '收起执行进度' : '查看执行进度'}
        </Button>
        {open && (
          <Space>
            <small className={ui.muted}>{view?.now.slice(0, 16)}</small>
            <Button
              type="text"
              size="small"
              icon={<ReloadOutlined aria-hidden />}
              onClick={() => refresh((n) => n + 1)}
            >
              刷新进度
            </Button>
          </Space>
        )}
      </div>
      {open && (
        <ProCard size="small" variant="outlined" className={ui.track}>
          {error ? (
            <Alert
              showIcon
              type="warning"
              title={error}
              description="请刷新治疗方案，核对当前版本和读取权限。"
            />
          ) : !view ? (
            <Spin />
          ) : (
            <>
              <div className={ui.stats}>
                <span>
                  计划次数<b>{planned}</b>
                </span>
                <span>
                  可见已下达医嘱<b>{issued} 条</b>
                </span>
                <span>
                  已预约未完成<b>{scheduled ?? '—'}</b>
                </span>
                <span>
                  已执行<b>{complete ?? '—'}</b>
                </span>
                <span>
                  剩余未执行
                  <b>{complete === undefined ? '—' : planned - complete}</b>
                </span>
              </div>
              {complete !== undefined && planned > 0 && (
                <Progress
                  percent={Math.floor((complete * 100) / planned)}
                  strokeColor="#148477"
                  format={(n) => `${n}%`}
                />
              )}
              <div className={ui.muted}>
                仅统计本版本关联的医嘱。剩余未执行含已预约未完成次数，实际可约次数请到治疗预约核对。
              </div>
              {partial && (
                <Alert
                  type="warning"
                  showIcon
                  title="部分次数待核对"
                  description="共享医嘱、次数不一致、未生效或记录不完整时，相应合计用「—」表示。请逐项查看原因。"
                />
              )}
              <ProTable<Row>
                size="small"
                search={false}
                options={false}
                toolBarRender={false}
                rowKey="line"
                pagination={false}
                scroll={{ x: 620, y: 320 }}
                dataSource={rows}
                columns={[
                  {
                    title: '治疗项目 / 医嘱',
                    width: 200,
                    render: (_, r) => (
                      <div className={ui.project}>
                        <b>
                          {r.line}.{' '}
                          {projects.find((p) => p.value === r.project)?.label ||
                            r.project}
                        </b>
                        <small>{r.order || notice[r.state]}</small>
                      </div>
                    ),
                  },
                  {
                    title: '执行状态',
                    width: 158,
                    render: (_, r) => (
                      <>
                        <Tag
                          color={
                            r.stop
                              ? 'orange'
                              : r.stage === 'Completed'
                                ? 'success'
                                : 'default'
                          }
                        >
                          {r.stop === 'Stopped'
                            ? '已停嘱'
                            : r.stop === 'Scheduled'
                              ? '已安排停嘱'
                              : status[r.stage || ''] ||
                                planState(r.status || '') ||
                                '待核对'}
                        </Tag>
                        {r.order && notice[r.state] && (
                          <div className={ui.warn}>
                            {r.state === 'incomplete' && r.booked != null
                              ? '预约可见，治疗记录待核对'
                              : notice[r.state]}
                          </div>
                        )}
                        {r.ends_on < view.now.slice(0, 10) &&
                          (finished(r) ?? r.sessions) < r.sessions && (
                            <div className={ui.warn}>到期未完成</div>
                          )}
                      </>
                    ),
                  },
                  {
                    title: '计划',
                    width: 54,
                    align: 'center',
                    dataIndex: 'sessions',
                  },
                  {
                    title: '预约中',
                    width: 66,
                    align: 'center',
                    render: (_, r) => booked(r) ?? '—',
                  },
                  {
                    title: '已执行',
                    width: 66,
                    align: 'center',
                    render: (_, r) => finished(r) ?? '—',
                  },
                  {
                    title: '剩余',
                    width: 54,
                    align: 'center',
                    render: (_, r) => {
                      const n = finished(r);
                      return n == null ? '—' : r.sessions - n;
                    },
                  },
                  {
                    title: '跟踪',
                    width: 64,
                    fixed: 'right',
                    render: (_, r) =>
                      r.order ? (
                        <Button
                          size="small"
                          type="link"
                          onClick={() =>
                            select(selected === r.order ? undefined : r.order)
                          }
                        >
                          {selected === r.order ? '收起' : '明细'}
                        </Button>
                      ) : (
                        '—'
                      ),
                  },
                ]}
              />
              {selected && detail && (
                <div className={ui.trace}>
                  <b>医嘱 {selected}</b>
                  <Details
                    actions={actions}
                    key={selected}
                    row={{ name: selected }}
                  />
                </div>
              )}
            </>
          )}
        </ProCard>
      )}
    </div>
  );
}
