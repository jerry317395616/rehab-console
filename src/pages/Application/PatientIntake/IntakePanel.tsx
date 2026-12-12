import { ProCard } from '@ant-design/pro-components';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import queue from '../QueueWorkspace.module.css';
import { ClinicalTitle } from './ClinicalSection';
import styles from './intake.module.css';

export default function IntakePanel({
  icon,
  title,
  context,
  action,
  actionHost,
  children,
}: {
  icon: ReactNode;
  title: string;
  context?: ReactNode;
  action?: ReactNode;
  actionHost?: HTMLDivElement | null;
  children: ReactNode;
}) {
  return (
    <ProCard
      variant="outlined"
      className={
        actionHost === undefined
          ? styles.panel
          : [styles.workspacePanel, queue.workspacePanel].join(' ')
      }
      styles={{ body: { padding: 0 } }}
    >
      {actionHost === undefined ? (
        <header className={styles.header}>
          <div>
            <h2>
              <ClinicalTitle icon={icon}>{title}</ClinicalTitle>
            </h2>
            {context && <div className={styles.context}>{context}</div>}
          </div>
          {action}
        </header>
      ) : (
        actionHost && createPortal(action, actionHost)
      )}
      {children}
    </ProCard>
  );
}
