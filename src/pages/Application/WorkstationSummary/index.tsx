import {
  AccountBookOutlined,
  ArrowRightOutlined,
  AuditOutlined,
  BarChartOutlined,
  CalendarOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CreditCardOutlined,
  ExclamationCircleFilled,
  FileDoneOutlined,
  FileTextOutlined,
  InboxOutlined,
  MedicineBoxOutlined,
  ReloadOutlined,
  RollbackOutlined,
  ScheduleOutlined,
  SolutionOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import { request } from '@umijs/max';
import { Alert, Button, Empty, Segmented, Skeleton, Tag } from 'antd';
import { useEffect, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import Operations from './Operations';
import OrderQuality from './OrderQuality';
import styles from './summary.module.css';

type Props = {
  variant: 'home' | 'drawer';
  onOpen: (itemId: string, key: string) => void;
};
type Card = {
  key: string;
  item_id: string;
  count: number | null;
  state: 'ok' | 'restricted' | 'unavailable';
};
type Summary = {
  can_view_operations?: boolean;
  can_view_order_quality?: boolean;
  jobs: string[];
  as_of: string;
  timezone: string;
  cards: Card[];
  checks: { name: string; ready: boolean; action: string }[];
};

const entries = {
  myVisits: ['今日本人门诊患者', '同一患者只计一次', '人', UserOutlined],
  visits: ['今日门诊', '今日 · 已授权就诊', '次', SolutionOutlined],
  dispatch: ['待分派', '待分派的治疗医嘱', '条', TeamOutlined],
  returned: ['退回待处理', '已退回的分派医嘱', '条', RollbackOutlined],
  plans: ['排班计划', '全部计划 · 含停用', '个', ScheduleOutlined],
  booking: ['待预约', '不限日期 · 可预约医嘱', '条', CalendarOutlined],
  tasks: ['我的治疗任务', '今日 · 含已完成', '项', MedicineBoxOutlined],
  Review: ['待提交记录', '今日 · 本人治疗记录', '条', FileDoneOutlined],
  assess: ['待评估', '本人负责的评估任务', '项', AuditOutlined],
  pending: ['待收费', '治疗记录 · 含需补资料', '条', AccountBookOutlined],
  Draft: ['待审核', '已生成草稿的收费记录', '条', FileTextOutlined],
  Unpaid: ['待收款', '未收款的收费记录', '条', CreditCardOutlined],
  PartlyPaid: ['部分收款', '已收部分款项的收费记录', '条', CreditCardOutlined],
} as const;

function CardEntry({ card, onOpen }: { card: Card; onOpen: Props['onOpen'] }) {
  const [title, scope, unit, Icon] = entries[card.key as keyof typeof entries];
  const available =
    card.state === 'ok' &&
    typeof card.count === 'number' &&
    Number.isSafeInteger(card.count) &&
    card.count >= 0 &&
    typeof card.item_id === 'string' &&
    card.item_id.trim().length > 0;
  return (
    <button
      type="button"
      className={styles.entry}
      data-tone={
        ['pending', 'Draft', 'Unpaid', 'PartlyPaid'].includes(card.key)
          ? 'billing'
          : ['myVisits', 'visits', 'assess'].includes(card.key)
            ? 'care'
            : 'schedule'
      }
      disabled={!available}
      onClick={() => onOpen(card.item_id, card.key)}
    >
      <span className={styles.label}>
        <Icon aria-hidden="true" />
        {title}
        {available && (
          <ArrowRightOutlined aria-hidden="true" className={styles.arrow} />
        )}
      </span>
      {available ? (
        <span className={styles.number}>
          {card.count}
          <small>{unit}</small>
        </span>
      ) : (
        <span className={styles.unavailable}>
          {card.state === 'restricted' ? '无查看权限' : '暂时无法统计'}
        </span>
      )}
      <span className={styles.scope}>{scope}</span>
    </button>
  );
}

type View = 'work' | 'operations' | 'quality';
type Load = Summary | 'loading' | 'denied' | 'failed' | 'expired';

export default function WorkstationSummary({ variant, onOpen }: Props) {
  const [result, setResult] = useState<Load>('loading');
  const [view, setView] = useState<View>('work');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<{ message: Summary }>(
      '/api/method/rehab.workstation_summary.get_summary',
      {
        method: 'GET',
        skipErrorHandler: true,
        signal: controller.signal,
      },
    )
      .then(({ message }) => {
        if (controller.signal.aborted) return;
        if (
          !Array.isArray(message?.cards) ||
          !Array.isArray(message.jobs) ||
          !Array.isArray(message.checks) ||
          !message.cards.every((card) => typeof card?.key === 'string') ||
          !message.jobs.every((job) => typeof job === 'string') ||
          !message.checks.every(
            (check) =>
              typeof check?.name === 'string' &&
              typeof check.ready === 'boolean' &&
              typeof check.action === 'string',
          ) ||
          typeof message.as_of !== 'string' ||
          !message.as_of ||
          typeof message.timezone !== 'string' ||
          !message.timezone
        ) {
          setResult('failed');
          return;
        }
        setResult(message);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const status = statusOf(error);
        if (status === 401) {
          setResult('expired');
          window.dispatchEvent(new Event('rehab:session-expired'));
        } else setResult(status === 403 ? 'denied' : 'failed');
      });
    return () => controller.abort();
  }, [revision]);
  if (result === 'expired' || (result === 'denied' && variant === 'home'))
    return null;
  const summary = typeof result === 'object' ? result : undefined;
  const enabled = summary?.can_view_operations === true;
  const dispatch = summary?.cards.find(
    (c) => c.key === 'dispatch' && c.state === 'ok' && c.item_id?.trim(),
  );
  const canCheck = summary?.can_view_order_quality === true && !!dispatch;
  const quality = canCheck && view === 'quality';
  const operations = enabled && view === 'operations';
  const cards =
    summary?.cards.filter((card) => Object.hasOwn(entries, card.key)) ?? [];
  const ready = summary?.checks.filter((c) => c.ready) ?? [];
  const issues = summary?.checks.filter((c) => !c.ready) ?? [];
  const loading = result === 'loading';
  const failed = result === 'failed' || result === 'denied';
  return (
    <section
      className={styles[variant]}
      aria-label="岗位概览"
      aria-busy={loading}
    >
      <ProCard
        variant={variant === 'drawer' ? 'borderless' : 'outlined'}
        className={styles.panel}
        styles={{ body: { padding: 0 } }}
      >
        <div className={styles.header}>
          <div className={styles.title}>
            {variant === 'home' && <h2>岗位概览</h2>}
            {summary?.jobs.map((job) => (
              <Tag key={job} color="cyan">
                {job}
              </Tag>
            ))}
          </div>
          {(enabled || canCheck) && (
            <Segmented<View>
              className={styles.views}
              value={operations ? 'operations' : quality ? 'quality' : 'work'}
              onChange={setView}
              options={[
                { value: 'work', label: '岗位待办', icon: <InboxOutlined /> },
                ...(canCheck
                  ? [
                      {
                        value: 'quality' as const,
                        label: '医嘱质控',
                        icon: <AuditOutlined />,
                      },
                    ]
                  : []),
                ...(enabled
                  ? [
                      {
                        value: 'operations' as const,
                        label: '运营看板',
                        icon: <BarChartOutlined />,
                      },
                    ]
                  : []),
              ]}
            />
          )}
          {!operations && !quality && (
            <Button
              aria-label={failed ? '重试岗位概览' : '刷新岗位概览'}
              icon={<ReloadOutlined />}
              loading={loading}
              onClick={() => {
                setResult('loading');
                setRevision((prev) => prev + 1);
              }}
            >
              {failed ? '重试' : '刷新'}
            </Button>
          )}
        </div>
        {loading && <Skeleton active title={false} paragraph={{ rows: 2 }} />}
        {failed && (
          <Alert
            showIcon
            type="warning"
            title={
              result === 'denied'
                ? '当前账号无法查看岗位概览'
                : '暂时无法获取岗位概览'
            }
            description={
              result === 'denied'
                ? '请联系医院管理员核对岗位和菜单权限。'
                : '请检查网络后重试，也可从菜单进入工作台。'
            }
          />
        )}
        {quality && dispatch ? (
          <>
            {!enabled && (
              <div className={styles.meta}>
                查看科室质控需「运营分析」专项授权，个人工作量还需「绩效审核」授权。
              </div>
            )}
            <OrderQuality onDispatch={(key) => onOpen(dispatch.item_id, key)} />
          </>
        ) : operations ? (
          <Operations
            routes={Object.fromEntries(
              cards
                .filter(
                  (c) =>
                    c.state === 'ok' &&
                    c.item_id?.trim() &&
                    Number.isSafeInteger(c.count) &&
                    (c.count ?? -1) >= 0,
                )
                .map((c) => [c.key, () => onOpen(c.item_id, c.key)]),
            )}
            onDispatch={
              canCheck && dispatch
                ? (key) => onOpen(dispatch.item_id, key)
                : undefined
            }
          />
        ) : (
          summary && (
            <>
              <div className={styles.meta} aria-live="polite">
                <ClockCircleOutlined aria-hidden="true" />
                <span>{summary.as_of}</span>
                <span>{summary.timezone}</span>
                <span>仅统计当前账号可见记录</span>
              </div>
              {cards.length ? (
                <div className={styles.grid}>
                  {cards.map((card) => (
                    <CardEntry key={card.key} card={card} onOpen={onOpen} />
                  ))}
                </div>
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="当前岗位暂无可用工作入口"
                />
              )}
              {summary.checks.length > 0 && (
                <section className={styles.checks} aria-label="配置检查">
                  <strong>配置检查</strong>
                  {issues.map((check) => (
                    <div key={check.name} className={styles.issue}>
                      <ExclamationCircleFilled aria-hidden="true" />
                      <div>
                        <b>{check.name}待核对</b>
                        <div>{check.action}</div>
                      </div>
                    </div>
                  ))}
                  {ready.length > 0 && (
                    <span className={styles.ready}>
                      <CheckCircleFilled aria-hidden="true" />
                      已就绪 · {ready.map((check) => check.name).join('、')}
                    </span>
                  )}
                </section>
              )}
            </>
          )
        )}
      </ProCard>
    </section>
  );
}
