import {
  ApartmentOutlined,
  AuditOutlined,
  BookOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FormOutlined,
  HeartOutlined,
  MedicineBoxOutlined,
  ProfileOutlined,
  RetweetOutlined,
  SafetyCertificateOutlined,
  StopOutlined,
  SwapOutlined,
  TeamOutlined,
  UserSwitchOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { Drawer, type DrawerProps, type ModalProps, Tag } from 'antd';
import type { ReactNode } from 'react';
import { VisitIdentity } from '../PatientIntake/PatientIdentity';
import { sexLabel } from '../PatientRegistration/fields';
import type { Row as Visit } from '../PatientVisits/service';
import styles from './ClinicalSurface.module.css';

const icons = {
  patient: UserSwitchOutlined,
  chart: FileTextOutlined,
  treatment: MedicineBoxOutlined,
  assessment: ProfileOutlined,
  reference: BookOutlined,
  source: FileSearchOutlined,
  plan: CalendarOutlined,
  trace: ApartmentOutlined,
  interruptions: RetweetOutlined,
  handoff: SwapOutlined,
  close: SafetyCertificateOutlined,
  review: AuditOutlined,
  cancel: CloseCircleOutlined,
  stop: StopOutlined,
  revise: FormOutlined,
  confirm: CheckCircleOutlined,
  team: TeamOutlined,
  goal: HeartOutlined,
};
export type SurfaceKind = keyof typeof icons;
export function SurfaceTitle({
  kind,
  children,
}: {
  kind: SurfaceKind;
  children: ReactNode;
}) {
  const Icon = icons[kind];
  return (
    <span className={styles.title} data-kind={kind}>
      <span className={styles.glyph} aria-hidden>
        <Icon />
      </span>
      <span>{children}</span>
    </span>
  );
}
export function PatientBar({
  row,
  extra,
  label,
}: {
  row: Visit;
  extra?: ReactNode;
  label?: string;
}) {
  const demo = [sexLabel(row.sex), row.age == null ? '' : `${row.age} 岁`]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className={styles.identity}>
      <VisitIdentity row={row} label={label} extra={extra}>
        {demo && <span>{demo}</span>}
        {row.department && <span>{row.department}</span>}
      </VisitIdentity>
    </div>
  );
}

export function ClinicalDrawer({
  kind,
  visit,
  identityExtra,
  identityLabel,
  bodyClass,
  closable,
  title,
  children,
  ...rest
}: Omit<DrawerProps, 'classNames'> & {
  kind: SurfaceKind;
  visit?: Visit;
  identityExtra?: ReactNode;
  identityLabel?: string;
  bodyClass?: string;
}) {
  return (
    <Drawer
      {...rest}
      closable={
        closable === false
          ? false
          : {
              ...(typeof closable === 'object' ? closable : {}),
              placement: 'end',
            }
      }
      classNames={{
        header: styles.drawerHead,
        body: styles.drawerBody,
        footer: styles.drawerFoot,
        section: styles.drawer,
      }}
      title={<SurfaceTitle kind={kind}>{title}</SurfaceTitle>}
    >
      {visit && (
        <PatientBar row={visit} extra={identityExtra} label={identityLabel} />
      )}
      <div className={[styles.scroll, bodyClass].filter(Boolean).join(' ')}>
        {children}
      </div>
    </Drawer>
  );
}
export const dialogProps = {
  centered: true,
  classNames: {
    container: styles.modal,
    header: styles.modalHead,
    body: styles.modalBody,
    footer: styles.modalFoot,
    close: styles.modalClose,
  },
} satisfies ModalProps;

export const confirmProps = {
  centered: true,
  rootClassName: styles.confirm,
  mask: { closable: false },
} as const;
export const popProps = {
  classNames: { root: styles.prompt },
  okText: '确认',
  cancelText: '取消',
} as const;
export function Block({
  title,
  extra,
  children,
}: {
  title: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ProCard
      size="small"
      className={styles.block}
      title={title}
      extra={extra}
      variant="outlined"
    >
      {children}
    </ProCard>
  );
}
export function StateTag({ state, label }: { state: string; label: string }) {
  const tone = ['Completed', 'Effective', 'Authorized', 'Archived'].includes(
    state,
  )
    ? 'success'
    : ['Returned', 'Rejected', 'Pending Review', 'Stopped'].includes(state)
      ? 'warning'
      : ['Assigned', 'Scheduled', 'In Progress', 'Accepted'].includes(state)
        ? 'processing'
        : 'default';
  return <Tag color={tone}>{label}</Tag>;
}
