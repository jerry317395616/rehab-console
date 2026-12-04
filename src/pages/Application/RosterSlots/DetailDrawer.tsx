import { ClockCircleOutlined, FileTextOutlined } from '@ant-design/icons';
import { ProCard, ProDescriptions } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Drawer,
  Empty,
  Result,
  Spin,
  Tabs,
  Tag,
  Timeline,
} from 'antd';
import { useEffect, useState } from 'react';
import { OpsDetailTable } from '../OpsWorkspace';
import styles from './SlotForms.module.css';
import SlotSummary, { slotTime } from './SlotSummary';
import { api, type Detail, errorMessage, kinds, type Row } from './service';

const relatedKinds: Record<string, string> = {
  'Treatment Task': '治疗任务',
  'Patient Appointment': '原生预约',
  'Therapy Session': '治疗记录',
};

function ProjectTags({ row }: { row: Row }) {
  if (!row.projects.length)
    return <span className={styles.muted}>无可安排项目</span>;
  return (
    <div className={styles.chips}>
      {row.projects.map((p) => (
        <Tag key={p.value}>{p.label}</Tag>
      ))}
    </div>
  );
}

function Availability({ row }: { row: Row }) {
  return (
    <div className={styles.stack}>
      <ProCard
        title="班次可用时段"
        size="small"
        className={styles.card}
        extra={
          <span className={styles.metric}>{row.available_minutes} 分钟</span>
        }
      >
        {row.available_periods.length ? (
          <ul className={styles.windows}>
            {row.available_periods.map((p) => (
              <li key={p.starts_at + p.ends_at}>
                <ClockCircleOutlined /> {slotTime(p.starts_at, p.ends_at)}
              </li>
            ))}
          </ul>
        ) : (
          <span className={styles.muted}>当前班次没有可用时段</span>
        )}
        <p className={styles.note}>
          时段已扣除生效缺勤，实际可约情况以预约工作台的校验为准。
        </p>
      </ProCard>
      <ProCard title="人事影响时段" size="small" className={styles.card}>
        {row.hr_impacts.length ? (
          <ul className={styles.records}>
            {row.hr_impacts.map((p) => (
              <li key={p.kind + p.starts_at + p.ends_at}>
                <strong>{kinds[p.kind as keyof typeof kinds] || p.kind}</strong>
                <span>
                  {p.starts_at.slice(0, 16)} 至 {p.ends_at.slice(0, 16)}
                </span>
                <Tag color={p.uncertain ? 'warning' : undefined}>
                  {p.uncertain ? '需核实原始记录' : '已登记生效'}
                </Tag>
              </li>
            ))}
          </ul>
        ) : (
          <span className={styles.muted}>当前班次未发现缺勤影响</span>
        )}
      </ProCard>
    </div>
  );
}

