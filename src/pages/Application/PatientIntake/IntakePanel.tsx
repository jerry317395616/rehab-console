import { ProCard } from '@ant-design/pro-components';
import type { ReactNode } from 'react';
import { ClinicalTitle } from './ClinicalSection';
import styles from './intake.module.css';

export default function IntakePanel({
  icon,
  title,
  context,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  context?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ProCard
      variant="outlined"
      className={styles.panel}
      styles={{ body: { padding: 0 } }}
    >
      <header className={styles.header}>
        <div>
          <h2>
            <ClinicalTitle icon={icon}>{title}</ClinicalTitle>
          </h2>
          {context && <div className={styles.context}>{context}</div>}
        </div>
        {action}
      </header>
      {children}
    </ProCard>
  );
}
