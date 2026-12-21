import { Alert, Button, Flex, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { type BookingReceipt, type Order, read } from './service';

export function ConfirmedBooking({
  receipt,
  onClose,
  onView,
  onContinue,
}: {
  receipt: BookingReceipt;
  onClose: () => void;
  onView: () => void;
  onContinue: (order: Order) => void;
}) {
  const [next, setNext] = useState<Order | 'failed'>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setNext(undefined);
    read<{ data: Order[] }>('pending_orders', {
      keyword: receipt.order,
      stage: 'followup',
      current: 1,
      page_size: 5,
    })
      .then(({ data }) => {
        const match = data.find(
          (o) =>
            o.name === receipt.order &&
            !o.reason &&
            o.booking_stage === 'followup' &&
            (o.counts.remaining ?? 0) > 0,
        );
        if (active) setNext(match);
      })
      .catch(() => {
        if (active) setNext('failed');
      });
    return () => {
      active = false;
    };
  }, [receipt.order, attempt]);
  return (
    <Alert
      showIcon
      type="success"
      title={receipt.reused ? '此预约已处理，未重复创建任务' : '治疗预约已确认'}
      description={
        <Flex align="center" gap={8} wrap justify="space-between">
          <Typography.Text>
            {receipt.series && (
              <>
                <strong>疗程预约 {receipt.series.created} 次</strong> · 批次{' '}
                {receipt.series.reference}
                {receipt.series.skipped.length > 0 && (
                  <> · 已跳过 {receipt.series.skipped.join('、')}</>
                )}
                <br />
                首个
              </>
            )}
            治疗任务 {receipt.name} · {receipt.starts_at.slice(0, 16)} 至{' '}
            {receipt.ends_at.slice(11, 16)} · {receipt.therapist_label}
            {next === 'failed' ? ' · 续约状态暂未取得，请勿重复提交。' : ''}
          </Typography.Text>
          <Flex gap={8} wrap>
            <Button size="small" onClick={onView}>
              查看预约
            </Button>
            {next === 'failed' ? (
              <Button size="small" onClick={() => retry((n) => n + 1)}>
                重新核对余量
              </Button>
            ) : (
              next && (
                <Button
                  size="small"
                  type="primary"
                  onClick={() => onContinue(next)}
                >
                  继续预约本医嘱（余 {next.counts.remaining} 次）
                </Button>
              )
            )}
          </Flex>
        </Flex>
      }
      closable={{ onClose }}
    />
  );
}
