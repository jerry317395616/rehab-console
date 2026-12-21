import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import * as P from './pathway';
import { states } from './service';

export const taskLabels: Record<string, string> = {
  ...states,
  Running: '执行中',
  Interrupted: '已中断',
  Ended: '待提交',
  Reserved: '已预约',
  Started: '已开始',
  Booked: '已预约',
  'No Show': '未到诊',
  Submitted: '已提交',
  Pending: '待处理',
  Missed: '未到诊',
};

export function useOrderTrace(bound: P.Bound | undefined, name: string) {
  const patient = bound?.patient;
  const visit = bound?.key;
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{
    id: string;
    detail?: P.Trace;
    error?: string;
  }>();
  const id = JSON.stringify([patient, visit, name, attempt]);
  useEffect(() => {
    if (!patient || !visit || !name) return;
    let live = true;
    P.tracking({ patient, key: visit }, name)
      .then((detail) => {
        if (!live) return;
        if (
          detail.name !== name ||
          detail.key !== visit ||
          detail.patient !== patient
        )
          throw new Error('医嘱不匹配');
        setResult({ id, detail });
      })
      .catch((e) => {
        if (live) setResult({ id, error: errorMessage(e) });
      });
    return () => {
      live = false;
    };
  }, [patient, visit, name, id]);
  return {
    detail: result?.id === id ? result.detail : undefined,
    error:
      !patient || !visit || !name
        ? '请重新选择本次就诊。'
        : result?.id === id
          ? result.error
          : undefined,
    retry: () => retry((a) => a + 1),
  };
}
