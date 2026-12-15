import {
  AlertOutlined,
  HistoryOutlined,
  RollbackOutlined,
} from '@ant-design/icons';
import {
  ProDescriptions,
  ProForm,
  ProFormCheckbox,
  ProFormSelect,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Empty,
  Flex,
  Form,
  Grid,
  Skeleton,
  Space,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get } from '../ChargeCatalog/service';
import { ClinicalSection } from '../PatientIntake/ClinicalSection';
import styles from '../PatientIntake/clinical.module.css';
import { taskPost } from '../TherapyCatalog/taskService';
import { confirmProps } from './ClinicalSurface';
import ui from './ClinicalSurface.module.css';

const api = 'doctor_workstation';
const decisions = {
  AllowMakeup: '允许依据有效医嘱另行补做',
  Hold: '继续暂停，待进一步处理',
  NoFurther: '本次无需补做',
};
const statuses = {
  PendingReview: '待复核',
  Reviewed: '已复核',
  MakeupScheduled: '已安排补做',
};
const events = {
  Received: '已接收',
  Review: '医师复核',
  Handling: '后续处理',
  Makeup: '已安排补做',
};
type Row = {
  name: string;
  patient: string;
  execution: string;
  actual_end: string;
  therapy_type: string;
  actor_name: string;
  receiver_name: string;
  status: keyof typeof statuses;
};
type Entry = {
  name: string;
  action: keyof typeof events;
  actor_name: string;
  event_time: string;
  content: string;
  decision?: keyof typeof decisions;
  related_task?: string;
};
type Detail = {
  task: { name: string; patient: string; therapy_type: string };
  execution: {
    name: string;
    treatment_task: string;
    patient: string;
    encounter_key: string;
    actual_start: string;
    actual_end: string;
    amount: string | number;
    unit: string;
    result: string;
    reaction: string;
    actor_name: string;
  };
  handoff: {
    treatment_task: string;
    patient: string;
    execution: string;
    encounter_key: string;
    reason: string;
    handling: string;
    receiver_name: string;
  };
  status: Row['status'];
  events: Entry[];
  review?: Entry | null;
  time_zone: string;
  can_receive: boolean;
  can_review: boolean;
};
type Props = {
  patient: string;
  encounterKey: string;
  onActivityChange: (activity: 'idle' | 'dirty' | 'saving') => void;
};
type Action = 'receive' | 'review';
type Review = {
  decision?: keyof typeof decisions;
  content?: string;
  acknowledged?: boolean;
};
type Attempt = {
  action: Action;
  data: {
    key: string;
    name: string;
    acknowledged: 1;
    request_id: string;
    expected_review?: string;
  } & Omit<Review, 'acknowledged'>;
};

const stamp = (value: string) => value?.slice(0, 19);
function status(value: Row['status']) {
  return (
    <Tag color={value === 'PendingReview' ? 'orange' : 'blue'}>
      {statuses[value] || value}
    </Tag>
  );
}

function matches(d: Detail, row: Row, key: string) {
  return (
    d?.task?.name === row.name &&
    d.task.patient === row.patient &&
    d.execution?.name === row.execution &&
    d.handoff?.execution === row.execution &&
    [d.handoff, d.execution].every(
      (item) =>
        item.patient === row.patient &&
        item.encounter_key === key &&
        item.treatment_task === row.name,
    ) &&
    Array.isArray(d.events) &&
    (d.events.findLast((item) => item.action === 'Review')?.name ?? '') ===
      (d.review?.name ?? '')
  );
}

