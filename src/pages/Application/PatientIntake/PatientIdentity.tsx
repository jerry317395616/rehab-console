import { IdcardOutlined } from '@ant-design/icons';
import { Tag } from 'antd';
import type { ReactNode } from 'react';
import type { Row } from '../PatientVisits/service';
import styles from './PatientIdentity.module.css';

type Props = {
  name?: string;
  patient?: string;
  visit?: string;
  kind?: Row['kind'];
  session?: string;
  extra?: ReactNode;
  children?: ReactNode;
  label?: string;
  spaced?: boolean;
};

// Only render identifiers already available to this action. In particular,
// a treatment record number or a customer account is never a patient ID.
export function PatientIdentity({
  name,
  patient,
  visit,
  kind,
  session,
  extra,
  children,
  label = '患者核对',
  spaced,
}: Props) {
  return (
    <section className={styles.band} aria-label={label} data-spaced={spaced}>
      <div className={styles.identity}>
        <IdcardOutlined aria-hidden="true" className={styles.icon} />
        {name && <strong>{name}</strong>}
        {kind && (
          <Tag color="cyan">{kind === 'inpatient' ? '住院' : '门诊'}</Tag>
        )}
        {patient && <span>患者编号 {patient}</span>}
        {visit && <span>本次就诊 {visit}</span>}
        {session && <span>治疗记录 {session}</span>}
        {children}
      </div>
      {extra && <div className={styles.extra}>{extra}</div>}
    </section>
  );
}

export function VisitIdentity({
  row,
  ...props
}: Pick<Props, 'extra' | 'children' | 'spaced' | 'label'> & {
  row: Pick<Row, 'patient' | 'patient_name' | 'kind' | 'name'>;
}) {
  return (
    <PatientIdentity
      {...props}
      name={row.patient_name}
      patient={row.patient}
      kind={row.kind}
      visit={row.name}
    />
  );
}
