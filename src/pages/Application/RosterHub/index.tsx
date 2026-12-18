import {
  CalendarOutlined,
  DownOutlined,
  LeftOutlined,
  PlusOutlined,
  ReloadOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { history } from '@umijs/max';
import {
  Alert,
  Badge,
  Button,
  DatePicker,
  Dropdown,
  Result,
  Select,
  Skeleton,
  Space,
  Tabs,
  Tag,
} from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import RosterPlans from '../RosterPlans';
import Generation from '../RosterPlans/Generation';
import PlanEditor, { type PlanTab } from '../RosterPlans/PlanEditor';
import { errorMessage, type RosterLinks } from '../RosterPlans/service';
import RosterSlots from '../RosterSlots';
import ChangeModal from '../RosterSlots/ChangeModal';
import DetailDrawer from '../RosterSlots/DetailDrawer';
import type { Action } from '../RosterSlots/service';
import Batch, { Controls, type Flow } from './Batch';
import s from './Roster.module.css';
import {
  type Board,
  type Finding,
  iso,
  monday,
  operations,
  options,
  type Scope,
  type Settings,
  type Slot,
  weekly,
} from './service';
import Week from './Week';

export default function RosterHub({
  initial,
  keyword,
  day,
  links,
}: {
  initial: 'week' | 'details';
  keyword?: string;
  day?: string;
  links: RosterLinks;
}) {
  const [settings, setSettings] = useState<Settings>(),
    [scope, setScope] = useState<Scope>(),
    [start, setStart] = useState(''),
    [data, setData] = useState<Board>(),
    [tab, setTab] = useState<string>(initial);
  const [picked, pick] = useState(''),
    [attempt, retry] = useState(0),
    [error, setError] = useState(''),
    [loading, wait] = useState(true);
  const [detail, view] = useState<string>(),
    [generation, generate] = useState<string>(),
    [change, modify] = useState<{ row: Slot; action: Action }>(),
    [flow, act] = useState<Flow>(),
    [editor, edit] = useState<{
      name?: string;
      readOnly?: boolean;
      initialTab?: PlanTab;
    }>();
  const reload = () => retry((x) => x + 1);
  useEffect(() => {
    if (settings) return;
    let alive = true;
    setError('');
    options()
      .then((o) => {
        if (!alive) return;
        setSettings(o);
        setScope(
          o.default_scope || {
            company: o.companies[0]?.value || '',
            department: o.departments[0]?.value || '',
          },
        );
        setStart(monday(day || o.site_today));
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [settings, attempt, day]);
  const table = tab !== 'details' && tab !== 'plans';
  useEffect(() => {
    if (!table || !settings || !start || !scope?.company || !scope.department)
      return;
    let alive = true;
    wait(true);
    setError('');
    setData(undefined);
    weekly(scope, start)
      .then((b) => {
        if (alive) setData(b);
      })
      .catch((e) => {
        if (alive) setError(errorMessage(e));
      })
      .finally(() => {
        if (alive) wait(false);
      });
    return () => {
      alive = false;
    };
  }, [table, start, settings, scope, attempt]);
  const active = data?.plans.find((p) => p.name === picked) || data?.plans[0];
  const today = settings?.site_today || '';
  const next = (n: number) => setStart(iso(dayjs(start).add(n * 7, 'day')));
  function handle(f: Finding) {
    const plan = data?.plans.find((x) => x.name === f.plan);
    if (f.target === 'coverage') setTab('analysis');
    else if (f.target === 'qualifications' && links.qualifications)
      history.push(links.qualifications);
    else if (f.target === 'detail' && f.slot) view(f.slot);
    else if (f.target === 'generate' && plan?.can_generate) generate(plan.name);
    else if (f.target === 'add' && plan?.can_generate)
      act({ mode: 'add', plan, date: f.date, user: f.therapist });
    else if (f.target === 'roll' && plan?.can_generate)
      act({ plan, mode: 'roll' });
    else if (plan) edit({ name: plan.name, readOnly: !plan.can_write });
    else setTab('plans');
  }
  const extra = [
    ...Object.entries(operations)
      .filter(([k]) => k !== 'add')
      .map(([key, label]) => ({ key, label })),
    { key: 'template', label: '班次模板' },
    { key: 'roll', label: '自动续排' },
  ];
  const startGeneration = (name: string) => {
    edit(undefined);
    generate(name);
  };
  return (
    <div className={s.shell}>
      <Tabs
        activeKey={tab}
        onChange={setTab}
        tabBarGutter={22}
        items={[
          { key: 'week', label: '排班工作台' },
          { key: 'plans', label: '排班计划' },
          { key: 'details', label: '排班明细' },
          { key: 'manage', label: '调班管理' },
          {
            key: 'issues',
            label: (
              <Space size={4}>
                排班异常
                {table && (
                  <Badge count={data?.issues.length || 0} color="#bf6719" />
                )}
              </Space>
            ),
          },
          { key: 'analysis', label: '排班分析' },
        ]}
      />
      {tab === 'plans' ? (
        <RosterPlans links={links} />
      ) : tab === 'details' ? (
        <RosterSlots initialDay={day} initialKeyword={keyword} />
      ) : (
        <>
          {error && (
            <Alert
              type="error"
              showIcon
              title={error}
              action={<Button onClick={reload}>重试</Button>}
            />
          )}
          {settings && scope ? (
            <div className={`${s.frame} ${s.command}`}>
              <div className={s.toolbar}>
                <div className={s.actions}>
                  <div className={s.weekNav}>
                    <Space.Compact>
                      <Button
                        aria-label="上一周"
                        icon={<LeftOutlined />}
                        onClick={() => next(-1)}
                      />
                      <DatePicker
                        allowClear={false}
                        aria-label="选择排班周"
                        value={dayjs(start)}
                        format={(v) =>
                          v.format('YYYY.MM.DD') +
                          ' – ' +
                          v.add(6, 'day').format('MM.DD')
                        }
                        style={{ width: 181 }}
                        onChange={(v) => {
                          if (v) setStart(monday(iso(v)));
                        }}
                      />
                      <Button
                        aria-label="下一周"
                        icon={<RightOutlined />}
                        onClick={() => next(1)}
                      />
                    </Space.Compact>
                    <Button onClick={() => setStart(monday(today))}>
                      本周
                    </Button>
                  </div>
                  <Select
                    aria-label="排班机构"
                    placeholder="选择机构"
                    style={{ width: 124 }}
                    options={settings.companies}
                    showSearch={{ optionFilterProp: 'label' }}
                    value={scope.company || undefined}
                    onChange={(company) => {
                      setData(undefined);
                      setScope({ company, department: '' });
                    }}
                  />
                  <Select
                    aria-label="排班科室"
                    placeholder="选择科室"
                    style={{ width: 124 }}
                    options={settings.departments}
                    showSearch={{ optionFilterProp: 'label' }}
                    value={scope.department || undefined}
                    onChange={(department) => {
                      setData(undefined);
                      setScope({ ...scope, department });
                    }}
                  />
                  <Button
                    type="text"
                    aria-label="刷新排班"
                    icon={<ReloadOutlined />}
                    onClick={reload}
                  />
                </div>
                <div className={s.actions}>
                  {settings.can_create && (
                    <Button onClick={() => edit({})}>新增计划</Button>
                  )}
                  {active?.can_generate && (
                    <>
                      <Dropdown
                        trigger={['click']}
                        menu={{
                          items: extra.filter(
                            (r) =>
                              active.configured ||
                              !['template', 'roll'].includes(r.key),
                          ),
                          onClick: ({ key }) =>
                            act({ plan: active, mode: key as Flow['mode'] }),
                        }}
                      >
                        <Button>
                          更多操作 <DownOutlined />
                        </Button>
                      </Dropdown>
                      <Button
                        onClick={() => generate(active.name)}
                        icon={<CalendarOutlined />}
                      >
                        生成排班
                      </Button>
                      <Button
                        type="primary"
                        aria-label="批量排班"
                        icon={<PlusOutlined />}
                        onClick={() => act({ mode: 'add', plan: active })}
                      >
                        批量排班
                      </Button>
                    </>
                  )}
                </div>
              </div>
              {!!active && (
                <div
                  className={s.between}
                  style={{
                    borderTop: '1px solid #e9eff1',
                    padding: '4px 12px',
                  }}
                >
                  <Space wrap size={8}>
                    <span className={s.muted}>操作计划</span>
                    <Select
                      aria-label="操作计划"
                      variant="borderless"
                      style={{ width: 205 }}
                      value={active.name}
                      onChange={pick}
                      options={data?.plans.map((p) => ({
                        value: p.name,
                        label: p.label,
                      }))}
                    />
                    <Tag color="cyan">第 {active.revision} 版</Tag>
                    <span className={s.muted}>
                      {active.starts_on} 至 {active.ends_on}
                    </span>
                    {active.can_generate && active.configured ? (
                      <button
                        type="button"
                        className={s.link}
                        onClick={() => act({ mode: 'roll', plan: active })}
                      >
                        {active.days
                          ? '自动续排 ' + active.days + ' 天'
                          : '自动续排未开启'}
                      </button>
                    ) : null}
                    <Button
                      type="link"
                      size="small"
                      onClick={() =>
                        edit({ name: active.name, readOnly: !active.can_write })
                      }
                    >
                      查看计划
                    </Button>
                  </Space>
                  <span className={s.muted}>
                    全科室周视图 · {settings.timezone}
                  </span>
                </div>
              )}
            </div>
          ) : (
            !error && <Skeleton active />
          )}
          {settings && scope && (!scope.company || !scope.department) ? (
            <Result title="请选择排班机构和科室" status="info" />
          ) : loading ? (
            !error && <Skeleton active paragraph={{ rows: 5 }} />
          ) : (
            data && (
              <>
                {!active && (
                  <Alert
                    type="info"
                    title="当前科室本周没有启用的排班计划"
                    description="可以切换周次，或查看计划的启用状态和有效期。已有班次可在「排班明细」中查看。"
                    action={
                      <Button onClick={() => setTab('plans')}>查看计划</Button>
                    }
                  />
                )}
                <Week
                  board={data}
                  today={today}
                  tab={tab}
                  setTab={setTab}
                  active={active}
                  action={act}
                  detail={view}
                  handle={handle}
                  change={(row, action) => modify({ row, action })}
                />
              </>
            )
          )}
        </>
      )}
      {settings && editor && (
        <PlanEditor
          {...editor}
          options={settings}
          onGenerate={startGeneration}
          onClose={() => edit(undefined)}
          onSaved={() => {
            edit(undefined);
            reload();
          }}
        />
      )}
      {generation && (
        <Generation
          name={generation}
          weekStart={
            data?.plans.some((p) => p.name === generation) ? start : undefined
          }
          projectNotice={
            data?.issues.find(
              (f) => f.plan === generation && f.kind === '项目差异',
            )?.text
          }
          links={links}
          onClose={() => generate(undefined)}
          onOpenPlan={(initialTab) => {
            edit({
              name: generation,
              initialTab,
              readOnly: initialTab === 'generated',
            });
            generate(undefined);
          }}
          onSaved={reload}
        />
      )}
      {detail && (
        <DetailDrawer
          name={detail}
          onClose={() => view(undefined)}
          onOpenPlan={(name) => {
            view(undefined);
            edit({ name, readOnly: true });
          }}
        />
      )}
      {change && (
        <ChangeModal
          {...change}
          timezone={settings?.timezone || ''}
          onClose={() => modify(undefined)}
          onSaved={() => {
            modify(undefined);
            reload();
          }}
        />
      )}
      {flow &&
        data &&
        (flow.mode === 'roll' || flow.mode === 'template' ? (
          <Controls
            flow={flow}
            close={() => act(undefined)}
            done={() => {
              act(undefined);
              reload();
            }}
          />
        ) : (
          <Batch
            flow={flow}
            board={data}
            today={today}
            siteNow={data.site_now || settings?.site_now}
            close={() => act(undefined)}
            done={() => {
              act(undefined);
              reload();
            }}
          />
        ))}
    </div>
  );
}