function Facts({ detail }: { detail: Detail }) {
  const { task, execution: run, handoff } = detail;
  const span = Grid.useBreakpoint().sm ? 2 : 1;
  return (
    <ClinicalSection
      title="中断事实"
      icon={<AlertOutlined />}
      extra={status(detail.status)}
    >
      <ProDescriptions
        size="small"
        column={span}
        dataSource={run}
        columns={[
          { title: '治疗项目', render: () => task.therapy_type },
          { title: '任务编号', render: () => task.name },
          { title: '执行人', dataIndex: 'actor_name' },
          { title: '交接给', render: () => handoff.receiver_name },
          { title: '实际开始', render: () => stamp(run.actual_start) },
          { title: '实际结束', render: () => stamp(run.actual_end) },
          { title: '实际完成量', render: () => `${run.amount} ${run.unit}` },
          { title: '医院时区', render: () => detail.time_zone },
          { title: '执行结局', dataIndex: 'result', span },
          { title: '患者反应', dataIndex: 'reaction', span },
          { title: '中断原因', render: () => handoff.reason, span },
          { title: '现场处理及交接', render: () => handoff.handling, span },
        ]}
      />
      {detail.review?.decision && (
        <Alert
          type="info"
          title={`最新复核 · ${decisions[detail.review.decision]}`}
          description={detail.review.content}
        />
      )}
    </ClinicalSection>
  );
}

function History({ detail }: { detail: Detail }) {
  return (
    <ClinicalSection
      title={`处理记录（${detail.events.length}）`}
      icon={<HistoryOutlined />}
    >
      {detail.events.length ? (
        <Timeline
          items={detail.events.map((entry) => ({
            key: entry.name,
            content: (
              <>
                <Space wrap>
                  <strong>{events[entry.action]}</strong>
                  {entry.decision && <Tag>{decisions[entry.decision]}</Tag>}
                  {entry.related_task && <span>任务 {entry.related_task}</span>}
                  <span>{entry.actor_name}</span>
                  <Typography.Text type="secondary">
                    {stamp(entry.event_time)}
                  </Typography.Text>
                </Space>
                <div style={{ whiteSpace: 'pre-wrap' }}>{entry.content}</div>
              </>
            ),
          }))}
        />
      ) : (
        <Typography.Text type="secondary">暂无处理记录</Typography.Text>
      )}
    </ClinicalSection>
  );
}

