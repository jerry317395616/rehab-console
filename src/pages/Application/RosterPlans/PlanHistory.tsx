import { Alert, Button, Empty, Spin, Timeline } from 'antd';
import { useEffect, useState } from 'react';
import styles from './RosterEditor.module.css';
import { api, errorMessage } from './service';

type Event = { name: string; creation: string; actor: string; content: string };
export default function PlanHistory({ name }: { name: string }) {
  const [rows, setRows] = useState<Event[]>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setRows(undefined);
    setError('');
    api<Event[]>('get_history', { name })
      .then((value) => {
        if (current) setRows(value);
      })
      .catch((reason) => {
        if (current) setError(errorMessage(reason));
      });
    return () => {
      current = false;
    };
  }, [name, attempt]);
  if (error)
    return (
      <Alert
        type="error"
        title={error}
        action={<Button onClick={() => setAttempt((n) => n + 1)}>重试</Button>}
      />
    );
  if (!rows) return <Spin aria-label="加载操作记录" />;
  if (!rows.length)
    return (
      <Empty description="暂无操作记录" image={Empty.PRESENTED_IMAGE_SIMPLE} />
    );
  return (
    <Timeline
      className={styles.timeline}
      orientation="vertical"
      items={rows.map((row) => ({
        key: row.name,
        content: (
          <article>
            <div>
              <strong>{row.actor}</strong>
              <time>{row.creation.slice(0, 19)}</time>
            </div>
            <p>{row.content}</p>
          </article>
        ),
      }))}
    />
  );
}
