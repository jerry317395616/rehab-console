import { Alert, App, Button, Popconfirm, Tag } from 'antd';
import { useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { popProps } from './ClinicalSurface';
import * as P from './pathway';

export default function ReassessmentLink({
  actions,
  report,
}: {
  actions: P.Actions;
  report: P.Report;
}) {
  const { data, bound, activity, onActivity, reload } = actions;
  const { course } = P.status(data);
  const { message } = App.useApp();
  const [request] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  if (data.closure?.assessments.includes(report.name)) {
    if (
      report.status === 'Completed' &&
      ((report.stage === 'Interim' &&
        !data.interim?.reports.includes(report.name)) ||
        (report.stage === 'Final' && !data.finals?.includes(report.name)))
    )
      return <Tag color="warning">已关联，请核对评估日期与疗程范围</Tag>;
    return <Tag color="success">已关联当前疗程</Tag>;
  }
  const completed = report.status === 'Completed';
  const suggested = !!course && report.link_candidate === course.name;
  if (
    (!completed && !bound.key.startsWith('pe:')) ||
    (report.stage === 'Initial' && (!completed || !suggested))
  )
    return null;
  if (!course)
    return <Button onClick={() => actions.jump('course')}>先建立疗程</Button>;
  if (!data.editable || !data.closure)
    return <span>请由有权医师核对有效疗程</span>;
  const day = report.assessed_at?.slice(0, 10);
  if (
    completed &&
    day &&
    ((course.starts_on && day < course.starts_on) ||
      (course.ends_on && day > course.ends_on) ||
      day > data.now.slice(0, 10))
  )
    return <Tag color="warning">请核对评估日期及疗程范围</Tag>;
  const busy = activity !== 'idle';
  async function link() {
    if (!course || busy) return;
    onActivity('saving');
    setError('');
    try {
      const save = completed ? P.linkCompleted : P.linkReassessment;
      const saved = await save(bound, course.name, report.name, request);
      if (!saved?.name || saved.episode !== course.name)
        throw new Error('关联回执未核实');
      message.success('评估任务已关联本疗程');
      reload();
    } catch (e) {
      onActivity('idle');
      setError(errorMessage(e));
    }
  }
  return (
    <div>
      {error && <Alert showIcon type="error" title={error} />}
      {suggested && (
        <Tag color="processing">匹配本次就诊及疗程日期，待核对</Tag>
      )}
      <Popconfirm
        {...popProps}
        title="确认将这项评估关联至当前疗程？"
        description={
          <>
            {report.template_name_snapshot || report.assessment_template} ·{' '}
            {report.name} ·{' '}
            {completed ? report.assessed_at?.slice(0, 16) : report.due_date}
            <br />
            {course.title} · {course.name} · {course.starts_on} 至{' '}
            {course.ends_on}
          </>
        }
        okText="确认关联"
        cancelText="取消"
        onConfirm={link}
      >
        <Button disabled={busy}>关联当前疗程</Button>
      </Popconfirm>
    </div>
  );
}
