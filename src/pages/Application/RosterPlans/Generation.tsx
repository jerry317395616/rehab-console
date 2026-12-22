import { CheckOutlined, ScheduleOutlined } from '@ant-design/icons';
import {
  ModalForm,
  ProFormDateRangePicker,
  ProFormSelect,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { history } from '@umijs/max';
import { Alert, Button, Form, Result, Tag } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import calendar from '../DateRange.module.css';
import { OpsDetailTable, OpsReview, OpsSection } from '../OpsWorkspace';
import useConfirmFormClose from '../useConfirmFormClose';
import styles from './roster.module.css';
import {
  api,
  errorMessage,
  kinds,
  mutate,
  type Plan,
  type Preview,
  type PreviewRow,
  type RosterLinks,
  statuses,
} from './service';

type Tab = 'slots' | 'people' | 'generated';
const routeLabels: Partial<
  Record<NonNullable<PreviewRow['issue_detail']>['target'], string>
> = {
  roster_details: '查看排班明细',
  qualifications: '查看人员项目对照',
  tasks: '查看治疗任务',
  bookings: '查看治疗预约',
};
type Receipt = { created: number; skipped: number; shifts: number };
export default function Generation({
  name,
  weekStart,
  projectNotice,
  links,
  onClose,
  onSaved,
  onOpenPlan,
}: {
  name: string;
  weekStart?: string;
  projectNotice?: string;
  links: RosterLinks;
  onClose: () => void;
  onSaved: () => void;
  onOpenPlan: (tab: Tab) => void;
}) {
  const [form] = Form.useForm();
  const [plan, setPlan] = useState<Plan>();
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState<'preview' | 'confirm'>();
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState('all');
  const busy = useRef(false);
  const dirty = useRef(false);
  const requestClose = useConfirmFormClose();
  useEffect(() => {
    let active = true;
    api<Plan>('get_plan', { name })
      .then((value) => {
        if (!active) return;
        setPlan(value);
        setError('');
        const earliest = dayjs(
          dayjs(value.starts_on).isAfter(value.site_today, 'day')
            ? value.starts_on
            : value.site_today,
        );
        const week = weekStart ? dayjs(weekStart) : undefined;
        const inWeek =
          week &&
          !week.isAfter(value.ends_on, 'day') &&
          !week.add(6, 'day').isBefore(earliest, 'day');
        const start = inWeek && week.isAfter(earliest, 'day') ? week : earliest;
        const last = (inWeek ? week : start).add(6, 'day');
        const end = last.isAfter(value.ends_on, 'day')
          ? dayjs(value.ends_on)
          : last;
        form.setFieldsValue({
          dates: end.isBefore(start, 'day') ? undefined : [start, end],
          therapists: value.people
            .map((person) => person.therapist)
            .filter(Boolean),
        });
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [name, form, attempt, weekStart]);
  function leave(next: () => void) {
    if (!busy.current)
      requestClose(dirty.current && !receipt, '离开并放弃本次生成设置？', next);
  }
  async function confirm() {
    if (!preview?.can_confirm || busy.current) return;
    busy.current = true;
    setPhase('confirm');
    setError('');
    try {
      const outcome = await mutate<Receipt>('confirm_generation', {
        token: preview.token,
      });
      setReceipt(outcome);
      setPreview(undefined);
      dirty.current = false;
      onSaved();
    } catch (cause) {
      const status = statusOf(cause);
      if (!status || [502, 503, 504].includes(status)) {
        setError('尚未收到生成结果。请再次点击「确认生成」以核对同一次请求。');
      } else {
        setError(
          errorMessage(
            cause,
            '请重新预览后确认。如仍无法生成，请核对当前账号的排班权限。',
          ),
        );
        setPreview(undefined);
      }
    } finally {
      busy.current = false;
      setPhase(undefined);
    }
  }
  function openIssue(row: PreviewRow) {
    const detail = row.issue_detail;
    const target = detail?.target;
    const route = target && links[target];
    if (route) {
      leave(() => {
        onClose();
        const query = new URLSearchParams({
          day: row.work_date,
          keyword: row.person,
        });
        if (target === 'roster_details') history.push(`${route}?${query}`);
        else if (target === 'tasks' || target === 'bookings')
          history.push(`${route}?date=${encodeURIComponent(row.work_date)}`);
        else history.push(route);
      });
      return;
    }
    leave(() =>
      onOpenPlan(
        target === 'people' || target === 'qualifications' ? 'people' : 'slots',
      ),
    );
  }
  return (
    <ModalForm
      name="roster-generation"
      title={receipt ? '生成结果' : '生成排班'}
      open
      form={form}
      loading={loading}
      width="min(920px, 100vw)"
      modalProps={{
        destroyOnHidden: true,
        closable: !phase,
        keyboard: !phase,
        mask: { closable: !phase },
      }}
      onOpenChange={(open) => {
        if (!open) leave(onClose);
      }}
      scrollToFirstError={{ block: 'center', focus: true }}
      onValuesChange={() => {
        dirty.current = true;
        setPreview(undefined);
        setError('');
      }}
      submitter={{
        render: () => (
          <div className={styles.footer}>
            <Button disabled={Boolean(phase)} onClick={() => leave(onClose)}>
              关闭
            </Button>
            {receipt ? (
              plan?.can_view_generated && (
                <Button type="primary" onClick={() => onOpenPlan('generated')}>
                  查看生成明细
                </Button>
              )
            ) : (
              <>
                {plan?.can_generate && (
                  <Button
                    type={preview?.can_confirm ? 'default' : 'primary'}
                    disabled={loading || Boolean(phase)}
                    loading={phase === 'preview'}
                    onClick={() => form.submit()}
                  >
                    {preview ? '重新预览' : '预览排班'}
                  </Button>
                )}
                {preview?.can_confirm && (
                  <Button
                    type="primary"
                    loading={phase === 'confirm'}
                    disabled={Boolean(phase)}
                    onClick={confirm}
                  >
                    确认生成
                  </Button>
                )}
              </>
            )}
          </div>
        ),
      }}
      onFinish={async (values) => {
        if (!plan?.can_generate || busy.current) return false;
        busy.current = true;
        setPhase('preview');
        setError('');
        setPreview(undefined);
        try {
          const result = await mutate<Preview>('preview_generation', {
            name,
            modified: plan.modified,
            starts_on: values.dates[0],
            ends_on: values.dates[1],
            therapists: values.therapists,
            reason: values.reason.trim(),
          });
          setPreview(result);
          setFilter(result.counts.Blocked ? 'Blocked' : 'all');
        } catch (cause) {
          setError(errorMessage(cause));
        } finally {
          busy.current = false;
          setPhase(undefined);
        }
        return false;
      }}
    >
      {receipt ? (
        <div className={styles.receipt} role="status">
          <CheckOutlined className={styles.receiptIcon} />
          <h3>已生成 {receipt.created} 条排班明细</h3>
          <p>
            {plan?.plan_title} · 跳过 {receipt.skipped} 条
          </p>
        </div>
      ) : (
        <>
          {error && (
            <Alert
              type="error"
              showIcon
              title={error}
              action={
                <Button
                  size="small"
                  disabled={Boolean(phase)}
                  onClick={() =>
                    leave(() => {
                      dirty.current = false;
                      setPreview(undefined);
                      setPlan(undefined);
                      setLoading(true);
                      setError('');
                      setAttempt((x) => x + 1);
                    })
                  }
                >
                  重新载入计划
                </Button>
              }
            />
          )}
          {plan && (
            <>
              <div className={styles.planContext}>
                <div className={styles.contextTitle}>
                  <ScheduleOutlined />
                  {plan.plan_title}
                  <Tag>版本 {plan.revision}</Tag>
                </div>
                <div className={styles.scopeLine}>
                  {plan.company} · {plan.department}　有效期 {plan.starts_on} 至{' '}
                  {plan.ends_on}
                </div>
              </div>
              {projectNotice && (
                <Alert type="warning" showIcon title={projectNotice} />
              )}
              {!plan.can_generate ? (
                <Result
                  status="info"
                  title="当前计划暂时无法生成班次"
                  subTitle="请核对有效期、启用状态和当前账号的排班权限。"
                />
              ) : (
                <OpsSection title="生成范围" columns={2}>
                  <ProFormDateRangePicker
                    name="dates"
                    label="生成日期范围"
                    extra={
                      '按' +
                      (plan.site_timezone || '站点时区') +
                      '计算，每次最多 31 天'
                    }
                    rules={[
                      { required: true, message: '请选择生成日期范围' },
                      {
                        validator: (_, v) =>
                          v?.length === 2 &&
                          dayjs(v[1]).diff(dayjs(v[0]), 'day') >= 31
                            ? Promise.reject(
                                new Error('生成日期范围最多 31 天'),
                              )
                            : Promise.resolve(),
                      },
                    ]}
                    fieldProps={{
                      classNames: { popup: { root: calendar.datePopup } },
                      disabledDate: (d) =>
                        d.format('YYYY-MM-DD') < plan.site_today ||
                        d.format('YYYY-MM-DD') < plan.starts_on ||
                        d.format('YYYY-MM-DD') > plan.ends_on,
                    }}
                    disabled={Boolean(phase)}
                  />
                  <ProFormSelect
                    name="therapists"
                    label="适用人员"
                    options={plan.staff_choices}
                    fieldProps={{
                      mode: 'multiple',
                      maxTagCount: 'responsive',
                      optionFilterProp: 'label',
                    }}
                    rules={[
                      { required: true, message: '至少选择一名适用人员' },
                    ]}
                    disabled={Boolean(phase)}
                  />
                  <ProFormTextArea
                    name="reason"
                    label="生成说明"
                    placeholder="填写本次生成班次的原因"
                    rules={[
                      {
                        required: true,
                        whitespace: true,
                        message: '请填写生成说明',
                      },
                      { max: 1000 },
                    ]}
                    fieldProps={{
                      'aria-label': '生成说明',
                      autoSize: { minRows: 2, maxRows: 4 },
                      maxLength: 1000,
                    }}
                    disabled={Boolean(phase)}
                  />
                </OpsSection>
              )}
            </>
          )}
          {preview && (
            <OpsReview>
              <Alert
                type={
                  preview.counts.Blocked
                    ? 'warning'
                    : preview.can_confirm
                      ? 'info'
                      : 'warning'
                }
                showIcon
                title={
                  preview.counts.Blocked
                    ? '有 ' + preview.counts.Blocked + ' 个时段需要处理'
                    : preview.can_confirm
                      ? '请核对 ' + preview.counts.Ready + ' 个待生成时段'
                      : '本次范围内没有可生成的新班次'
                }
                description={
                  preview.counts.Blocked
                    ? '请查看冲突时段和处理建议，调整后重新预览。'
                    : preview.can_confirm
                      ? '确认后将生成实际班次，已有明细按原记录保留。'
                      : preview.rows.length
                        ? '请查看跳过原因，或调整生成范围。'
                        : '所选日期没有匹配的每周班次。'
                }
              />
              <fieldset
                className={styles.resultTabs}
                aria-label="按预览结果筛选"
              >
                {['all', 'Blocked', 'Ready', 'Existing', 'Past'].map((key) => (
                  <Button
                    key={key}
                    size="small"
                    type={filter === key ? 'primary' : 'default'}
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                  >
                    {key === 'all'
                      ? '全部'
                      : statuses[key as keyof typeof statuses]}{' '}
                    {key === 'all'
                      ? preview.rows.length
                      : preview.counts[key as keyof Preview['counts']]}
                  </Button>
                ))}
              </fieldset>
              <OpsDetailTable<PreviewRow>
                key={filter}
                rowKey="key"
                dataSource={
                  filter === 'all'
                    ? preview.rows
                    : preview.rows.filter((row) => row.status === filter)
                }
                search={false}
                options={false}
                toolBarRender={false}
                pagination={{ defaultPageSize: 10, hideOnSinglePage: true }}
                tableLayout="fixed"
                columns={[
                  {
                    title: '人员与日期',
                    key: 'who',
                    width: '24%',
                    render: (_, r) => (
                      <div className={styles.cell}>
                        <strong>{r.person}</strong>
                        <span>{r.work_date}</span>
                      </div>
                    ),
                  },
                  {
                    title: '时段与项目',
                    key: 'when',
                    width: '26%',
                    render: (_, r) => (
                      <div className={styles.cell}>
                        <strong>
                          {r.starts_at.slice(11, 16)}–{r.ends_at.slice(11, 16)}
                        </strong>
                        <span>
                          {kinds[r.work_kind as keyof typeof kinds]}
                          {r.projects.length
                            ? ' · ' + r.projects.join('、')
                            : ''}
                        </span>
                      </div>
                    ),
                  },
                  {
                    title: '预览结果',
                    key: 'outcome',
                    render: (_, r) => (
                      <div className={styles.cell}>
                        <div>
                          <Tag
                            color={
                              r.status === 'Blocked'
                                ? 'error'
                                : r.status === 'Ready'
                                  ? 'success'
                                  : 'default'
                            }
                          >
                            {statuses[r.status as keyof typeof statuses]}
                          </Tag>
                        </div>
                        {r.issue && <span>{r.issue}</span>}
                        {r.issue_detail?.project && (
                          <strong>涉及项目 {r.issue_detail.project}</strong>
                        )}
                        {r.issue_detail?.starts_at &&
                          r.issue_detail.ends_at && (
                            <strong>
                              冲突时段 {r.issue_detail.starts_at} 至{' '}
                              {r.issue_detail.ends_at}
                            </strong>
                          )}
                        {r.issue_detail?.instruction && (
                          <span className={styles.sub}>
                            {r.issue_detail.instruction}
                          </span>
                        )}
                        {r.previous_revisions?.length > 0 && (
                          <small>
                            来源版本 {r.previous_revisions.join('、')}
                          </small>
                        )}
                        {r.status === 'Blocked' && (
                          <Button
                            type="link"
                            size="small"
                            className={styles.previewAction}
                            onClick={() => openIssue(r)}
                          >
                            {r.issue_detail && links[r.issue_detail.target]
                              ? routeLabels[r.issue_detail.target]
                              : r.issue_detail?.target === 'people' ||
                                  r.issue_detail?.target === 'qualifications'
                                ? '检查计划人员'
                                : '调整每周班次'}
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </OpsReview>
          )}
        </>
      )}
    </ModalForm>
  );
}
