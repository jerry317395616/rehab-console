import {
  HistoryOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons';
import { ProCard, ProForm, ProFormTextArea } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Collapse,
  Modal,
  Space,
  Spin,
  Tag,
  Timeline,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import styles from './PlanControl.module.css';
import type * as P from './pathway';
import { states } from './service';

const events: Record<string, string> = {
  Created: '创建方案',
  Saved: '保存草稿',
  Submitted: '送审',
  'Review Approved': '复核生效',
  'Review Returned': '退回修改',
  Superseded: '版本替代',
  'Plan Paused': '暂停方案',
  'Plan Resumed': '恢复方案',
  'Plan Completed': '完成方案',
  'Plan Terminated': '终止方案',
  'Plan Order Linked': '关联医嘱',
};
export const planState = (v: string) =>
  (
    ({
      Suspended: '已暂停',
      Exited: '已终止',
      Superseded: '历史版本',
      Completed: '已完成',
    }) as Record<string, string>
  )[v] ||
  states[v] ||
  v;
const actions = {
  pause: '暂停方案',
  resume: '恢复方案',
  complete: '完成方案',
  terminate: '终止方案',
};
type Action = keyof typeof actions;
const booking: Record<string, string> = {
  Scheduled: '已预约',
  Accepted: '已接单',
  'In Progress': '执行中',
  Completed: '已完成',
  Cancelled: '已取消',
  Interrupted: '已中断',
  Missed: '未到诊',
};
type Impact = {
  token: string;
  orders: {
    name?: string;
    restricted?: boolean;
    status?: string;
    stop_state?: string;
    tasks?:
      | { name: string; starts: string; ends: string; status: string }[]
      | null;
  }[];
};
type Props = {
  ctx: P.Actions;
  plan: P.Plan;
  disabled: boolean;
  revising: boolean;
};

export function History({ plan }: { plan: P.Plan }) {
  if (!plan.history?.length) return null;
  return (
    <Collapse
      ghost
      size="small"
      items={[
        {
          key: 'history',
          label: (
            <Space>
              <HistoryOutlined />
              变更记录（{plan.history.length}）
            </Space>
          ),
          children: (
            <Timeline
              className={styles.timeline}
              items={plan.history.map((e) => ({
                content: (
                  <>
                    <strong>{events[e.action] || e.action}</strong>　
                    {e.at.slice(0, 16)} · {e.actor}
                    {e.note && <p>{e.note}</p>}
                  </>
                ),
              }))}
            />
          ),
        },
      ]}
    />
  );
}

function Confirm({
  plan,
  ctx,
  action,
  close,
}: {
  plan: P.Plan;
  ctx: P.Actions;
  action: Action;
  close: () => void;
}) {
  const { message } = App.useApp();
  const [impact, setImpact] = useState<Impact>();
  const [error, fail] = useState('');
  const [version, refresh] = useState(0);
  const [ack, check] = useState(false);
  const [posting, lock] = useState(false);
  const saving = useRef(false);
  const request = useRef<{ fingerprint: string; id: string } | undefined>(
    undefined,
  );
  const { patient, key } = ctx.bound;
  const episode = ctx.data.focus;
  useEffect(() => {
    let current = true;
    setImpact(undefined);
    fail('');
    check(false);
    get<Impact>('plan_execution', 'preview', {
      patient,
      key,
      episode,
      name: plan.name,
      modified: plan.modified,
      action,
    })
      .then((v) => {
        if (current) setImpact(v);
      })
      .catch((e) => {
        if (current) fail(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [patient, key, episode, plan.name, plan.modified, action, version]);
  const stop = ['terminate', 'complete'].includes(action);
  // Multiple project lines may explicitly reuse the same order.
  const orders = new Map(
    impact?.orders.map(
      (o) => [o.restricted ? 'restricted' : 'order:' + o.name, o] as const,
    ),
  );
  return (
    <Modal
      open
      title={actions[action]}
      width={680}
      footer={null}
      mask={{ closable: false }}
      keyboard={!posting}
      closable={!posting}
      onCancel={close}
      styles={{ body: { maxHeight: '74dvh', overflow: 'auto' } }}
    >
      <ProForm<{ note: string }>
        submitter={false}
        disabled={posting}
        onFinish={async ({ note }) => {
          if (!impact || !ack || saving.current) return false;
          const body = {
            patient,
            key,
            episode,
            action,
            name: plan.name,
            modified: plan.modified,
            token: impact.token,
            note: note.trim(),
            confirmed: true,
          };
          const fingerprint = JSON.stringify(body);
          if (request.current?.fingerprint !== fingerprint)
            request.current = { fingerprint, id: crypto.randomUUID() };
          saving.current = true;
          lock(true);
          ctx.onActivity('saving');
          try {
            const result = await post<{ name: string; status: string }>(
              'plan_execution',
              'transition',
              { ...body, request: request.current.id },
            );
            if (result?.name !== plan.name) throw new Error();
            message.success(planState(result.status));
            close();
            ctx.reload();
            return true;
          } catch (e) {
            fail(errorMessage(e) + ' 请重新核对方案状态与关联安排。');
            check(false);
            ctx.onActivity('idle');
            return false;
          } finally {
            saving.current = false;
            lock(false);
          }
        }}
      >
        <div className={styles.summary}>
          <b>
            {plan.title} · 第 {plan.revision} 版
          </b>
          <div>
            患者编号 {patient}　就诊 {key}　疗程 {episode}
          </div>
        </div>
        <Alert
          showIcon
          type={stop ? 'warning' : 'info'}
          title={
            stop
              ? '本版本办结后不能恢复。'
              : action === 'pause'
                ? '暂停后不能从此方案继续开嘱。'
                : '恢复后可按有效期继续开立未关联的项目。'
          }
          description="本操作只变更治疗方案状态。已下达医嘱和预约不会自动改变，停嘱、改约须另行确认。"
        />
        {error && (
          <Alert
            showIcon
            type="error"
            title={error}
            action={
              <Button onClick={() => refresh((n) => n + 1)}>重新核对</Button>
            }
          />
        )}
        {!impact && !error && <Spin />}
        {impact && (
          <ProCard
            title="本版本关联医嘱与预约"
            size="small"
            headerBordered
            className={styles.orders}
          >
            {!impact.orders.length && (
              <span>
                本版本尚未关联医嘱。请另行核对独立开立及历史版本的医嘱。
              </span>
            )}
            {Array.from(orders, ([id, o]) => (
              <div key={id} className={styles.effect}>
                {o.restricted ? (
                  '有医嘱未获读取授权，请联系有权限的人员核对。'
                ) : (
                  <>
                    <Space wrap>
                      <b>{o.name}</b>
                      <Tag>
                        {o.stop_state === 'Stopped'
                          ? '已停止'
                          : planState(o.status || '')}
                      </Tag>
                    </Space>
                    {o.tasks == null ? (
                      <div>预约明细无法完整读取，请另行核对。</div>
                    ) : o.tasks.length ? (
                      o.tasks.map((t) => (
                        <div key={t.name} className={styles.booking}>
                          <span>
                            {t.starts.slice(0, 16)} 至{' '}
                            {t.ends.slice(0, 10) === t.starts.slice(0, 10)
                              ? t.ends.slice(11, 16)
                              : t.ends.slice(0, 16)}
                          </span>
                          <span>预约任务 {t.name}</span>
                          <Tag
                            color={
                              t.status === 'Scheduled' ? 'blue' : 'default'
                            }
                          >
                            {booking[t.status] || t.status}
                          </Tag>
                        </div>
                      ))
                    ) : (
                      <div>暂无关联预约</div>
                    )}
                  </>
                )}
              </div>
            ))}
          </ProCard>
        )}
        <ProFormTextArea
          label="办理依据"
          name="note"
          rules={[
            { required: true, whitespace: true, message: '请填写办理依据' },
          ]}
          fieldProps={{ maxLength: 1000, rows: 3 }}
        />
        <Checkbox
          checked={ack}
          disabled={!impact || !!error}
          onChange={(e) => check(e.target.checked)}
        >
          已核对当前方案及关联安排，确认单独处理后续医嘱和预约
        </Checkbox>
        <div className={styles.actions}>
          <Button onClick={close}>取消</Button>
          <Button
            type="primary"
            danger={action === 'terminate'}
            loading={posting}
            disabled={!ack || !!error}
            htmlType="submit"
          >
            确认{actions[action]}
          </Button>
        </div>
      </ProForm>
    </Modal>
  );
}

export default function PlanControl({ plan, ctx, disabled, revising }: Props) {
  const [action, select] = useState<Action>();
  if (!plan.own || !['Suspended', 'Effective'].includes(plan.status))
    return null;
  return (
    <>
      {plan.status === 'Suspended' ? (
        <Button
          disabled={disabled}
          icon={<PlayCircleOutlined aria-hidden />}
          onClick={() => select('resume')}
        >
          恢复方案
        </Button>
      ) : (
        <>
          <Button
            icon={<PauseCircleOutlined aria-hidden />}
            disabled={disabled}
            onClick={() => select('pause')}
          >
            暂停方案
          </Button>
          <Button
            disabled={disabled || revising}
            onClick={() => select('complete')}
          >
            完成方案
          </Button>
        </>
      )}
      <Button
        danger
        disabled={disabled || revising}
        onClick={() => select('terminate')}
      >
        终止方案
      </Button>
      {revising && (
        <span>
          有待处理的调整版本，办结前请先处理。暂停期间新版本不能生效。
        </span>
      )}
      {action && (
        <Confirm
          ctx={ctx}
          plan={plan}
          action={action}
          close={() => select(undefined)}
        />
      )}
    </>
  );
}
