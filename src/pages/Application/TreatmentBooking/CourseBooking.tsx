import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Checkbox,
  Flex,
  InputNumber,
  Modal,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import {
  type BookingReceipt,
  type CoursePreview,
  confirmCourse,
  errorMessage,
  type NewSlot,
  type OrderPlanning,
  previewCourse,
} from './service';

const week = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export default function CourseBooking({
  order,
  planning,
  slot,
  onClose,
  onBooked,
  onSavingChange,
}: {
  order: string;
  planning: OrderPlanning;
  slot: NewSlot;
  onClose: () => void;
  onBooked: (receipt: BookingReceipt) => void;
  onSavingChange?: (saving: boolean) => void;
}) {
  const { therapist_label, starts_at, ends_at, ...resources } = slot;
  const first = dayjs(starts_at);
  const weekday = (first.day() + 6) % 7;
  const end = first.add(366, 'day').format('YYYY-MM-DD');
  const last =
    planning.order.end_date && planning.order.end_date < end
      ? planning.order.end_date
      : end;
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [count, setCount] = useState<number | null>(
    Math.min(
      10,
      planning.counts.remaining,
      dayjs(last).diff(first.startOf('day'), 'day') + 1,
    ),
  );
  const [skip, setSkip] = useState(false);
  const [preview, setPreview] = useState<CoursePreview>();
  const [reviewed, setReviewed] = useState(false);
  const [problem, setProblem] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const request = useRef<{ token: string; id: string }>(undefined);
  const dates: string[] = [];
  for (
    let d = first;
    d.format('YYYY-MM-DD') <= last && dates.length < 50;
    d = d.add(1, 'day')
  ) {
    if (days.includes((d.day() + 6) % 7)) dates.push(d.format('YYYY-MM-DD'));
  }
  const max = Math.min(dates.length, planning.counts.remaining);
  const valid =
    !!count && Number.isInteger(count) && count >= 2 && count <= max;
  const targets = new Set([resources.room, ...resources.equipment_list]);
  const labels = [
    ...planning.resources
      .filter((r) => targets.has(r.name))
      .map((r) => r.resource_name),
    ...planning.therapists
      .filter((p) => resources.collaborators.includes(p.name))
      .map((p) => p.full_name || p.name),
  ];

  function reset() {
    setPreview(undefined);
    setReviewed(false);
    setProblem('');
  }

  async function submit() {
    if (
      !valid ||
      busy.current ||
      (preview && (!reviewed || !preview.can_confirm))
    )
      return;
    const course = {
      plan: { ...resources, rehab_order: order, risk_acknowledged: 1 },
      start_date: dates[0],
      end_date: dates[count - 1],
      starts_at: starts_at.slice(11, 16),
      ends_at: ends_at.slice(11, 16),
      weekdays: days,
      count,
      skip_conflicts: skip,
    };
    busy.current = true;
    setPending(true);
    setProblem('');
    onSavingChange?.(true);
    try {
      if (!preview) {
        setPreview(await previewCourse(course));
        return;
      }
      if (request.current?.token !== preview.preview_token)
        request.current = {
          token: preview.preview_token,
          id: crypto.randomUUID(),
        };
      const saved = await confirmCourse({
        course,
        preview_token: preview.preview_token,
        request_id: request.current.id,
      });
      const booked = preview.rows.find((row) => row.available);
      if (!booked || !saved.tasks.length)
        throw Error('请刷新预约记录核对办理结果。');
      onBooked({
        order,
        name: saved.tasks[0],
        starts_at: booked.starts_at,
        ends_at: booked.ends_at,
        therapist_label,
        reused: saved.reused,
        series: {
          reference: saved.reference,
          created: saved.created,
          skipped: saved.skipped.map((row) => row.starts_at.slice(0, 10)),
        },
      });
    } catch (reason) {
      setReviewed(false);
      setProblem(errorMessage(reason));
    } finally {
      busy.current = false;
      setPending(false);
      onSavingChange?.(false);
    }
  }

  return (
    <Modal
      open
      title="疗程预约"
      width={720}
      onCancel={onClose}
      closable={!pending}
      mask={{ closable: false }}
      keyboard={!pending}
      styles={{ body: { maxHeight: '65dvh', overflow: 'auto' } }}
      footer={
        <Flex justify="end" wrap gap={8}>
          <Button disabled={pending} onClick={onClose}>
            取消
          </Button>
          {preview && (
            <Button disabled={pending} onClick={reset}>
              重新核验
            </Button>
          )}
          <Button
            type="primary"
            loading={pending}
            disabled={
              !valid || (!!preview && (!reviewed || !preview.can_confirm))
            }
            onClick={submit}
          >
            {preview ? '确认预约 ' + preview.available + ' 次' : '逐次核验'}
          </Button>
        </Flex>
      }
    >
      <Flex vertical gap={12}>
        <ProCard size="small" variant="outlined">
          <Flex vertical gap={6}>
            <Flex align="center" gap={8} wrap>
              <Typography.Text strong>
                {planning.order.patient_name}
              </Typography.Text>
              <span>{planning.order.therapy_type}</span>
              <Tag color="cyan">剩余 {planning.counts.remaining} 次</Tag>
              <span>{order}</span>
            </Flex>
            <span>
              {dates[0]} 起 · {starts_at.slice(11, 16)}–{ends_at.slice(11, 16)}{' '}
              · {therapist_label} · {labels.join('、')}
            </span>
            {planning.order.clinical_notes && (
              <Typography.Text>
                医嘱注意事项　{planning.order.clinical_notes}
              </Typography.Text>
            )}
          </Flex>
        </ProCard>
        <Flex align="center" gap={8} wrap>
          <strong>重复星期</strong>
          <Checkbox.Group
            value={days}
            disabled={pending}
            options={week.map((label, value) => ({
              label,
              value,
              disabled: value === weekday || pending,
            }))}
            onChange={(v) => {
              reset();
              setDays(v.map(Number).sort());
            }}
          />
        </Flex>
        <Flex align="center" wrap gap={10}>
          <strong>预约次数</strong>
          <InputNumber
            aria-label="疗程预约次数"
            disabled={pending}
            min={2}
            max={Math.max(2, max)}
            precision={0}
            value={count}
            onChange={(v) => {
              reset();
              setCount(v);
            }}
          />
          <Typography.Text type={valid ? 'secondary' : 'warning'}>
            {valid
              ? '含首日，预计至 ' + dates[count - 1]
              : '当前星期和医嘱范围最多可约 ' + max + ' 次，请调整星期或次数。'}
          </Typography.Text>
        </Flex>
        <Checkbox
          disabled={pending}
          checked={skip}
          onChange={(e) => {
            reset();
            setSkip(e.target.checked);
          }}
        >
          仅预约核验通过的日期，跳过冲突日且不顺延
        </Checkbox>
        {preview && (
          <>
            <Alert
              showIcon
              type={
                preview.available < preview.rows.length ? 'warning' : 'success'
              }
              title={`可约 ${preview.available} 次 · 冲突 ${preview.rows.length - preview.available} 次 · ${preview.timezone}`}
              description={
                preview.can_confirm
                  ? '尚未占位，提交时将再次核验。'
                  : '请调整星期、次数或时段，也可勾选跳过冲突日后重新核验。'
              }
            />
            <ProTable<CoursePreview['rows'][number]>
              cardProps={false}
              size="small"
              options={false}
              search={false}
              toolBarRender={false}
              dataSource={preview.rows}
              rowKey="starts_at"
              pagination={false}
              scroll={{ y: 220 }}
              columns={[
                {
                  title: '治疗日期',
                  width: 112,
                  render: (_, r) => r.starts_at.slice(0, 10),
                },
                {
                  title: '核验结果',
                  render: (_, r) => (
                    <>
                      <Tag color={r.available ? 'success' : 'warning'}>
                        {r.available ? '可约' : skip ? '跳过' : '冲突'}
                      </Tag>
                      {!r.available && r.reason}
                    </>
                  ),
                },
              ]}
            />
            {preview.can_confirm && (
              <Checkbox
                disabled={pending}
                checked={reviewed}
                onChange={(e) => setReviewed(e.target.checked)}
              >
                已逐次核对预约安排、冲突处理及医嘱注意事项
              </Checkbox>
            )}
          </>
        )}
        {problem && (
          <Alert
            type="error"
            showIcon
            title={problem}
            description={
              preview
                ? '请核对预约记录。重试将使用同一请求编号，条件变化时请重新核验。'
                : undefined
            }
          />
        )}
      </Flex>
    </Modal>
  );
}
