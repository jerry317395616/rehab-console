import { Alert, Button, Space, Spin, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import styles from '../DoctorWorkstation/Pathway.module.css';
import PlanPanel from '../DoctorWorkstation/PlanPanel';
import * as P from '../DoctorWorkstation/pathway';
import type * as S from '../DoctorWorkstation/service';

export type CourseProps = {
  context?: S.Context;
  onIssue?: (seed: P.Seed) => void;
  onAssess?: (name: string) => void;
  onSelect?: (name: string) => void;
};
export default function CoursePlans({
  context,
  episode,
  onIssue,
  onAssess,
  onActivityChange,
  back,
}: CourseProps & {
  context: S.Context;
  episode: string;
  onActivityChange?: (activity: P.Activity) => void;
  back: () => void;
}) {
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
  return (
    <div className={styles.body}>
      <Space wrap>
        <b>{course?.title}</b>
        <Tag>{data.goals.length} 项目标</Tag>
        <Tag color="cyan">{signed.length} 份生效方案</Tag>
        <span>
          {course?.starts_on} 至 {course?.ends_on}
        </span>
      </Space>
      <PlanPanel
        key={revision}
        context={context}
        actions={{
          bound: { patient, key },
          data,
          activity,
          onActivity,
          reload,
          jump: (target, seed) => {
            if (target === 'course') back();
            else if (target === 'Treatment' && seed) onIssue?.(seed);
          },
          panel: () => {},
          assess: (id) => onAssess?.(id),
        }}
      />
    </div>
  );
}
