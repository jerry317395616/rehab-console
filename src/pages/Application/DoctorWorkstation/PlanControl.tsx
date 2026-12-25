import {
  HistoryOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons';
import {
  ProCard,
  ProForm,
  ProFormDatePicker,
  ProFormTextArea,
} from '@ant-design/pro-components';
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

export const events: Record<string, string> = {
  Created: '创建方案',
  Saved: '保存草稿',
  Submitted: '送审',
  'Review Approved': '复核生效',
  'Review Returned': '退回修改',
  Superseded: '版本替代',
  'Interim Continued': '继续原方案',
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
  continue: '继续原方案',
  pause: '暂停方案',
  resume: '恢复方案',
  complete: '完成方案',
  terminate: '终止方案',
};
type Action = keyof typeof actions;
export const booking: Record<string, string> = {
  Scheduled: '已预约',
  Accepted: '已接单',
  'In Progress': '执行中',
  Completed: '已完成',
  Cancelled: '已取消',
  Interrupted: '已中断',
  Missed: '未到诊',
};
export type Impact = {
  token: string;
  orders: {
    name?: string;
    restricted?: boolean;
    status?: string;
    stop_state?: string;
    summary?: {
      progress?: { completed: number; planned: number; remaining: number };
      booked: number;
      overdue: number;
      submitted: number;
      next_start?: string | null;
    };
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
                    {e.assessment && (
                      <div>
                        中评依据　{e.assessment}
                        {e.next_review && ' · 下次复评 ' + e.next_review}
                      </div>
                    )}
                    {e.restricted && (
                      <div>中评依据已变化或不可见，请核对来源。</div>
                    )}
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

export function LinkedArrangements({
  links,
  title = '本版本关联医嘱与预约',
}: {
  links: Impact['orders'];
  title?: string;
}) {
  // Multiple project lines may explicitly reuse the same order.
  const orders = new Map(
    links.map(
      (o) => [o.restricted ? 'restricted' : 'order:' + o.name, o] as const,
    ),
  );
  return (
    <ProCard
      title={title}
      size="small"
      headerBordered
      className={styles.orders}
    >
      {!links.length && (
        <span>该版本尚未关联医嘱。请另行核对独立开立及历史版本的医嘱。</span>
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
                <div>
                  {o.summary && (
                    <Space wrap size={[12, 4]}>
                      {o.summary.progress && (
                        <span>
                          已完成 {o.summary.progress.completed}/
                          {o.summary.progress.planned} 次
                        </span>
                      )}
                      <span>已预约 {o.summary.booked} 次</span>
                      {o.summary.progress && (
                        <span>剩余可约 {o.summary.progress.remaining} 次</span>
                      )}
                      <span>已提交治疗记录 {o.summary.submitted} 份</span>
                      {o.summary.next_start && (
                        <span>
                          下次预约 {o.summary.next_start.slice(0, 16)}
                        </span>
                      )}
                      {!!o.summary.overdue && (
                        <Tag color="warning">
                          超时待核对 {o.summary.overdue} 次
                        </Tag>
                      )}
                    </Space>
                  )}
                  <div>
                    {o.summary
                      ? '仅显示授权汇总。'
                      : '预约信息受限，不能确认是否已有预约。'}
                    请在「执行跟踪」核对，明细请联系预约员确认。
                  </div>
                </div>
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
                    <Tag color={t.status === 'Scheduled' ? 'blue' : 'default'}>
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
  );
}

export function PlanConfirmation({
  assessment,
  plan,
  ctx,
  action,
  close,
}: {
  plan: P.Plan;
  ctx: P.Actions;
  action: Action;
  assessment?: P.Report;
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
  const continuing = action === 'continue';
  const today = ctx.data.now.slice(0, 10);
  const ends = ctx.data.episodes?.find((e) => e.name === episode)?.ends_on;
  const limit =
    ends && ends < plan.content.ends_on ? ends : plan.content.ends_on;
  const source = assessment?.name;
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
      ...(source && { assessment: source }),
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
  }, [
    patient,
    key,
    episode,
    plan.name,
    plan.modified,
    action,
    source,
    version,
  ]);
  const stop = ['terminate', 'complete'].includes(action);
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
      <ProForm<{ note: string; next_review?: string }>
        submitter={false}
        disabled={posting}
        onValuesChange={() => {
          if (assessment) check(false);
        }}
        onFinish={async ({ note, next_review }) => {
          if (!impact || !ack || saving.current) return false;
          const body = {
            patient,
            key,
            episode,
            action,
            name: plan.name,
            modified: plan.modified,
            token: impact.token,
            ...(source && { assessment: source }),
            ...(continuing && next_review && { next_review }),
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
            if (
              result?.name !== plan.name ||
              (continuing && result.status !== 'Effective')
            )
              throw new Error();
            message.success(
              continuing ? '已记录继续原方案' : planState(result.status),
            );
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
          {assessment && (
            <div>
              中评依据　
              {assessment.template_name_snapshot ||
                assessment.assessment_template}{' '}
              · {assessment.assessed_at?.slice(0, 16)} · {assessment.name}
            </div>
          )}
        </div>
        <Alert
          showIcon
          type={stop ? 'warning' : 'info'}
          title={
            continuing
              ? '继续执行当前版本，治疗项目、频次及有效期保持不变。'
              : stop
                ? '本版本办结后不能恢复。'
                : action === 'pause'
                  ? '暂停后不能从此方案继续开嘱。'
                  : '恢复后可按有效期继续开立未关联的项目。'
          }
          description={
            continuing
              ? '只记录医师意见和复评安排，不新增医嘱或预约。'
              : '本操作只变更治疗方案状态。已下达医嘱和预约不会自动改变，停嘱、改约须另行确认。'
          }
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
        {impact && <LinkedArrangements links={impact.orders} />}
        {continuing && today < limit && (
          <ProFormDatePicker
            name="next_review"
            label="下次复评日"
            placeholder="可选，保留原方案复评安排"
            extra={`可追加提醒至 ${limit}，不会自动开立评估医嘱。`}
            fieldProps={{
              style: { width: '100%' },
              disabledDate: (d: import('dayjs').Dayjs) =>
                d.format('YYYY-MM-DD') <= today ||
                d.format('YYYY-MM-DD') > limit,
            }}
          />
        )}
        <ProFormTextArea
          label={continuing ? '继续治疗依据' : '办理依据'}
          name="note"
          rules={[
            {
              required: true,
              whitespace: true,
              message: continuing ? '请填写继续治疗依据' : '请填写办理依据',
            },
          ]}
          fieldProps={{ maxLength: 1000, rows: 3 }}
        />
        <Checkbox
          checked={ack}
          disabled={!impact || !!error}
          onChange={(e) => check(e.target.checked)}
        >
          {continuing
            ? '已核对本次中评、当前方案和关联安排，确认继续原方案'
            : '已核对当前方案及关联安排，确认单独处理后续医嘱和预约'}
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
        <PlanConfirmation
          ctx={ctx}
          plan={plan}
          action={action}
          close={() => select(undefined)}
        />
      )}
    </>
  );
}
