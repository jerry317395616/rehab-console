import { CalendarOutlined, IdcardOutlined } from '@ant-design/icons';
import { Tabs } from 'antd';
import { useState } from 'react';
import PatientRegistration from '../PatientRegistration';
import PatientVisits from '../PatientVisits';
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
  const [actionHost, setActionHost] = useState<HTMLDivElement | null>(null);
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
                actionHost={actionHost}
                allowRegistration={profiles}
                onBooking={onBooking}
                onOpenWorkstation={onOpenWorkstation}
              />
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
    <Tabs
      className={styles.navigation}
      animated={false}
      tabBarExtraContent={{
        left: <h1 className={styles.pageTitle}>{intakeTitle}</h1>,
        right: <div ref={setActionHost} className={styles.primaryAction} />,
      }}
      defaultActiveKey={initialTab}
      destroyOnHidden
      items={items}
    />
  );
}
