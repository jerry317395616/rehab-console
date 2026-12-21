import {
  CheckCircleFilled,
  ClockCircleOutlined,
  ReloadOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Empty,
  Flex,
  Input,
  type InputRef,
  message as notification,
  Pagination,
  Popconfirm,
  Segmented,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
  theme,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { type AlertMatch, type Suggestion, waitAlerts } from './advisor';
import {
  type Choice,
  changeWait,
  errorMessage,
  type Order,
  read,
} from './service';

type Props = {
  selectedOrder?: string;
  selectedDuration?: number;
  onSelect: (order: Order, suggestion?: Suggestion) => void;
  onTherapists?: (choices: Choice[]) => void;
  revision: number;
  initialOrder?: string;
  patient?: string;
  onClearPatient?: () => void;
  company?: string;
  department?: string;
  therapist?: string;
  disabled?: boolean;
};

type Stage = NonNullable<Order['booking_stage']>;
type Result = {
  data: Order[];
  total: number;
  therapists: Choice[];
  waiting_count?: number;
  stage_counts?: Record<Stage, number>;
};
type QueueError = { kind: 'scope' } | { kind: 'request'; message: string };
const pageSize = 5;

export default function OrderQueue({
  selectedOrder,
  selectedDuration,
  onSelect,
  onTherapists,
  revision,
  initialOrder = '',
  patient,
  onClearPatient,
  company,
  department,
  therapist,
  disabled,
}: Props) {
  const { token } = theme.useToken();
  const [message, feedback] = notification.useMessage();
  const search = useRef<InputRef>(null);
  const [input, setInput] = useState(initialOrder);
  const [keyword, setKeyword] = useState(initialOrder);
  const [stage, setStage] = useState<Stage | 'waiting' | ''>('');
  const [showAll, setShowAll] = useState(false);
  const includeBlocked = showAll || stage === 'blocked';
  const [hasGroups, setHasGroups] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const scope = JSON.stringify([
    patient,
    company,
    department,
    therapist,
    keyword,
    includeBlocked,
    stage,
  ]);
  const [paging, setPaging] = useState({ scope: '', page: 1 });
  const page = scope === paging.scope ? paging.page : 1;
  const [result, setResult] = useState<Result>();
  const [notice, setNotice] = useState<{
    matches?: AlertMatch[];
    error?: string;
  }>();
  const [error, setError] = useState<QueueError>();
  const [loading, setLoading] = useState(true);
  const publishTherapists = useRef(onTherapists);
  useEffect(() => {
    publishTherapists.current = onTherapists;
  }, [onTherapists]);

  useEffect(() => {
    setInput(initialOrder);
    setKeyword(initialOrder);
  }, [initialOrder]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    let timer: number | undefined;
    setNotice(undefined);
    setResult(undefined);
    setError(undefined);
    read<Result>('pending_orders', {
      ...(patient ? { patient } : {}),
      company,
      department,
      therapist,
      keyword,
      include_blocked: Number(includeBlocked),
      ...(stage ? { stage } : {}),
      current: page,
      page_size: pageSize,
    })
      .then((next) => {
        if (!active) return;
        const lastPage = Math.max(1, Math.ceil(next.total / pageSize));
        if (page > lastPage) {
          setPaging({ scope, page: lastPage });
          return;
        }
        setHasGroups(!!next.stage_counts);
        setResult(next);
        publishTherapists.current?.(next.therapists);
        if (next.waiting_count) {
          timer = window.setTimeout(() => {
            waitAlerts({
              patient,
              company,
              department,
              therapist,
              keyword,
              current: stage === 'waiting' ? page : 1,
            })
              .then(({ matches }) => {
                if (active) setNotice({ matches });
              })
              .catch(() => {
                if (active) setNotice({ error: '候补核验未完成，可刷新重查' });
              });
          }, 350);
        }
      })
      .catch((reason) => {
        if (!active) return;
        setError(
          reason?.response?.data?.exc_type === 'BookingSearchLimitError'
            ? { kind: 'scope' }
            : { kind: 'request', message: errorMessage(reason) },
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    patient,
    company,
    department,
    therapist,
    keyword,
    includeBlocked,
    stage,
    page,
    scope,
    revision,
    refresh,
  ]);

  const reload = () => setRefresh((previous) => previous + 1);
  return (
    <ProCard
      className="rehab-booking-queue"
      variant="outlined"
      size="small"
      title={
        <Space size={6}>
          {feedback}
          待预约医嘱
          {result && (
            <Tag variant="filled" style={{ margin: 0, borderRadius: 12 }}>
              {result.total}
            </Tag>
          )}
        </Space>
      }
      extra={
        <Button
          type="text"
          size="small"
          aria-label="刷新待预约医嘱"
          title="刷新待预约医嘱"
          icon={<ReloadOutlined spin={loading} />}
          onClick={reload}
          disabled={loading}
        />
      }
      styles={{ body: { padding: 12 } }}
    >
      <Flex vertical gap={8}>
        {patient && (
          <Button
            size="small"
            title="清除患者筛选"
            disabled={disabled}
            onClick={onClearPatient}
          >
            患者编号 {patient} ×
          </Button>
        )}
        <Input.Search
          ref={search}
          aria-label="搜索待预约医嘱"
          placeholder="患者、医嘱号或治疗项目"
          value={input}
          maxLength={100}
          allowClear
          onChange={(event) => {
            setInput(event.target.value);
            if (!event.target.value) setKeyword('');
          }}
          onSearch={(value) => setKeyword(value.trim())}
        />
        {hasGroups ? (
          <Segmented<Stage | 'waiting' | ''>
            block
            size="small"
            aria-label="预约办理进度"
            options={[
              { value: '', label: '待约' },
              {
                value: 'waiting',
                label: '候补 ' + (result?.waiting_count ?? '…'),
              },
              {
                value: 'first',
                label: '首约 ' + (result?.stage_counts?.first ?? '…'),
              },
              {
                value: 'followup',
                label: '续约 ' + (result?.stage_counts?.followup ?? '…'),
              },
              {
                value: 'blocked',
                label: '受阻 ' + (result?.stage_counts?.blocked ?? '…'),
              },
            ]}
            value={stage}
            onChange={(next) => {
              setShowAll(false);
              setStage(next);
            }}
          />
        ) : (
          <Flex align="center" justify="space-between">
            <Typography.Text type="secondary">显示暂不可约</Typography.Text>
            <Switch
              size="small"
              aria-label="显示暂不可约医嘱"
              checked={includeBlocked}
              onChange={setShowAll}
            />
          </Flex>
        )}
        {!!result?.waiting_count && (
          <Flex role="status" align="center" gap={6} wrap>
            {notice?.error ? (
              <Typography.Text type="warning">{notice.error}</Typography.Text>
            ) : notice?.matches?.length ? (
              <Button
                type="link"
                size="small"
                style={{ height: 'auto', whiteSpace: 'normal' }}
                disabled={disabled}
                onClick={() => {
                  if (stage === 'waiting') reload();
                  else setStage('waiting');
                }}
              >
                {stage === 'waiting' ? '本页' : '候补首页'}有{' '}
                {notice.matches.length} 条可补位 ·{' '}
                {stage === 'waiting' ? '重新核验' : '去核对'}
              </Button>
            ) : (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {notice
                  ? stage === 'waiting'
                    ? '本页候补暂未匹配，仍可手动查找'
                    : '候补首页暂未匹配'
                  : '正在核验候补时段…'}
              </Typography.Text>
            )}
          </Flex>
        )}
        {error?.kind === 'scope' ? (
          <Alert
            type="warning"
            showIcon
            title="请缩小待预约医嘱范围"
            description="候选医嘱超过 500 条。请输入患者、医嘱号或治疗项目，或在「筛选」中选择机构、科室。"
            action={
              <Button size="small" onClick={() => search.current?.focus()}>
                搜索医嘱
              </Button>
            }
          />
        ) : error ? (
          <Alert
            type="error"
            showIcon
            title="待预约医嘱加载失败"
            description={error.message}
            action={
              <Button
                size="small"
                aria-label="重新加载待预约医嘱"
                onClick={reload}
              >
                重试
              </Button>
            }
          />
        ) : loading ? (
          <Flex
            align="center"
            justify="center"
            style={{ minHeight: 116 }}
            aria-label="正在加载待预约医嘱"
          >
            <Spin />
          </Flex>
        ) : result?.data.length ? (
          <Flex
            vertical
            gap={8}
            aria-label="待预约医嘱列表"
            className="rehab-booking-orders"
          >
            {result.data.map((order) => {
              const selected = selectedOrder === order.name;
              const match = notice?.matches?.find(
                (m) => m.name === order.name && m.wait === order.wait?.name,
              );
              const duration =
                (selected ? selectedDuration : undefined) ?? order.duration;
              return (
                <Flex
                  key={order.name}
                  vertical
                  style={{
                    border: `1px solid ${selected ? token.colorPrimary : token.colorBorderSecondary}`,
                    borderRadius: token.borderRadiusLG,
                    background: selected
                      ? token.colorPrimaryBg
                      : token.colorBgContainer,
                    padding: 4,
                  }}
                >
                  <Button
                    block
                    type="text"
                    aria-label={`${order.patient_name}，${order.therapy_type}，${order.name}`}
                    aria-pressed={selected}
                    disabled={
                      Boolean(order.reason) ||
                      order.booking_stage === 'blocked' ||
                      !order.counts.remaining ||
                      disabled
                    }
                    onClick={() => onSelect(order)}
                    style={{
                      padding: 7,
                      height: 'auto',
                      whiteSpace: 'normal',
                      textAlign: 'start',
                    }}
                  >
                    <Flex
                      component="span"
                      vertical
                      gap={4}
                      style={{ width: '100%', minWidth: 0 }}
                    >
                      <Flex
                        component="span"
                        align="center"
                        justify="space-between"
                        gap={5}
                      >
                        <Typography.Text
                          strong
                          ellipsis={{ tooltip: order.patient_name }}
                          style={{ flex: 1 }}
                        >
                          {selected && (
                            <CheckCircleFilled
                              style={{
                                marginInlineEnd: 5,
                                color: token.colorPrimary,
                              }}
                            />
                          )}
                          {order.patient_name}
                        </Typography.Text>
                        {order.booking_stage && !order.reason && (
                          <Tag
                            variant="filled"
                            color={
                              order.booking_stage === 'first'
                                ? 'cyan'
                                : 'geekblue'
                            }
                            style={{ margin: 0 }}
                          >
                            {order.booking_stage === 'first' ? '首约' : '续约'}
                          </Tag>
                        )}
                        <Tag
                          color={order.reason ? 'default' : 'blue'}
                          variant="filled"
                          style={{ margin: 0 }}
                        >
                          {order.counts.remaining == null
                            ? '次数待核对'
                            : `剩余 ${order.counts.remaining} 次`}
                        </Tag>
                      </Flex>
                      <Typography.Text
                        ellipsis={{ tooltip: order.therapy_type }}
                      >
                        {order.therapy_type}
                      </Typography.Text>
                      <Flex component="span" gap={8} align="center" wrap>
                        <Typography.Text
                          type="secondary"
                          style={{ fontSize: token.fontSizeSM }}
                        >
                          <UserOutlined />{' '}
                          {order.assigned_to
                            ? order.therapist_label || order.assigned_to
                            : '待分派治疗师'}
                        </Typography.Text>
                        {duration != null && duration > 0 && (
                          <Typography.Text
                            type="secondary"
                            style={{ fontSize: token.fontSizeSM }}
                          >
                            <ClockCircleOutlined /> {duration} 分钟
                          </Typography.Text>
                        )}
                      </Flex>
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: token.fontSizeSM }}
                      >
                        有效期{' '}
                        {order.end_date
                          ? `${order.start_date} 至 ${order.end_date}`
                          : `${order.start_date} 起`}
                      </Typography.Text>
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: token.fontSizeSM }}
                      >
                        {order.name}
                        {order.booking_stage === 'followup' &&
                          !order.reason && (
                            <span>
                              {' '}
                              · 已约 {order.counts.reserved} · 完成{' '}
                              {order.counts.completed}
                            </span>
                          )}
                      </Typography.Text>
                      {order.assignment_from && !order.reason && (
                        <Typography.Text
                          type="secondary"
                          style={{ fontSize: token.fontSizeSM }}
                        >
                          分派生效 {order.assignment_from.slice(0, 16)}
                        </Typography.Text>
                      )}
                    </Flex>
                  </Button>
                  {match && !order.reason && (
                    <Button
                      type="link"
                      size="small"
                      disabled={disabled}
                      style={{
                        height: 'auto',
                        whiteSpace: 'normal',
                        textAlign: 'left',
                      }}
                      onClick={() => onSelect(order, match.slot)}
                    >
                      可补位 · {match.slot.starts_at.slice(5, 16)} · 选用并核验
                    </Button>
                  )}
                  {order.wait && (
                    <Flex
                      align="center"
                      justify="space-between"
                      wrap
                      style={{ padding: '2px 8px 6px' }}
                    >
                      <Typography.Text
                        type="secondary"
                        style={{ fontSize: token.fontSizeSM }}
                      >
                        候补 · 期望 {order.wait.date}
                      </Typography.Text>
                      <Popconfirm
                        title="撤回该医嘱的候补登记？"
                        description={
                          order.patient_name +
                          ' · ' +
                          order.therapy_type +
                          ' · ' +
                          order.wait.date
                        }
                        okText="撤回候补"
                        cancelText="取消"
                        onConfirm={async () => {
                          if (!order.wait) return;
                          try {
                            await changeWait({
                              name: order.name,
                              action: 'withdraw',
                              wait: order.wait.name,
                            });
                            message.success(
                              '候补已撤回，医嘱及已有预约保持不变',
                            );
                          } catch (reason) {
                            message.error(errorMessage(reason));
                          } finally {
                            setRefresh((n) => n + 1);
                          }
                        }}
                      >
                        <Button size="small" type="link" disabled={disabled}>
                          撤回候补
                        </Button>
                      </Popconfirm>
                    </Flex>
                  )}
                  {order.reason && (
                    <Typography.Text
                      type="warning"
                      style={{
                        padding: '2px 8px 6px',
                        fontSize: token.fontSizeSM,
                      }}
                    >
                      暂不可约 · {order.reason}
                    </Typography.Text>
                  )}
                </Flex>
              );
            })}
          </Flex>
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              stage === 'waiting'
                ? '暂无候补，时段不足时可登记下一次治疗需求'
                : stage === 'blocked'
                  ? '暂无受阻医嘱'
                  : stage
                    ? '当前分类暂无待预约医嘱'
                    : result?.stage_counts?.blocked
                      ? '暂无可办医嘱，可切换「受阻」查看原因'
                      : keyword || company || department || therapist
                        ? '当前条件下没有待预约医嘱'
                        : '暂无待预约医嘱'
            }
          />
        )}
        {result && result.total > pageSize && (
          <Pagination
            size="small"
            align="center"
            current={page}
            pageSize={pageSize}
            total={result.total}
            showSizeChanger={false}
            simple={{ readOnly: true }}
            onChange={(nextPage) => setPaging({ scope, page: nextPage })}
          />
        )}
      </Flex>
    </ProCard>
  );
}
