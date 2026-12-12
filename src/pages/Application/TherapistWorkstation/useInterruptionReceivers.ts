import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { type Choice, call, type Run, type TaskDetail } from './service';

type InterruptionState = {
  task: { name: string; assigned_to: string; patient: string };
  execution: Pick<Run, 'name' | 'modified' | 'status' | 'actor'> & {
    treatment_task: string;
  };
  can_register: boolean;
  receivers: Choice[];
};
type Result = {
  title: string;
  description: string;
  receivers: Choice[];
  type: 'success' | 'info' | 'warning' | 'error';
};

function blocked(title: string, description: string): Result {
  return { title, description, receivers: [], type: 'warning' };
}

function checked(data: InterruptionState, content: TaskDetail): Result {
  const { task, run } = content;
  const source = run.execution;
  const execution = data?.execution;
  if (
    data?.task?.name !== task.name ||
    data.task.patient !== task.patient ||
    !source?.name ||
    !source.modified ||
    execution?.name !== source.name ||
    execution.modified !== source.modified ||
    execution.treatment_task !== task.name ||
    !execution.actor ||
    execution.actor !== data.task.assigned_to ||
    execution.actor !== source.actor ||
    execution.status !== 'Running'
  ) {
    return blocked(
      '治疗任务或执行记录已变化',
      '请返回任务列表并重新打开，核对患者、原执行人和治疗状态。',
    );
  }
  if (data.can_register !== true) {
    return blocked(
      '当前不能登记中断',
      '仅原执行人可登记一次。请重新打开任务，核对交接状态与当前岗位权限。',
    );
  }
  if (
    !Array.isArray(data.receivers) ||
    data.receivers.some(
      (row) =>
        typeof row?.label !== 'string' ||
        !row.label.trim() ||
        typeof row?.value !== 'string' ||
        !row.value.trim(),
    )
  ) {
    return blocked(
      '接收人信息不完整',
      '请重新加载本任务的负责医护，仍无法获取时请联系管理员。',
    );
  }
  if (!data.receivers.length) {
    return blocked(
      '暂无可接收交接的负责医护',
      '请核对本医嘱的开单或复核医师、本任务的护理派工，以及相关人员的账号和读取权限，再重新加载。',
    );
  }
  return {
    title: '请核对中断交接对象',
    description:
      '仅可选择本医嘱的负责医师或本任务的负责护士。提交后将记录治疗中断，不能直接更换接收人。',
    type: 'info',
    receivers: data.receivers,
  };
}

export function useInterruptionReceivers(
  content: TaskDetail,
  enabled: boolean,
) {
  const [result, setResult] = useState<Result>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const run = content.run.execution;
    if (
      content.own !== true ||
      content.run.can_record !== true ||
      run?.status !== 'Running'
    ) {
      setResult(
        blocked(
          '当前不能登记中断',
          '请由本次治疗的原执行人重新打开正在执行的治疗任务。',
        ),
      );
      return;
    }
    let active = true;
    call<InterruptionState>('interruption_api', 'get_state', {
      name: content.task.name,
    })
      .then((data) => {
        if (active) setResult(checked(data, content));
      })
      .catch((error) => {
        if (active)
          setResult({
            type: 'error',
            receivers: [],
            title: '无法加载本任务的负责医护',
            description: errorMessage(
              error,
              '当前账号无权查看本次中断交接，请核对任务授权。',
            ),
          });
      });
    return () => {
      active = false;
    };
  }, [content, enabled, revision]);
  return {
    result,
    loading: enabled && !result,
    reload: () => {
      setResult(undefined);
      setRevision((v) => v + 1);
    },
  };
}
