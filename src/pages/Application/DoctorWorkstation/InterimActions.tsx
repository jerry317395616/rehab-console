import {
  ArrowRightOutlined,
  EditOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Button, Space, Tag } from 'antd';
import { useState } from 'react';
import ui from './InterimReview.module.css';
import styles from './Pathway.module.css';
import { PlanConfirmation } from './PlanControl';
import * as P from './pathway';

type Props = {
  actions: P.Actions;
  report: P.Report;
  revise: (seed: P.Revision) => void;
};

function Decision({ actions, report, revise, plan }: Props & { plan: P.Plan }) {
  const { data, activity, bound } = actions;
  const [action, select] = useState<'continue' | 'pause'>();
  const { starts_on, ends_on, items } = plan.content;
  const today = data.now.slice(0, 10);
  const day = report.assessed_at?.slice(0, 10);
  const matches = day && day >= starts_on && day <= ends_on;
  const busy = activity !== 'idle';
  const successor = P.hasSuccessor(data, plan);
  const { course } = P.status(data);
  const active =
    today >= starts_on &&
    today <= ends_on &&
    (!course?.starts_on || today >= course.starts_on) &&
    (!course?.ends_on || today <= course.ends_on);
  const paused = plan.status === 'Suspended';
  const recorded = plan.history?.find(
    (e) =>
      e.assessment === report.name &&
      e.action === (paused ? 'Plan Paused' : 'Interim Continued'),
  );
  const latest = plan.history?.find((e) => e.action === 'Interim Continued');
  const canManage = data.editable && plan.own && matches && !paused;
  if (!data.focus) return null;
  const episode = data.focus;
  return (
    <section className={ui.decision}>
      <div className={styles.heading}>
        <strong>
          {plan.title} · V{plan.revision}
        </strong>
        <Space wrap size={4}>
          {paused && <Tag color="orange">已暂停</Tag>}
          {successor && <Tag>已有调整版本</Tag>}
          {!paused && recorded && <Tag color="cyan">已记录继续原方案</Tag>}
        </Space>
      </div>
      <div className={styles.meta}>
        {starts_on} 至 {ends_on} · {items.length} 项治疗
      </div>
      {recorded && (
        <div className={ui.decisionNote}>
          <div>
            {recorded.at.slice(0, 16)} · {recorded.actor}
            {recorded.next_review &&
              (recorded === latest && !paused
                ? ' · 下次复评 '
                : ' · 当时安排复评 ') + recorded.next_review}
          </div>
          {recorded.note}
        </div>
      )}
      {!paused && (
        <div className={ui.options}>
          {canManage && !successor && !recorded && active && (
            <Button
              icon={<PlayCircleOutlined aria-hidden />}
              disabled={busy}
              onClick={() => select('continue')}
            >
              继续原方案
            </Button>
          )}
          {P.canRevise(data, plan) && (
            <Button
              icon={<EditOutlined aria-hidden />}
              disabled={busy}
              onClick={() =>
                revise({
                  ...bound,
                  episode,
                  plan: plan.name,
                  modified: plan.modified,
                  report: report.name,
                })
              }
            >
              按本次复评调整
            </Button>
          )}
          {canManage && (
            <Button
              icon={<PauseCircleOutlined aria-hidden />}
              disabled={busy}
              onClick={() => select('pause')}
            >
              暂停方案
            </Button>
          )}
        </div>
      )}
      <div className={styles.meta}>
        {paused
          ? '恢复或办结请进入治疗方案。'
          : !data.editable
            ? '当前疗程仅可查阅。'
            : !matches
              ? '中评日期不在当前方案周期内，请核对评估来源。'
              : !plan.own
                ? '继续或暂停需由方案开立医师办理。'
                : successor
                  ? '请先核对调整版本，暂停期间新版本不能生效。'
                  : !active
                    ? '当前不在有效期内，无法继续原方案。'
                    : null}
      </div>
      {action && (
        <PlanConfirmation
          action={action}
          ctx={actions}
          assessment={report}
          plan={plan}
          close={() => select(undefined)}
        />
      )}
    </section>
  );
}

export default function InterimActions(props: Props) {
  const { actions } = props;
  const { data, activity, panel } = actions;
  const plans = data.plans.filter(
    (p) => p.status === 'Effective' || p.status === 'Suspended',
  );
  const pending = data.reports?.filter(
    (r) =>
      r.stage === 'Final' && ['Assigned', 'In Progress'].includes(r.status),
  ).length;
  const count = data.finals?.length;
  return (
    <ProCard
      variant="outlined"
      title="复评后安排"
      extra={
        <Button
          size="small"
          onClick={() => panel('plans')}
          disabled={activity !== 'idle'}
        >
          查看与调整治疗方案
        </Button>
      }
    >
      {plans.length ? (
        plans.map((plan) => <Decision key={plan.name} plan={plan} {...props} />)
      ) : (
        <div className={styles.meta}>本疗程暂无可见的生效或暂停方案。</div>
      )}
      {!!plans.length && (
        <div className={styles.meta}>
          调整方案需独立复核。暂停仅限制从该方案新开医嘱，停嘱、改约须另行确认。
        </div>
      )}
      <div className={ui.finalLink}>
        <div>
          <strong>终期评估</strong>
          <div className={styles.meta}>
            {pending
              ? `本次就诊已有 ${pending} 项终评待完成，请先核对。`
              : count
                ? `本疗程已有 ${count} 份终评结果。`
                : '可查看任务或开立终评，疗程状态保持不变。'}
          </div>
        </div>
        <Button
          type="primary"
          disabled={activity !== 'idle'}
          onClick={() => panel('Final')}
        >
          进入终评 <ArrowRightOutlined aria-hidden />
        </Button>
      </div>
    </ProCard>
  );
}
