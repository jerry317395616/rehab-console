import { CheckCircleFilled, ClockCircleOutlined } from '@ant-design/icons';
import { Alert, Flex, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { chargeProgressText } from '../ChargeCatalog/executionChargeService';
import type { TaskDetail } from './service';
import styles from './Workstation.module.css';

const decisions: Record<string, string> = {
  AllowMakeup: '允许依据有效医嘱另行补做',
  Hold: '继续暂停，待进一步处理',
  NoFurther: '本次无需补做',
};
const handoffStatus = {
  NeedsHandoff: '中断待交接',
  PendingReview: '中断待复核',
  Reviewed: '中断已复核',
  MakeupScheduled: '已安排补做',
  Unavailable: '暂无法核对交接，请刷新任务',
};

export function ProgressStrip({
  content,
  arrived,
}: {
  content: TaskDetail;
  arrived: boolean;
}) {
  const { task, run, onsite, identity } = content;
  const execution = run.execution;
  const stopped =
    task.status === 'Not Completed' ||
    task.status === 'Cancelled' ||
    execution?.status === 'Interrupted';
  const done = task.status === 'Completed';
  const bedside = identity.care_setting === 'Bedside';
  const steps = [
    bedside ? '床旁' : '到诊',
    '接单',
    '现场核对',
    '执行',
    '提交记录',
  ];
  const step = done
    ? 5
    : execution?.status === 'Ended'
      ? 4
      : execution || (onsite?.risk_check && arrived)
        ? 3
        : !arrived
          ? 0
          : task.status === 'Scheduled'
            ? 1
            : 2;
  if (stopped)
    return (
      <Tag color="warning">
        {execution?.status === 'Interrupted'
          ? '治疗已中断'
          : task.status === 'Cancelled'
            ? '任务已取消'
            : '治疗未完成'}
      </Tag>
    );
  return (
    <ol aria-label="本次治疗进度" className={styles.steps}>
      {steps.map((title, i) => (
        <li
          key={title}
          aria-current={step === i ? 'step' : undefined}
          className={step > i ? styles.done : undefined}
        >
          {step > i ? (
            <CheckCircleFilled aria-label="已完成" />
          ) : (
            <span>{i + 1}</span>
          )}
          {title}
        </li>
      ))}
    </ol>
  );
}

export function RunningTime({ content }: { content: TaskDetail }) {
  const run = content.run.execution;
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (run?.status !== 'Running') return;
    const started = performance.now();
    const id = window.setInterval(
      () => setElapsed(performance.now() - started),
      10000,
    );
    return () => window.clearInterval(id);
  }, [run?.status]);
  if (!run?.actual_start) return null;
  const now = dayjs(content.now).add(elapsed, 'millisecond');
  const end = run.status === 'Running' ? now : dayjs(run.actual_end || '');
  const duration = end.diff(dayjs(run.actual_start), 'minute');
  const planned = dayjs(content.task.ends_at).diff(
    content.task.starts_at,
    'minute',
  );
  const delta = end.diff(content.task.ends_at, 'minute', true);
  if (!Number.isFinite(duration) || duration < 0) return null;
  return (
    <Flex wrap align="center" gap={8} className={styles.timer}>
      <ClockCircleOutlined />
      <strong>
        {run.status === 'Running' ? '已执行约' : '实际时长'} {duration} 分钟
      </strong>
      {planned > 0 && <span>预约 {planned} 分钟</span>}
      {delta > 0 && <Tag color="warning">超出预约时段</Tag>}
      <span>
        过程观察 {content.run.observations.length}
        {content.run.observations.length === 100 ? '+' : ''} 条
      </span>
    </Flex>
  );
}

export function Receipt({ content }: { content: TaskDetail }) {
  const { task, handoff, billing, run } = content;
  if (run.execution?.status === 'Interrupted') {
    if (!handoff)
      return (
        <Alert type="warning" showIcon title="治疗已中断，请核对交接进度" />
      );
    return (
      <Alert
        type={
          handoff.status === 'Reviewed' || handoff.status === 'MakeupScheduled'
            ? 'info'
            : 'warning'
        }
        showIcon
        title={handoffStatus[handoff.status]}
        description={
          <Flex vertical gap={4} className={styles.details}>
            {handoff.receiver && (
              <strong>
                {handoff.receiver} · {handoff.received ? '已接收' : '待接收'} ·{' '}
                {handoff.recorded_at?.slice(0, 16)}
              </strong>
            )}
            {handoff.reason && <span>中断原因　{handoff.reason}</span>}
            {handoff.handling && <span>现场处理　{handoff.handling}</span>}
            {handoff.decision && (
              <span>
                复核意见　{decisions[handoff.decision] || '请核对复核记录'}
              </span>
            )}
            {handoff.makeup_task && (
              <span>补做任务　{handoff.makeup_task}</span>
            )}
            <span>部分执行须另行核对费用，不自动生成收费单。</span>
          </Flex>
        }
      />
    );
  }
  if (task.status === 'Not Completed' || task.status === 'Cancelled') {
    return (
      <Alert
        type="info"
        showIcon
        title={task.status === 'Cancelled' ? '预约已取消' : '已登记未完成'}
        description={
          <Flex vertical gap={4} className={styles.details}>
            {task.closed_at && (
              <span>登记时间　{task.closed_at.slice(0, 16)}</span>
            )}
            {task.close_reason && <span>原因　{task.close_reason}</span>}
            <span>
              本任务不会生成已完成治疗记录。如需重新安排，请由预约岗核对原医嘱和剩余次数。
            </span>
          </Flex>
        }
      />
    );
  }
  if (task.status === 'Completed') {
    const state = billing?.state;
    const flag =
      !billing ||
      state === 'Unverified' ||
      state === 'Conflict' ||
      state === 'Blocked';
    const progress =
      !billing || billing.state === 'Unverified'
        ? '收费来源待核实'
        : billing.state === 'Referred'
          ? '收费状态由收费岗核对'
          : chargeProgressText(billing);
    return (
      <Alert
        type={flag ? 'warning' : 'info'}
        showIcon
        title={progress}
        description={
          <Flex vertical gap={4} className={styles.details}>
            <span>
              治疗任务　{task.name}
              {task.therapy_session && (
                <>
                  　治疗记录　
                  <Typography.Text copyable>
                    {task.therapy_session}
                  </Typography.Text>
                </>
              )}
            </span>
            <span>
              {state === 'NotEnabled'
                ? '当前项目未启用执行计费，请按机构规则核对。'
                : state === 'Invoiced'
                  ? '收费单已提交，收款情况由收费岗核对。'
                  : state === 'Draft'
                    ? '收费单尚待审核，请勿重复开单。'
                    : '请由收费岗在「治疗收费」核对原治疗记录。完成任务不会自动收款。'}
            </span>
          </Flex>
        }
      />
    );
  }
  if (run.execution?.status === 'Ended')
    return (
      <Alert
        type="info"
        showIcon
        title="治疗已结束，尚未提交治疗记录"
        description="请核对实际执行量、治疗结果和患者反应，提交后再由收费岗核对。"
      />
    );
  return null;
}