export default function DetailDrawer({
  name,
  onClose,
  onOpenPlan,
}: {
  name: string;
  onClose: () => void;
  onOpenPlan?: (name: string) => void;
}) {
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setDetail(undefined);
    setError(undefined);
    api<Detail>('get_detail', { name })
      .then((value) => active && setDetail(value))
      .catch((reason) => active && setError(errorMessage(reason)));
    return () => {
      active = false;
    };
  }, [name, attempt]);
  const row = detail?.row;
  return (
    <Drawer
      open
      onClose={onClose}
      title="排班明细详情"
      size="min(780px, 100vw)"
      rootClassName={styles.drawer}
      destroyOnHidden
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      {error ? (
        <Result
          status="warning"
          title="无法加载明细"
          subTitle={error}
          extra={<Button onClick={() => setAttempt((v) => v + 1)}>重试</Button>}
        />
      ) : !row || !detail ? (
        <div className={styles.loading}>
          <Spin />
        </div>
      ) : (
        <>
          <SlotSummary row={row} />
          <Tabs
            className={styles.tabs}
            size="small"
            tabBarGutter={20}
            items={[
              {
                key: 'basic',
                label: '班次信息',
                children: (
                  <div className={styles.stack}>
                    <ProCard
                      className={styles.card}
                      size="small"
                      title="执行范围"
                    >
                      <ProDescriptions
                        column={1}
                        size="small"
                        dataSource={row}
                        columns={[
                          {
                            title: '可安排项目',
                            render: () => <ProjectTags row={row} />,
                          },
                          ...(detail.project_coverage?.length
                            ? [
                                {
                                  title: '项目生效时段',
                                  render: () => (
                                    <div className={styles.stack}>
                                      {detail.project_coverage?.map(
                                        (project) => (
                                          <span key={project.value}>
                                            {project.label}
                                            {' · '}
                                            {slotTime(
                                              project.starts_at,
                                              project.ends_at,
                                            )}
                                          </span>
                                        ),
                                      )}
                                    </div>
                                  ),
                                },
                              ]
                            : []),
                          {
                            title: '资质核验依据',
                            dataIndex: 'credential_reference',
                            renderText: (text) => text || '暂无记录',
                          },
                        ]}
                      />
                    </ProCard>
                    <ProCard
                      className={styles.card}
                      size="small"
                      title="来源计划"
                    >
                      <ProDescriptions
                        column={{ xs: 1, sm: 2 }}
                        size="small"
                        dataSource={row}
                        columns={[
                          { title: '计划名称', dataIndex: 'plan_title' },
                          { title: '计划版本', dataIndex: 'plan_revision' },
                          {
                            title: '原始排班人员',
                            dataIndex: 'original_person',
                          },
                        ]}
                      />
                      {detail.can_view_plan && onOpenPlan && (
                        <Button
                          className={styles.planLink}
                          icon={<FileTextOutlined />}
                          onClick={() => onOpenPlan(row.plan)}
                        >
                          查看完整来源计划
                        </Button>
                      )}
                    </ProCard>
                  </div>
                ),
              },
              {
                key: 'availability',
                label: '可用情况',
                children: <Availability row={row} />,
              },
              {
                key: 'related',
                label: '关联业务',
                children: (
                  <div className={styles.stack}>
                    <Alert
                      type={detail.related.has_occupancy ? 'warning' : 'info'}
                      showIcon
                      title={
                        detail.related.notice ||
                        (detail.related.has_occupancy
                          ? '该时段存在关联占用，变更前须先处理对应业务。'
                          : '当前未发现关联占用。')
                      }
                      description="此处展示有权读取的记录。变更校验会检查所有关联占用。"
                    />
                    {detail.related.records.length > 0 && (
                      <ProCard
                        title="关联业务记录"
                        className={styles.card}
                        size="small"
                      >
                        <OpsDetailTable
                          rowKey={(r) => r.kind + r.name}
                          dataSource={detail.related.records}
                          cardProps={false}
                          search={false}
                          options={false}
                          pagination={false}
                          columns={[
                            {
                              title: '业务记录',
                              key: 'identity',
                              render: (_, r) => (
                                <div className={styles.pair}>
                                  <strong>
                                    {relatedKinds[r.kind] || r.kind}
                                  </strong>
                                  <small>{r.name}</small>
                                </div>
                              ),
                            },
                            {
                              title: '业务时段',
                              key: 'period',
                              render: (_, r) => (
                                <div className={styles.pair}>
                                  <span>
                                    {r.starts_at?.slice(0, 16) || '—'}
                                  </span>
                                  <small>
                                    至 {r.ends_at?.slice(0, 16) || '—'}
                                  </small>
                                </div>
                              ),
                            },
                            { title: '状态', dataIndex: 'status' },
                          ]}
                        />
                      </ProCard>
                    )}
                  </div>
                ),
              },
              {
                key: 'history',
                label: '操作记录',
                children: (
                  <ProCard
                    title="班次操作记录"
                    size="small"
                    className={styles.card}
                  >
                    {detail.history.length ? (
                      <Timeline
                        items={detail.history.map((r) => ({
                          key: r.name,
                          content: (
                            <div className={styles.log}>
                              <strong>{r.content}</strong>
                              <small>
                                {r.creation?.slice(0, 19)} · {r.actor}
                              </small>
                              {r.changes.length > 0 && (
                                <dl className={styles.logDiff}>
                                  {r.changes.map((c) => (
                                    <div key={c.field}>
                                      <dt>{c.field}</dt>
                                      <dd>
                                        {c.before || '—'} → {c.after || '—'}
                                      </dd>
                                    </div>
                                  ))}
                                </dl>
                              )}
                            </div>
                          ),
                        }))}
                      />
                    ) : (
                      <Empty
                        description="暂无操作记录"
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                      />
                    )}
                  </ProCard>
                ),
              },
            ]}
          />
        </>
      )}
    </Drawer>
  );
}
