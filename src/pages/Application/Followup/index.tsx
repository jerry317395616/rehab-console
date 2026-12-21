import {
  ArrowLeftOutlined,
  CalendarOutlined,
  ReloadOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Empty,
  Input,
  Pagination,
  Segmented,
  Select,
  Space,
  Tabs,
  Tag,
} from 'antd';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { ClinicalDrawer } from '../DoctorWorkstation/ClinicalSurface';
import { Admission, PlanView } from './Plan';
import { RecordView, TaskView } from './Record';
import * as S from './service';
import { Load, Status } from './shared';
import css from './styles.module.css';
import { TemplateEditor, TemplateView } from './Template';

const headings = {
  Plan: '随访计划核对',
  Task: '办理随访',
  Record: '随访记录',
  Template: '随访模板',
};
const statuses: Partial<Record<S.View, string[]>> = {
  plans: ['Draft', 'Active', 'Closed', 'Terminated'],
  templates: ['Draft', 'Published', 'Retired'],
  records: ['Draft', 'Submitted', 'Discarded'],
};
const labels: Record<S.View, string> = {
  inbox: '我的待办',
  plans: '随访计划',
  records: '随访记录',
  admissions: '出院患者',
  templates: '随访模板',
};
const titles: Record<string, string> = {
  create_template: '已保存模板草稿',
  update_template: '已更新模板草稿',
  activate_plan: '随访任务已生成',
  save_record: '已保存记录草稿',
  submit_record: '随访记录已归档',
  resolve_revisit: '已处理复诊提醒',
  create_plan: '已建立计划草稿',
  change_task: '任务已更新',
};
type Start = { initial?: 'templates' | S.Target; close: () => void };
export default function Followup({ initial, close }: Start) {
  const [stack, setStack] = useState<S.Target[]>(
    typeof initial === 'object' ? [initial] : [],
  );
  const [revision, reload] = useState(0);
  const [busy, save] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, fail] = useState('');
  const sending = useRef(false);
  const last = useRef<{ fingerprint: string; id: string } | undefined>(
    undefined,
  );
  const { message, modal } = App.useApp();
  const [filters, setFilters] = useState({
    view: (initial === 'templates' ? 'templates' : 'inbox') as S.View,
    search: '',
    status: '',
    bucket: 'all',
    page: 1,
  });
  const target = stack.at(-1);
  const nav = (next: () => void) => {
    if (sending.current) return;
    const proceed = () => {
      fail('');
      setDirty(false);
      last.current = undefined;
      next();
    };
    if (dirty)
      modal.confirm({
        title: '放弃尚未保存的随访内容？',
        okText: '放弃修改',
        cancelText: '继续填写',
        onOk: proceed,
      });
    else proceed();
  };
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);
  const go = (item: S.Target) => nav(() => setStack([...stack, item]));
  const write: S.Write = async (action, data, next) => {
    if (sending.current) return;
    sending.current = true;
    save(true);
    fail('');
    const fingerprint = JSON.stringify([action, data]);
    if (last.current?.fingerprint !== fingerprint)
      last.current = { fingerprint, id: crypto.randomUUID() };
    try {
      const result = await S.command(action, data, last.current.id);
      const page = next ? next(result) : target;
      last.current = undefined;
      setDirty(false);
      message.success(titles[action] || '已保存');
      setStack(page ? [...stack.slice(0, -1), page] : []);
      reload((v) => v + 1);
    } catch (e) {
      const msg = errorMessage(e);
      fail(msg);
      message.error(msg);
    } finally {
      sending.current = false;
      save(false);
    }
  };
  const change = (patch: Partial<typeof filters>) =>
    setFilters({ ...filters, page: 1, ...patch });
  return (
    <ClinicalDrawer
      open
      title={target ? headings[target.kind] : '出院随访'}
      kind="handoff"
      size="min(100vw, 990px)"
      onClose={() => nav(close)}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: false }}
      extra={
        target ? (
          <Button
            disabled={busy}
            icon={<ArrowLeftOutlined />}
            onClick={() => nav(() => setStack(stack.slice(0, -1)))}
          >
            {stack.length > 1 ? '返回上级' : '返回列表'}
          </Button>
        ) : (
          <Button
            type="text"
            icon={<ReloadOutlined />}
            aria-label="刷新随访"
            onClick={() => reload((x) => x + 1)}
          />
        )
      }
    >
      {error && <Alert type="error" showIcon title={error} />}
      <Load key={revision} read={() => S.options()}>
        {(options) => {
          const actions = {
            go,
            write,
            options,
            busy,
            dirty: () => setDirty(true),
            guard: nav,
          };
          if (target)
            return (
              <div className={css.stack} key={JSON.stringify(target)}>
                <Detail target={target} actions={actions} />
              </div>
            );
          const view = options.source_read_allowed ? filters.view : 'templates';
          const choices = Object.keys(labels).filter(
            (k) =>
              k === 'templates' ||
              (options.source_read_allowed &&
                (k !== 'admissions' || options.can_plan)),
          );
          return (
            <div className={css.stack}>
              <div className={css.nav}>
                <Tabs
                  activeKey={view}
                  items={choices.map((key) => ({
                    key,
                    label: labels[key as S.View],
                  }))}
                  onChange={(key) =>
                    change({
                      view: key as S.View,
                      search: '',
                      status: '',
                      bucket: 'all',
                    })
                  }
                />
                <span>
                  {options.timezone} · {options.server_time.slice(0, 10)}
                </span>
              </div>
              {!options.source_read_allowed && (
                <Alert
                  title="当前账号可管理模板。办理患者随访还需住院记录及入出院时间读取权限。"
                  type="info"
                  showIcon
                />
              )}
              {view !== 'inbox' && (
                <div className={css.tools}>
                  <Input.Search
                    key={view}
                    defaultValue={filters.search}
                    allowClear
                    maxLength={100}
                    placeholder={
                      view === 'templates'
                        ? '模板名称、类型或编号'
                        : '患者姓名或编号'
                    }
                    onSearch={(search) => change({ search: search.trim() })}
                  />
                  {statuses[view] && (
                    <Select
                      aria-label="状态"
                      value={filters.status}
                      options={['', ...(statuses[view] || [])].map((value) => ({
                        value,
                        label: S.states[value] || '全部状态',
                      }))}
                      onChange={(status) => change({ status })}
                    />
                  )}
                  {view === 'templates' && options.can_plan && (
                    <Button
                      type="primary"
                      onClick={() => go({ kind: 'Template', name: '' })}
                    >
                      新建模板
                    </Button>
                  )}
                  {view === 'plans' && options.can_plan && (
                    <Button
                      type="primary"
                      onClick={() =>
                        change({ view: 'admissions', status: '', search: '' })
                      }
                    >
                      从出院患者建计划
                    </Button>
                  )}
                </div>
              )}
              <Load
                key={JSON.stringify([view, filters])}
                read={() =>
                  view === 'inbox'
                    ? S.inbox(filters.bucket, filters.page)
                    : S.queue(
                        view,
                        filters.search,
                        filters.status,
                        filters.page,
                      )
                }
              >
                {(data) => {
                  const rows = data.rows || data.plans || data.admissions || [];
                  const stats = data as S.Inbox;
                  return (
                    <>
                      {view === 'inbox' && (
                        <>
                          <div className={css.dueStats}>
                            {[
                              ['overdue', '已逾期', stats.overdue],
                              ['today', '今日到期', stats.due - stats.overdue],
                              ['week', '未来 7 天', stats.upcoming ?? '—'],
                              ['revisit', '复诊提醒', stats.revisits],
                            ].map(([key, label, value]) => (
                              <button
                                type="button"
                                key={key}
                                aria-pressed={filters.bucket === key}
                                onClick={() => change({ bucket: String(key) })}
                              >
                                <span>{label}</span>
                                <b>{value}</b>
                              </button>
                            ))}
                          </div>
                          <Segmented
                            className={css.segment}
                            value={filters.bucket}
                            options={[
                              '全部',
                              '到期',
                              '待随访',
                              '复诊提醒',
                              '全部未来',
                            ].map((label, i) => ({
                              label,
                              value: [
                                'all',
                                'due',
                                'contact',
                                'revisit',
                                'future',
                              ][i],
                            }))}
                            onChange={(bucket) => change({ bucket })}
                          />
                        </>
                      )}
                      <ProCard
                        styles={{ body: { padding: 0 } }}
                        variant="outlined"
                      >
                        {rows.map((row) => {
                          const template = view === 'templates',
                            inbox = view === 'inbox',
                            admit = view === 'admissions',
                            record = view === 'records',
                            review = row.kind === 'revisit';
                          let item: S.Target;
                          if (template)
                            item = { kind: 'Template', name: row.name };
                          else if (inbox)
                            item = review
                              ? {
                                  kind: 'Record',
                                  name: row.record_name || '',
                                  review: true,
                                }
                              : { kind: 'Task', name: row.name };
                          else if (record)
                            item = {
                              kind: row.status === 'Draft' ? 'Task' : 'Record',
                              name:
                                row.status === 'Draft'
                                  ? row.followup_task
                                  : row.name,
                            };
                          else
                            item = {
                              kind: 'Plan',
                              name: row.name,
                              review: admit,
                            };
                          return (
                            <button
                              type="button"
                              className={css.row}
                              key={row.name}
                              onClick={() => go(item)}
                            >
                              <div>
                                <strong>
                                  {template ? row.title : row.patient_name}
                                </strong>
                                <small>
                                  {template ? row.followup_type : row.patient} ·{' '}
                                  {row.company}
                                </small>
                              </div>
                              <div>
                                {inbox ? (
                                  <>
                                    <Tag color={review ? 'blue' : 'cyan'}>
                                      {review ? '复诊提醒' : '待随访'}
                                    </Tag>
                                    {row.node_label}
                                  </>
                                ) : template ? (
                                  `版本 ${row.version}`
                                ) : admit ? (
                                  row.medical_department
                                ) : record ? (
                                  S.outcomes[row.outcome] || '待填写'
                                ) : (
                                  row.title
                                )}
                                <small>
                                  {admit
                                    ? row.name
                                    : template
                                      ? row.name
                                      : record
                                        ? row.performed_at?.slice(0, 16)
                                        : row.progress
                                          ? `已完成 ${row.progress.Completed} / ${row.progress.total}`
                                          : null}
                                </small>
                              </div>
                              <div>
                                {inbox ? (
                                  <Tag
                                    color={
                                      row.due_on < stats.today
                                        ? 'red'
                                        : row.due_on === stats.today
                                          ? 'gold'
                                          : 'default'
                                    }
                                  >
                                    <CalendarOutlined /> {row.due_on}{' '}
                                    {row.due_on < stats.today
                                      ? '逾期'
                                      : row.due_on === stats.today
                                        ? '今天'
                                        : ''}
                                  </Tag>
                                ) : admit ? (
                                  <small>
                                    {row.discharge_datetime?.slice(0, 10)} 出院
                                  </small>
                                ) : (
                                  <Status value={row.status} />
                                )}
                              </div>
                              <span>
                                {review
                                  ? '核对'
                                  : inbox
                                    ? '办理'
                                    : admit
                                      ? '建计划'
                                      : '查看'}
                                <RightOutlined />
                              </span>
                            </button>
                          );
                        })}
                        {!rows.length && (
                          <Empty
                            image={Empty.PRESENTED_IMAGE_SIMPLE}
                            description={
                              filters.search || filters.status
                                ? '未找到匹配结果'
                                : view === 'inbox'
                                  ? '当前没有符合条件的待办'
                                  : view === 'admissions'
                                    ? '暂无已出院且有权查看的患者'
                                    : `暂无${labels[view]}`
                            }
                          >
                            {view === 'inbox' && options.can_plan && (
                              <Space wrap>
                                <Button
                                  onClick={() => change({ view: 'templates' })}
                                >
                                  管理模板
                                </Button>
                                <Button
                                  type="primary"
                                  onClick={() => change({ view: 'admissions' })}
                                >
                                  查看出院患者
                                </Button>
                              </Space>
                            )}
                          </Empty>
                        )}
                      </ProCard>
                      <Pagination
                        align="end"
                        size="small"
                        hideOnSinglePage
                        current={filters.page}
                        total={data.total}
                        pageSize={data.page_size}
                        showSizeChanger={false}
                        onChange={(page) => change({ page })}
                      />
                      {view === 'inbox' && (
                        <small>
                          只显示本人负责的随访和复诊提醒。系统不会自动联系患者或登记就诊。
                        </small>
                      )}
                    </>
                  );
                }}
              </Load>
            </div>
          );
        }}
      </Load>
    </ClinicalDrawer>
  );
}

function Detail({
  target,
  actions,
}: {
  target: S.Target;
  actions: S.Actions;
}): ReactNode {
  const { name, kind } = target;
  if (kind === 'Template' && !name) return <TemplateEditor actions={actions} />;
  if (kind === 'Plan' && target.review)
    return <Admission admission={name} actions={actions} />;
  if (kind === 'Plan')
    return (
      <Load read={() => S.detail('Plan', name)}>
        {(data) => <PlanView data={data} actions={actions} />}
      </Load>
    );
  if (kind === 'Template')
    return (
      <Load read={() => S.detail('Template', name)}>
        {(data) => <TemplateView data={data} actions={actions} />}
      </Load>
    );
  if (kind === 'Task')
    return (
      <Load read={() => S.detail('Task', name)}>
        {(data) => <TaskView data={data} actions={actions} />}
      </Load>
    );
  return (
    <Load read={() => S.detail('Record', name)}>
      {(data) => (
        <RecordView data={data} review={target.review} actions={actions} />
      )}
    </Load>
  );
}