function Handoff({
  patient,
  encounterKey: key,
  onActivityChange,
  row,
  back,
}: Props & { row: Row; back: () => void }) {
  const { modal } = App.useApp();
  const [detail, setDetail] = useState<Detail>();
  const [form] = Form.useForm<Review>();
  const [action, setAction] = useState<Action>();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState<Attempt>();
  const writing = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    onActivityChange(busy ? 'saving' : dirty ? 'dirty' : 'idle');
  }, [busy, dirty, onActivityChange]);
  useEffect(() => {
    let active = true;
    get<Detail>(api, 'get_interruption', { key, name: row.name })
      .then((data) => {
        if (!active) return;
        if (row.patient !== patient || !matches(data, row, key)) {
          setFailure('返回的交接记录与本次就诊或执行记录不一致，请重新加载。');
          return;
        }
        setDetail(data);
      })
      .catch((error) => {
        if (active) setFailure(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [row, key, patient, version]);

  function reset() {
    if (action) form.resetFields();
    setAction(undefined);
    setDirty(false);
    setRetry(undefined);
    setFailure('');
  }
  function reload() {
    reset();
    setDetail(undefined);
    setVersion((n) => n + 1);
  }
  function leave(next: () => void) {
    if (writing.current) return;
    if (!dirty) {
      next();
      return;
    }
    modal.confirm({
      ...confirmProps,
      title: retry
        ? '提交结果尚未核实，放弃本次重试？'
        : '放弃未保存的交接内容？',
      content: retry ? '请先查看处理记录，避免重复办理。' : undefined,
      okText: '放弃并继续',
      cancelText: '继续核对',
      onOk: next,
    });
  }
  async function send(attempt: Attempt) {
    if (
      writing.current ||
      !detail ||
      attempt.data.key !== key ||
      attempt.data.name !== row.name
    )
      return;
    writing.current = true;
    setBusy(true);
    setFailure('');
    setNotice('');
    try {
      const receipt = await taskPost<{ event: Entry; recovered: boolean }>(
        api,
        `${attempt.action}_interruption`,
        attempt.data,
      );
      if (!mounted.current) return;
      if (
        !receipt?.event?.name ||
        receipt.event.action !==
          (attempt.action === 'receive' ? 'Received' : 'Review')
      )
        throw new Error();
      setNotice(
        (receipt.recovered ? '已核实原请求，' : '') +
          (attempt.action === 'receive' ? '已接收中断交接' : '复核意见已保存'),
      );
      reload();
    } catch (error) {
      if (!mounted.current) return;
      const code = statusOf(error);
      if (!code || code >= 500 || code === 408) {
        setRetry(attempt);
        setFailure(
          '提交结果尚未确认。可用原请求重试，或刷新记录核实后再办理。',
        );
      } else if (code === 401 || code === 403 || code === 404) {
        reset();
        setDetail(undefined);
        setFailure(errorMessage(error));
      } else {
        setRetry(undefined);
        setFailure(errorMessage(error));
        form.setFieldValue('acknowledged', false);
      }
    } finally {
      writing.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const review = action === 'review';
  return (
    <>
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Button
          type="link"
          icon={<RollbackOutlined aria-hidden="true" />}
          disabled={busy}
          onClick={() =>
            leave(() => {
              onActivityChange('idle');
              back();
            })
          }
        >
          返回交接列表
        </Button>
        <Button disabled={busy} onClick={() => leave(reload)}>
          刷新记录
        </Button>
      </Flex>
      {notice && <Alert showIcon type="success" title={notice} />}
      {!detail && !failure && <Skeleton active />}
      {detail && <Facts detail={detail} />}
      {failure && (
        <Alert
          showIcon
          type="warning"
          title={failure}
          action={
            retry && (
              <Button loading={busy} onClick={() => send(retry)}>
                重试原请求
              </Button>
            )
          }
        />
      )}
      {detail && !action && (
        <Space wrap className={ui.actions}>
          {detail.can_receive && (
            <Button onClick={() => setAction('receive')}>接收交接</Button>
          )}
          {detail.can_review && (
            <Button type="primary" onClick={() => setAction('review')}>
              {detail.review ? '追加复核' : '医师复核'}
            </Button>
          )}
        </Space>
      )}
      {detail && action && (
        <ClinicalSection
          title={review ? '医师复核' : '接收交接'}
          icon={<HistoryOutlined />}
        >
          <ProForm<Review>
            form={form}
            submitter={false}
            disabled={busy || Boolean(retry)}
            onValuesChange={() => setDirty(true)}
            onFinish={async (values) => {
              if (
                !values.acknowledged ||
                retry ||
                (review ? !detail.can_review : !detail.can_receive)
              )
                return;
              await send({
                action,
                data: {
                  key,
                  name: row.name,
                  acknowledged: 1,
                  request_id: crypto.randomUUID(),
                  ...(review
                    ? {
                        decision: values.decision,
                        content: values.content?.trim(),
                        expected_review: detail.review?.name || '',
                      }
                    : {}),
                },
              });
            }}
          >
            {review && (
              <>
                <ProFormSelect
                  name="decision"
                  label="复核结论"
                  valueEnum={decisions}
                  rules={[{ required: true, message: '请选择复核结论。' }]}
                />
                <ProFormTextArea
                  name="content"
                  label="医师复核意见及后续安排依据"
                  fieldProps={{
                    autoSize: { minRows: 2, maxRows: 6 },
                    maxLength: 4000,
                    showCount: true,
                  }}
                  rules={[
                    {
                      required: true,
                      whitespace: true,
                      max: 4000,
                      message: '请填写医师复核意见及后续安排依据。',
                    },
                  ]}
                  extra="复核会保留原始记录。允许补做后仍须单独安排任务。"
                />
              </>
            )}
            <ProFormCheckbox
              name="acknowledged"
              rules={[
                {
                  validator: (_, v) =>
                    v === true
                      ? Promise.resolve()
                      : Promise.reject(new Error('请核对中断事实后确认。')),
                },
              ]}
            >
              已核对患者、实际起止时间、完成量、患者反应及现场处理
              {review && detail.can_receive ? '，并同时接收交接' : ''}
            </ProFormCheckbox>
            <Space wrap className={ui.actions}>
              <Button disabled={busy} onClick={() => leave(reset)}>
                取消办理
              </Button>
              <Button
                type="primary"
                htmlType="submit"
                disabled={Boolean(retry)}
                loading={busy}
              >
                {review ? '确认复核' : '确认接收'}
              </Button>
            </Space>
          </ProForm>
        </ClinicalSection>
      )}
      {detail && <History detail={detail} />}
    </>
  );
}

export default function Interruptions(props: Props) {
  const { encounterKey: key, patient } = props;
  const [rows, setRows] = useState<Row[]>();
  const [selected, setSelected] = useState<Row>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const screens = Grid.useBreakpoint();
  useEffect(() => {
    if (selected) return;
    let active = true;
    setError('');
    setRows(undefined);
    get<{ rows: Row[]; total: number }>(api, 'get_interruptions', { key })
      .then((result) => {
        if (!active) return;
        if (
          !Array.isArray(result?.rows) ||
          result.rows.length !== result.total ||
          !result.rows.every(
            (row) => row.patient === patient && row.name && row.execution,
          )
        ) {
          setError('中断交接列表与本次就诊不一致或不完整，请重新查询。');
          return;
        }
        setRows(result.rows);
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [selected, key, patient, attempt]);
  return (
    <div className={styles.workspace}>
      {selected ? (
        <Handoff
          key={selected.name}
          {...props}
          row={selected}
          back={() => setSelected(undefined)}
        />
      ) : (
        <>
          <Flex justify="space-between" align="center" gap={8} wrap>
            <Typography.Text strong>
              本次就诊的中断交接{rows && `（${rows.length}）`}
            </Typography.Text>
            <Button onClick={() => setAttempt((n) => n + 1)}>刷新列表</Button>
          </Flex>
          {error ? (
            <Alert type="warning" title={error} showIcon />
          ) : !rows ? (
            <Skeleton active />
          ) : !rows.length ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="本次就诊暂无可查看的中断交接"
            />
          ) : (
            <ProTable<Row>
              cardProps={false}
              rowKey="name"
              search={false}
              options={false}
              size="small"
              dataSource={rows}
              pagination={{
                pageSize: 10,
                showSizeChanger: false,
                hideOnSinglePage: true,
              }}
              columns={[
                {
                  title: '治疗项目与中断时间',
                  render: (_, row) => (
                    <div className={styles.rowIdentity}>
                      <strong>{row.therapy_type}</strong>
                      <small>{stamp(row.actual_end)}</small>
                      {!screens.md && (
                        <>
                          <small>
                            {row.actor_name} → {row.receiver_name}
                          </small>
                          {status(row.status)}
                        </>
                      )}
                    </div>
                  ),
                },
                {
                  title: '执行人',
                  dataIndex: 'actor_name',
                  hideInTable: !screens.md,
                },
                {
                  title: '接收人',
                  dataIndex: 'receiver_name',
                  hideInTable: !screens.md,
                },
                {
                  title: '状态',
                  render: (_, row) => status(row.status),
                  hideInTable: !screens.md,
                },
                {
                  title: '操作',
                  width: 88,
                  render: (_, row) => (
                    <Button type="link" onClick={() => setSelected(row)}>
                      查看交接
                    </Button>
                  ),
                },
              ]}
            />
          )}
        </>
      )}
    </div>
  );
}
