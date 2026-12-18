import { CalendarOutlined, IdcardOutlined } from '@ant-design/icons';
import { Grid, Tabs } from 'antd';
import { useEffect, useState } from 'react';
import PatientRegistration from '../PatientRegistration';
import PatientVisits from '../PatientVisits';
import { type Options, options, type Row } from '../PatientVisits/service';
import ClinicBoard from './ClinicBoard';
import Consultations, { ConsultRequest } from './Consultations';
import styles from './intake.module.css';
import { intakeTitle } from './navigation';

type Props = {
  profiles: boolean;
  visits: boolean;
  initialTab: 'visits' | 'profiles';
  initialKind?: 'outpatient';
  onBooking?: import('../PatientVisits/service').BookingLink;
  onOpenWorkstation?: (key: string) => void;
};

export default function PatientIntake({
  profiles,
  visits,
  initialTab,
  initialKind,
  onBooking,
  onOpenWorkstation,
}: Props) {
  const compact = !Grid.useBreakpoint().md;
  const [actionHost, setActionHost] = useState<HTMLDivElement | null>(null);
  const extras = {
    left: <h1 className={styles.pageTitle}>{intakeTitle}</h1>,
    right: <div ref={setActionHost} className={styles.primaryAction} />,
  };
  const [caps, setCaps] = useState<Options>();
  useEffect(() => {
    if (!visits || initialTab !== 'profiles') return;
    let active = true;
    options()
      .then((result) => {
        if (active) setCaps((previous) => previous ?? result);
      })
      .catch(() => {
        // Opening registration retries the scoped lookup and reports any permission error.
      });
    return () => {
      active = false;
    };
  }, [initialTab, visits]);
  const [detail, show] = useState<string>();
  const [consult, apply] = useState<Row>();
  const items = [
    ...(visits
      ? [
          {
            key: 'visits',
            icon: <CalendarOutlined />,
            label: '就诊登记',
            children: (
              <PatientVisits
                initialKind={initialKind}
                onCapabilities={setCaps}
                actionHost={actionHost}
                allowRegistration={profiles}
                onBooking={onBooking}
                onOpenWorkstation={onOpenWorkstation}
              />
            ),
          },
        ]
      : []),
    ...(visits && caps?.can_read_outpatient
      ? [
          {
            key: 'queue',
            label: '候诊管理',
            children: (
              <ClinicBoard
                opts={caps}
                host={actionHost}
                onDetail={show}
                onOpen={onOpenWorkstation}
              />
            ),
          },
        ]
      : []),
    ...(visits && caps?.can_read_inpatient
      ? [
          {
            key: 'ward',
            label: '住院康复',
            children: (
              <ClinicBoard
                opts={caps}
                ward
                host={actionHost}
                onDetail={show}
                onOpen={onOpenWorkstation}
                onConsult={caps.can_consult ? apply : undefined}
              />
            ),
          },
        ]
      : []),
    ...(visits && caps?.can_consult
      ? [
          {
            key: 'consult',
            label: '康复会诊',
            children: (
              <Consultations host={actionHost} onOpen={onOpenWorkstation} />
            ),
          },
        ]
      : []),
    ...(profiles
      ? [
          {
            key: 'profiles',
            icon: <IdcardOutlined />,
            label: '患者档案',
            children: (
              <PatientRegistration
                actionHost={actionHost}
                onBooking={onBooking}
                onOpenWorkstation={onOpenWorkstation}
              />
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <div className={styles.intakeShell}>
        {compact && (
          <header className={styles.mobileBar}>
            {extras.left}
            {extras.right}
          </header>
        )}
        <Tabs
          className={styles.navigation}
          animated={false}
          tabBarGutter={compact ? 6 : 22}
          tabBarExtraContent={compact ? undefined : extras}
          defaultActiveKey={initialTab}
          destroyOnHidden
          items={items}
        />
      </div>
      {detail && (
        <PatientVisits
          key={detail}
          initialKey={detail}
          detailOnly={() => show(undefined)}
          onOpenWorkstation={onOpenWorkstation}
        />
      )}
      {consult && (
        <ConsultRequest row={consult} close={() => apply(undefined)} />
      )}
    </>
  );
}
