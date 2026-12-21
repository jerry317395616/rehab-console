import { ThunderboltOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Checkbox,
  Flex,
  Modal,
  Segmented,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { type SearchReport, type Suggestion, suggest } from './advisor';
import { errorMessage, type OrderPlanning } from './service';

export default function AutoPlan({
  date,
  order,
  planning,
  therapist,
  locked,
  disabled,
  onApply,
}: {
  date: string;
  order: string;
  planning: OrderPlanning;
  therapist?: string;
  disabled: boolean;
  locked: { room?: string; equipment?: string[]; collaborators?: string[] };
  onApply: (slot: Suggestion) => void;
}) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(3);
  const [period, setPeriod] = useState('all');
  const [keep, setKeep] = useState(false);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{
    id: string;
    value?: SearchReport;
    error?: string;
  }>();
  const request = JSON.stringify({
    name: order,
    date,
    therapist,
    days,
    period,
    ...(keep ? locked : {}),
  });
  const key = request + '#' + attempt;
  const current = result?.id === key ? result : undefined;
  const report = current?.value;
  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = window.setTimeout(() => {
      suggest(JSON.parse(request))
        .then((value) => {
          if (active) setResult({ id: key, value });
        })
        .catch((reason) => {
          if (active) setResult({ id: key, error: errorMessage(reason) });
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, request, key]);
  return (
    <>
      <Button
        aria-label="自动排程"
        icon={<ThunderboltOutlined />}
        disabled={disabled}
        onClick={() => {
          retry((x) => x + 1);
          setOpen(true);
        }}
      >
        自动排程
      </Button>
      {open && (
        <Modal
          open
          title="自动排程"
          width={670}
          onCancel={() => setOpen(false)}
          styles={{ body: { maxHeight: '67dvh', overflow: 'auto' } }}
          footer={
            <Flex justify="space-between" gap={8} wrap>
              <Button disabled={!current} onClick={() => retry((x) => x + 1)}>
                重新计算
              </Button>
              <Button onClick={() => setOpen(false)}>返回手动预约</Button>
            </Flex>
          }
        >
          <Flex vertical gap={12}>
            <Flex align="center" gap={8} wrap>
              <Typography.Text strong>
                {planning.order.patient_name}
              </Typography.Text>
              <span>{planning.order.therapy_type}</span>
              <Tag color="cyan">{planning.duration} 分钟</Tag>
              <Typography.Text type="secondary">{order}</Typography.Text>
            </Flex>
            <Flex gap={10} wrap align="center">
              <span>{date} 起</span>
              <Segmented<number>
                aria-label="搜索天数"
                value={days}
                options={[
                  { label: '当天', value: 1 },
                  { label: '3 天', value: 3 },
                  { label: '7 天', value: 7 },
                ]}
                onChange={setDays}
              />
              <Segmented<string>
                aria-label="偏好时间"
                value={period}
                options={[
                  { label: '全天', value: 'all' },
                  { label: '上午', value: 'am' },
                  { label: '下午', value: 'pm' },
                ]}
                onChange={setPeriod}
              />
            </Flex>
            {(locked.room ||
              !!locked.equipment?.length ||
              !!locked.collaborators?.length) && (
              <Checkbox
                checked={keep}
                onChange={(e) => setKeep(e.target.checked)}
              >
                固定当前已选场地、设备及协作人员
              </Checkbox>
            )}
            <Typography.Text type="secondary">
              按生效分派和医嘱时长匹配可用资源。以下是同一次治疗的备选方案，选用后重新核验，确认前不占位。
            </Typography.Text>
            {!current && (
              <Flex gap={8} align="center" role="status">
                <Spin size="small" />
                正在核验人员、频次和资源…
              </Flex>
            )}
            {current?.error && (
              <Alert type="warning" showIcon title={current.error} />
            )}
            {report && (
              <>
                <Typography.Text type="secondary">
                  {report.first} 至 {report.last} · 已核验 {report.checked}{' '}
                  个组合
                  {report.limited
                    ? ' · 仅核验了部分组合，可缩小日期或限定资源后重查'
                    : ''}
                </Typography.Text>
                {!report.choices.length && (
                  <Alert
                    type="warning"
                    showIcon
                    title="本次未找到匹配方案"
                    description={report.reasons.join(' ')}
                  />
                )}
                {report.choices.map((item, i) => (
                  <ProCard key={item.starts_at} size="small" variant="outlined">
                    <Flex gap={12} align="center" justify="space-between" wrap>
                      <Flex vertical gap={5}>
                        <Flex gap={6} align="center" wrap>
                          <Typography.Text strong>
                            {item.starts_at.slice(0, 16)}–
                            {item.ends_at.slice(11, 16)}
                          </Typography.Text>
                          {i === 0 && <Tag color="cyan">推荐</Tag>}
                        </Flex>
                        <span>
                          责任治疗师　{item.therapist_label}　·　
                          {item.room_label}
                        </span>
                        {!!item.equipment_labels.length && (
                          <span>
                            治疗设备　{item.equipment_labels.join('、')}
                          </span>
                        )}
                        {!!item.collaborator_labels.length && (
                          <span>
                            协作治疗师　{item.collaborator_labels.join('、')}
                          </span>
                        )}
                      </Flex>
                      <Button
                        type={i === 0 ? 'primary' : 'default'}
                        disabled={disabled}
                        onClick={() => {
                          setOpen(false);
                          onApply(item);
                        }}
                      >
                        选用并核验
                      </Button>
                    </Flex>
                  </ProCard>
                ))}
              </>
            )}
          </Flex>
        </Modal>
      )}
    </>
  );
}
