import {
  CalendarOutlined,
  ClockCircleOutlined,
  MoreOutlined,
  RightOutlined,
  ScheduleOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Dropdown,
  Empty,
  Result,
  Skeleton,
  Spin,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import panel from '../QueueWorkspace.module.css';
import DirectoryFilters, { type DirectoryQuery } from './DirectoryFilters';
import styles from './directory.module.css';
import Generation from './Generation';
import PlanEditor, { type PlanTab } from './PlanEditor';
import PlanOverview from './PlanOverview';
import PlanStatusForm from './PlanStatusForm';
import {
  api,
  errorMessage,
  type Options,
  type Plan,
  type RosterLinks,
} from './service';

type Editor = {
  name?: string;
  copy?: boolean;
  readOnly?: boolean;
  initialTab?: PlanTab;
};
type Directory = { data: Plan[]; total: number };

function PlanEntry({
  plan,
  active,
  onSelect,
}: {
  plan: Plan;
  active: boolean;
  onSelect: () => void;
}) {
  const rules = plan.weekly_slots || [];
  const times = [...new Set(rules.map((slot) => `${slot.start}–${slot.end}`))];
  return (
    <button
      type="button"
      className={styles.planEntry}
      aria-label={plan.plan_title}
      aria-pressed={active}
      onClick={onSelect}
    >
      <div className={styles.entryTitle}>
        <strong>{plan.plan_title}</strong>
        <span className={styles.status} data-enabled={Boolean(plan.enabled)}>
          {plan.enabled ? '启用' : '停用'}
        </span>
      </div>
      <span className={styles.entryMeta}>
        {[plan.company, plan.department].filter(Boolean).join(' · ')}
      </span>
      <div className={styles.entryBottom}>
        <span>
          <ClockCircleOutlined />
          {times[0] || `每周 ${plan.slots_count} 个时段`}
          {times.length > 1 ? ` 等 ${times.length} 种时段` : ''}
        </span>
        <RightOutlined />
      </div>
    </button>
  );
}

export default function RosterPlans({ links = {} }: { links?: RosterLinks }) {
  const [options, setOptions] = useState<Options>();
  const [optionError, setOptionError] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState<DirectoryQuery>({});
  const [page, setPage] = useState(1);
  const [directory, setDirectory] = useState<Directory>({ data: [], total: 0 });
  const [pending, setPending] = useState(true);
  const [selected, setSelected] = useState<string>();
  const [pane, setPane] = useState<'list' | 'overview'>('list');
  const [editor, setEditor] = useState<Editor>();
  const [generation, setGeneration] = useState<string>();
  const [toggle, setToggle] = useState<Plan>();
  const { message } = App.useApp();
  const workspace = useRef<HTMLDivElement>(null);
  const pageSize = 10;

  useEffect(() => {
    let current = true;
    api<Options>('get_options')
      .then((result) => {
        if (current) {
          setOptions(result);
          setOptionError('');
        }
      })
      .catch((cause) => {
        if (current) setOptionError(errorMessage(cause));
      });
    return () => {
      current = false;
    };
  }, [attempt]);
  useEffect(() => {
    if (!options) return;
    let current = true;
    setPending(true);
    setError('');
    api<Directory>('get_plans', {
      ...query,
      current: page,
      page_size: pageSize,
    })
      .then((result) => {
        if (!current) return;
        const last = Math.max(1, Math.ceil(result.total / pageSize));
        if (page > last) {
          setPage(last);
          return;
        }
        setDirectory({
          ...result,
          data: result.data.map((row) => ({
            ...row,
            site_today: row.site_today || options.site_today,
          })),
        });
        if (!result.data.length) setPane('list');
      })
      .catch((cause) => {
        if (current) {
          setError(errorMessage(cause));
          setDirectory({ data: [], total: 0 });
          setPane('list');
        }
      })
      .finally(() => {
        if (current) setPending(false);
      });
    return () => {
      current = false;
    };
  }, [query, page, options, refresh]);

  function reload() {
    setRefresh((v) => v + 1);
  }
  function generate(name: string) {
    setEditor(undefined);
    setGeneration(name);
  }
  function search(next: DirectoryQuery) {
    setQuery(next);
    setPage(1);
    setSelected(undefined);
    setPane('list');
  }
  const plan =
    directory.data.find((p) => p.name === selected) ?? directory.data[0];
  const more = plan
    ? [
        ...(plan.can_create && !plan.hidden_links
          ? [
              {
                key: 'copy',
                label: '复制计划',
                onClick: () => setEditor({ name: plan.name, copy: true }),
              },
            ]
          : []),
        ...(plan.can_write
          ? [
              {
                key: 'toggle',
                label: plan.enabled ? '停用计划' : '启用计划',
                onClick: () => setToggle(plan),
              },
            ]
          : []),
      ]
    : [];

  if (!options)
    return optionError ? (
      <Result
        status="warning"
        title="无法加载排班计划管理"
        subTitle={optionError}
        extra={<Button onClick={() => setAttempt((v) => v + 1)}>重试</Button>}
      />
    ) : (
      <Spin aria-label="正在加载排班计划" />
    );

  return (
    <div ref={workspace} className={styles.workspace} data-pane={pane}>
      <DirectoryFilters
        query={query}
        options={options}
        onChange={search}
        onCreate={() => setEditor({})}
      />
      {error && (
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            <Button size="small" onClick={reload}>
              重新查询
            </Button>
          }
        />
      )}
      <div className={styles.layout}>
        <ProCard
          className={`${styles.directory} ${panel.workspacePanel}`}
          variant="outlined"
          styles={{ body: { padding: 0 } }}
        >
          <header className={styles.listHeading}>
            <UnorderedListOutlined />
            <h2>计划目录</h2>
            <span title={`共 ${directory.total} 个计划`}>
              {directory.total}
            </span>
          </header>
          <ProTable<Plan>
            rowKey="name"
            search={false}
            options={false}
            toolBarRender={false}
            cardProps={false}
            loading={pending}
            showHeader={false}
            tableLayout="fixed"
            scroll={{ y: '100%' }}
            size="small"
            dataSource={directory.data}
            columns={[
              {
                key: 'plan',
                title: '计划',
                render: (_, row) => (
                  <PlanEntry
                    plan={row}
                    active={plan?.name === row.name}
                    onSelect={() => {
                      setSelected(row.name);
                      setPane('overview');
                      requestAnimationFrame(() => {
                        const back =
                          workspace.current?.querySelector<HTMLButtonElement>(
                            `.${styles.back}`,
                          );
                        if (back?.offsetWidth) back.focus();
                      });
                    }}
                  />
                ),
              },
            ]}
            pagination={{
              current: page,
              pageSize,
              total: directory.total,
              onChange: (value) => {
                setPage(value);
                setSelected(undefined);
              },
              size: 'small',
              simple: true,
              hideOnSinglePage: true,
              showSizeChanger: false,
            }}
            locale={{
              emptyText: pending ? null : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    error ? '计划列表加载失败' : '没有符合条件的计划'
                  }
                />
              ),
            }}
          />
        </ProCard>
        <div className={styles.detailPanel} key={plan?.name}>
          {pending ? (
            <ProCard>
              <Skeleton active paragraph={{ rows: 8 }} />
            </ProCard>
          ) : plan ? (
            <PlanOverview
              plan={plan}
              onBack={() => {
                setPane('list');
                requestAnimationFrame(() =>
                  workspace.current
                    ?.querySelector<HTMLButtonElement>(
                      `.${styles.planEntry}[aria-pressed="true"]`,
                    )
                    ?.focus(),
                );
              }}
              onWeek={() =>
                setEditor({
                  name: plan.name,
                  readOnly: true,
                  initialTab: 'slots',
                })
              }
              onDetail={() => setEditor({ name: plan.name, readOnly: true })}
              actions={
                <div className={styles.actions}>
                  {plan.can_generate && Boolean(plan.enabled) && (
                    <Button
                      type="primary"
                      aria-label="生成排班"
                      icon={<ScheduleOutlined />}
                      onClick={() => generate(plan.name)}
                    >
                      生成排班
                    </Button>
                  )}
                  {plan.can_write && (
                    <Button
                      aria-label="编辑"
                      onClick={() => setEditor({ name: plan.name })}
                    >
                      编辑
                    </Button>
                  )}
                  {more.length > 0 && (
                    <Dropdown menu={{ items: more }} trigger={['click']}>
                      <Button
                        aria-label={`${plan.plan_title}的更多操作`}
                        icon={<MoreOutlined />}
                      />
                    </Dropdown>
                  )}
                </div>
              }
            />
          ) : (
            <div className={styles.blank}>
              <CalendarOutlined />
              <h3>暂无可展示的班次</h3>
              <span>
                {error
                  ? '请重新查询计划列表。'
                  : '创建计划或调整筛选条件后，可在这里查看每周班次。'}
              </span>
            </div>
          )}
        </div>
      </div>
      {editor && (
        <PlanEditor
          {...editor}
          options={options}
          onClose={() => setEditor(undefined)}
          onSaved={reload}
          onGenerate={generate}
        />
      )}
      {generation && (
        <Generation
          key={generation}
          name={generation}
          links={links}
          onClose={() => setGeneration(undefined)}
          onOpenPlan={(tab) => {
            setEditor({
              name: generation,
              initialTab: tab,
              readOnly: tab === 'generated',
            });
            setGeneration(undefined);
          }}
          onSaved={reload}
        />
      )}
      {toggle && (
        <PlanStatusForm
          plan={toggle}
          onClose={() => setToggle(undefined)}
          onSaved={() => {
            setToggle(undefined);
            message.success('计划状态已更新');
            reload();
          }}
        />
      )}
    </div>
  );
}
