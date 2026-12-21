import { history } from '@umijs/max';
import { Alert, Button, Flex, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { bookingPath } from './bookingRoute';
import styles from './dispatch.module.css';
import {
  type Action,
  actions,
  api,
  bookingStages,
  type Handoff,
} from './service';

export function HandoffNote({ row }: { row: Handoff }) {
  const stage = row.booking_stage;
  if (!stage) return null;
  const next = stage === 'first' || stage === 'followup';
  return (
    <div className={styles.handoff}>
      <Tag
        color={
          next
            ? 'cyan'
            : stage === 'blocked' || stage === 'verify'
              ? 'orange'
              : 'default'
        }
      >
        {bookingStages[stage]}
      </Tag>
      {next ? (
        <span>
          {row.responsibility} · 剩余 {row.counts.remaining} 次 ·{' '}
          {row.booking_date} 起核对时段。
          {row.can_book
            ? '预约前还需核验资源。'
            : '请由登记与预约员在治疗预约中办理。'}
        </span>
      ) : (
        <span>
          {row.booking_notice ||
            (stage === 'reserved'
              ? '计划次数已占用，请在预约记录中跟踪接单与执行。'
              : stage === 'completed'
                ? '计划次数已完成。'
                : '请核对治疗记录和医嘱次数。')}
        </span>
      )}
    </div>
  );
}

export function AssignmentReceipt({
  name,
  action,
  bookingRoute,
  onDetail,
  onClose,
}: {
  name: string;
  action: Action;
  bookingRoute?: string;
  onDetail: () => void;
  onClose: () => void;
}) {
  const [revision, retry] = useState(0);
  const [result, setResult] = useState<Handoff | 'failed'>();
  useEffect(() => {
    let active = true;
    setResult(undefined);
    api<Handoff>('get_booking_handoff', { name })
      .then((value) => {
        if (active)
          setResult(
            value?.name === name &&
              value.booking_stage &&
              Object.hasOwn(bookingStages, value.booking_stage) &&
              value.counts
              ? value
              : 'failed',
          );
      })
      .catch(() => {
        if (active) setResult('failed');
      });
    return () => {
      active = false;
    };
  }, [name, revision]);
  const path =
    result && result !== 'failed'
      ? bookingPath(bookingRoute, result)
      : undefined;
  return (
    <Alert
      showIcon
      type="success"
      closable
      onClose={onClose}
      title={name + ' · ' + actions[action] + '已完成'}
      description={
        <Flex gap={8} wrap align="center" justify="space-between">
          {result === 'failed' ? (
            <span>分派结果已保存，暂时无法核对预约进度。</span>
          ) : result ? (
            <HandoffNote row={result} />
          ) : (
            <span>正在核对预约进度…</span>
          )}
          <Flex gap={8} wrap>
            {result === 'failed' && (
              <Button size="small" onClick={() => retry((v) => v + 1)}>
                重新核对
              </Button>
            )}
            <Button size="small" onClick={onDetail}>
              查看结果
            </Button>
            {path && (
              <Button
                size="small"
                type="primary"
                onClick={() => history.push(path)}
              >
                办理本单预约
              </Button>
            )}
          </Flex>
        </Flex>
      }
    />
  );
}
