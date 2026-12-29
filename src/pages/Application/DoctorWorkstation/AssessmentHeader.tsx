import { UserOutlined } from '@ant-design/icons';
import { Tag } from 'antd';
import type { ReactNode } from 'react';
import ui from '../Evaluation.module.css';
import { sexLabel } from '../PatientRegistration/fields';
import type { Context } from './service';

export default function AssessmentHeader({
  context,
  extra,
}: {
  context: Context;
  extra?: ReactNode;
}) {
  const visit = context.visit.row;
  return (
    <section className={ui.banner} aria-label="患者核对">
      <div className={ui.subject}>
        <UserOutlined className={ui.avatar} aria-hidden="true" />
        <div>
          <div className={ui.names}>
            <strong>{visit.patient_name || visit.patient}</strong>
            <Tag color="cyan">
              {visit.kind === 'inpatient' ? '住院' : '门诊'}
            </Tag>
            {visit.sex && <span>{sexLabel(visit.sex)}</span>}
            {visit.age != null && <span>{visit.age} 岁</span>}
          </div>
          <small>患者编号 {visit.patient}</small>
        </div>
      </div>
      <dl>
        <div>
          <dt>本次就诊</dt>
          <dd>{visit.name}</dd>
        </div>
        {visit.department && (
          <div>
            <dt>接诊科室</dt>
            <dd>{visit.department}</dd>
          </div>
        )}
        {visit.practitioner_name && (
          <div>
            <dt>接诊医生</dt>
            <dd>{visit.practitioner_name}</dd>
          </div>
        )}
        {visit.date && (
          <div>
            <dt>{visit.kind === 'inpatient' ? '入院日期' : '就诊日期'}</dt>
            <dd>{visit.date}</dd>
          </div>
        )}
      </dl>
      {extra}
    </section>
  );
}
