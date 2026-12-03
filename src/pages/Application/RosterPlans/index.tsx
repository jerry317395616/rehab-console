import {
  CalendarOutlined,
  MoreOutlined,
  PlusOutlined,
  ScheduleOutlined,
} from '@ant-design/icons';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { Alert, App, Button, Dropdown, Flex, Result, Spin, Tag } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { activeFilters, OpsDirectory, OpsFilter } from '../OpsWorkspace';
import Generation from './Generation';
import PlanEditor from './PlanEditor';
import PlanStatusForm from './PlanStatusForm';
import styles from './roster.module.css';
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
  initialTab?: 'basic' | 'slots' | 'people' | 'generated' | 'history';
};

export default function RosterPlans({ links = {} }: { links?: RosterLinks }) {
  const [status, setStatus] = useState('all');
  const [options, setOptions] = useState<Options>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<Editor>();
  const [generation, setGeneration] = useState<string>();
  const [toggle, setToggle] = useState<Plan>();
  const table = useRef<ActionType>(undefined);
  const { message } = App.useApp();
  useEffect(() => {
    let active = true;
    api<Options>('get_options')
      .then((value) => {
        if (active) {
          setOptions(value);
          setError('');
        }
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  function generate(name: string) {
    setEditor(undefined);
    setGeneration(name);
  }
  const columns: ProColumns<Plan>[] = [
    {
      title: '计划名称',
      dataIndex: 'plan_title',
      search: false,
      width: '25%',
      render: (_, row) => (
        <div className={styles.cell}>
          <button
            type="button"
            className={styles.titleLink}
            onClick={() => setEditor({ name: row.name, readOnly: true })}
          >
            {row.plan_title}
          </button>
          <span className={styles.sub}>
            {row.company} · {row.department}
          </span>
          <Flex gap={6} align="center">
            <Tag color={row.enabled ? 'success' : undefined}>
              {row.enabled ? '启用' : '停用'}
            </Tag>
            <small className={styles.sub}>版本 {row.revision}</small>
          </Flex>
        </div>
      ),
    },
    {
      title: '计划名称',
      dataIndex: 'keyword',
      hideInTable: true,
      order: 5,
      fieldProps: {
        'aria-label': '计划名称查询',
        placeholder: '搜索计划名称',
        allowClear: true,
      },
    },
    {
      title: '机构',
      dataIndex: 'company',
      valueType: 'select',
      hideInTable: true,
      order: 4,
      fieldProps: {
        'aria-label': '机构',
        showSearch: true,
        options: options?.companies,
      },
    },
    {
      title: '医疗科室',
      dataIndex: 'department',
      valueType: 'select',
      hideInTable: true,
      order: 3,
      fieldProps: {
        'aria-label': '医疗科室',
        showSearch: true,
        options: options?.departments,
      },
    },
    {
      title: '所属周',
      dataIndex: 'week',
      valueType: 'date',
      hideInTable: true,
      fieldProps: { 'aria-label': '所属周', placeholder: '选择周内任一日期' },
    },
    {
      title: '治疗师账号',
      dataIndex: 'therapist',
      hideInTable: true,
      fieldProps: { 'aria-label': '治疗师账号', placeholder: '输入完整账号' },
    },
    {
      title: '人员与项目',
      key: 'scope',
      search: false,
      width: '22%',
      render: (_, row) => (
        <div className={styles.cell}>
          <strong>{row.people_count} 人适用</strong>
          {Boolean(row.staff_summary?.length) && (
            <span>
              {row.staff_summary?.join('、')}
              {row.people_count > (row.staff_summary?.length || 0) ? ' 等' : ''}
            </span>
          )}
          {Boolean(row.project_summary?.length) && (
            <span className={styles.sub}>
              {row.project_summary?.join('、')}
            </span>
          )}
        </div>
      ),
    },
    {
      title: '每周班次',
      key: 'weekly',
      search: false,
      width: '24%',
      render: (_, row) => (
        <div className={styles.cell}>
          <strong>每周 {row.slots_count} 个时段</strong>
          {row.weekdays && (
            <div
              className={styles.week}
              role="img"
              aria-label={
                '有班次的星期：' +
                row.weekdays
                  .map((d) => ['一', '二', '三', '四', '五', '六', '日'][d])
                  .join('、')
              }
            >
              {['一', '二', '三', '四', '五', '六', '日'].map((day, i) => (
                <span
                  key={day}
                  data-active={row.weekdays?.includes(i)}
                  title={
                    '周' +
                    day +
                    (row.weekdays?.includes(i) ? '有班次' : '无班次')
                  }
                >
                  {day}
                </span>
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      title: '有效期',
      key: 'period',
      search: false,
      width: '13%',
      render: (_, row) => (
        <div className={styles.dates}>
          <span>{row.starts_on}</span>
          <span className={styles.sub}>至 {row.ends_on}</span>
        </div>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      search: false,
      render: (_, row) => {
        const items = [
          ...(row.can_create && !row.hidden_links
            ? [
                {
                  key: 'copy',
                  label: '复制计划',
                  onClick: () => setEditor({ name: row.name, copy: true }),
                },
              ]
            : []),
          ...(row.can_write
            ? [
                {
                  key: 'toggle',
                  label: row.enabled ? '停用计划' : '启用计划',
                  onClick: () => setToggle(row),
                },
              ]
            : []),
        ];
        return (
          <div className={styles.rowActions}>
            {row.can_generate && Boolean(row.enabled) && (
              <Button
                size="small"
                aria-label="生成排班"
                icon={<ScheduleOutlined />}
                onClick={() => generate(row.name)}
              >
                生成排班
              </Button>
            )}
            <Flex gap={2} align="center">
              {row.can_write && (
                <Button
                  type="link"
                  size="small"
                  onClick={() => setEditor({ name: row.name })}
                >
                  编辑
                </Button>
              )}
              {!row.can_write && (
                <Button
                  type="link"
                  size="small"
                  onClick={() => setEditor({ name: row.name, readOnly: true })}
                >
                  查看
                </Button>
              )}
              {items.length > 0 && (
                <Dropdown trigger={['click']} menu={{ items }}>
                  <Button
                    size="small"
                    type="text"
                    icon={<MoreOutlined />}
                    aria-label={row.plan_title + '的更多操作'}
                  />
                </Dropdown>
              )}
            </Flex>
          </div>
        );
      },
    },
  ];
  if (!options)
    return error ? (
      <Result
        status="warning"
        title="无法加载排班计划管理"
        subTitle={error}
        extra={<Button onClick={() => setAttempt((v) => v + 1)}>重试</Button>}
      />
    ) : (
      <Spin aria-label="正在加载排班计划" />
    );
  return (
    <div className={styles.workspace}>
      {error && (
        <Alert
          showIcon
          type="error"
          title={error}
          action={
            <Button size="small" onClick={() => table.current?.reload()}>
              重新查询
            </Button>
          }
        />
      )}
      <OpsDirectory<Plan>
        heading="排班规则目录"
        icon={<CalendarOutlined />}
        failed={Boolean(error)}
        emptyMessage="没有符合条件的排班计划"
        filters={
          <OpsFilter
            label="筛选启停状态"
            value={status}
            onChange={setStatus}
            options={activeFilters}
          />
        }
        primaryAction={
          options.can_create && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setEditor({})}
            >
              新增排班计划
            </Button>
          )
        }
        columns={columns}
        actionRef={table}
        rowKey="name"
        tableLayout="fixed"
        options={false}
        toolBarRender={false}
        params={{ enabled: status === 'all' ? undefined : status }}
        request={async ({
          current,
          pageSize,
          keyword,
          company,
          department,
          therapist,
          week,
          enabled,
        }) => {
          try {
            const result = await api<{
              data: Plan[];
              total: number;
              success: boolean;
            }>('get_plans', {
              current,
              page_size: pageSize,
              keyword,
              company,
              department,
              therapist,
              week,
              enabled,
            });
            setError('');
            return result;
          } catch (cause) {
            setError(errorMessage(cause));
            return { data: [], total: 0, success: false };
          }
        }}
      />
      {editor && (
        <PlanEditor
          {...editor}
          options={options}
          onClose={() => setEditor(undefined)}
          onSaved={() => table.current?.reload()}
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
          onSaved={() => table.current?.reload()}
        />
      )}
      {toggle && (
        <PlanStatusForm
          plan={toggle}
          onClose={() => setToggle(undefined)}
          onSaved={() => {
            setToggle(undefined);
            message.success('计划状态已更新');
            table.current?.reload();
          }}
        />
      )}
    </div>
  );
}
