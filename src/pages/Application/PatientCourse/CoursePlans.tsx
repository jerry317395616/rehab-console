import { Alert, App, Button, Segmented, Space, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import styles from '../DoctorWorkstation/Pathway.module.css';
import PlanPanel, { Goals } from '../DoctorWorkstation/PlanPanel';
import * as P from '../DoctorWorkstation/pathway';
import ReassessmentLink from '../DoctorWorkstation/ReassessmentLink';
import type * as S from '../DoctorWorkstation/service';

export type CourseProps = {
  context?: S.Context;
  onIssue?: (seed: P.Seed) => void;
  onAssess?: (name: string) => void;
  onSelect?: (name: string) => void;
};
export default function CoursePlans({
  context,
  reviewName,
  episode,
  onIssue,
  onAssess,
  onActivityChange,
  back,
}: CourseProps & {
  context: S.Context;
  reviewName?: string;
  episode: string;
  onActivityChange?: (activity: P.Activity) => void;
  back: () => void;
}) {
  const { modal } = App.useApp();
  const [stage, switchStage] = useState<'Interim' | 'Final'>();
  const [data, setData] = useState<P.Pathway>();
  const [error, fail] = useState('');
  const [revision, refresh] = useState(0);
  const [activity, setActivity] = useState<P.Activity>('idle');
  const { patient, key } = context.context;
  useEffect(() => {
    let active = true;
    setData(undefined);
    fail('');
    P.workspace({ patient, key }, episode)
      .then((v) => {
        if (!active) return;
        if (v.focus !== episode || v.key !== key || v.patient !== patient)
          throw new Error();
        setData(v);
      })
      .catch((e) => {
        if (active) fail(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [patient, key, episode, revision]);
  const onActivity = (v: P.Activity) => {
    setActivity(v);
    onActivityChange?.(v);
  };
  const reload = () => {
    onActivity('idle');
    refresh((r) => r + 1);
  };
  if (error)
    return (
      <Alert
        showIcon
        type="error"
        title={error}
        action={
          <Space>
            <Button onClick={back}>返回疗程</Button>
            <Button onClick={reload}>重试</Button>
          </Space>
        }
      />
    );
  if (!data) return <Spin />;
  const { course, signed } = P.status(data);
  const leave = () => {
    if (activity === 'saving') return;
    const close = () => {
      onActivity('idle');
      back();
    };
    if (activity === 'dirty')
      modal.confirm({
        title: '放弃本次未保存的目标评价？',
        okText: '放弃',
        cancelText: '继续填写',
        onOk: close,
      });
    else close();
  };
  const actions: P.Actions = {
    bound: { patient, key },
    data,
    activity,
    onActivity,
    reload: reviewName
      ? () => {
          onActivity('idle');
          back();
        }
      : reload,
    jump: (target, seed) => {
      if (target === 'course') leave();
      else if (target === 'Treatment' && seed) onIssue?.(seed);
    },
    panel: leave,
    assess: (id) => onAssess?.(id),
  };
  const active =
    stage ??
    (data.reports?.some((r) => r.status === 'Completed' && r.stage === 'Final')
      ? 'Final'
      : 'Interim');
  const eligible = active === 'Interim' ? data.interim?.reports : data.finals;
  const candidates = data.reports?.filter(
    (r) =>
      r.stage === active &&
      r.status === 'Completed' &&
      !eligible?.includes(r.name),
  );
  const evaluation = active === 'Interim' ? '中评' : '终评';
  return (
    <div className={styles.body}>
      <div className={styles.heading}>
        <Space wrap>
          <b>{course?.title}</b>
          <Tag>{data.goals.length} 项目标</Tag>
          <Tag color="cyan">{signed.length} 份生效方案</Tag>
          <span>
            {course?.starts_on} 至 {course?.ends_on}
          </span>
        </Space>
        {reviewName && (
          <Button disabled={activity === 'saving'} onClick={leave}>
            返回疗程与目标
          </Button>
        )}
      </div>
      {reviewName ? (
        <>
          <Segmented<'Interim' | 'Final'>
            value={active}
            disabled={activity !== 'idle'}
            onChange={switchStage}
            options={[
              { label: '中期评估', value: 'Interim' },
              { label: '终期评估', value: 'Final' },
            ]}
          />
          {!data.goals.some((g) => g.name === reviewName) || !data.editable ? (
            <Alert
              type="warning"
              title="目标或疗程状态已变化，请返回疗程核对。"
            />
          ) : !data.reports ? (
            <Alert type="warning" title="无法读取评价依据，请核对评估权限。" />
          ) : !eligible ? (
            <Alert
              showIcon
              type="warning"
              title={`无法核对${evaluation}与疗程的关联，请核对权限或刷新。`}
              action={<Button onClick={reload}>刷新</Button>}
            />
          ) : (
            <>
              {!!candidates?.length && (
                <div className={styles.entry}>
                  <strong>待核对的{P.stages[active]}</strong>
                  <p className={styles.meta}>
                    请确认报告属于当前疗程。关联后才能用作{evaluation}依据。
                  </p>
                  {candidates.map((report) => (
                    <div className={styles.heading} key={report.name}>
                      <span>
                        {report.template_name_snapshot ||
                          report.assessment_template}{' '}
                        · {report.assessed_at?.slice(0, 16)} · {report.name}
                      </span>
                      <ReassessmentLink
                        report={report}
                        actions={{ ...actions, reload }}
                      />
                    </div>
                  ))}
                </div>
              )}
              <Goals
                key={active}
                stage={active}
                actions={actions}
                focusGoal={reviewName}
              />
            </>
          )}
        </>
      ) : (
        <PlanPanel key={revision} context={context} actions={actions} />
      )}
    </div>
  );
}
