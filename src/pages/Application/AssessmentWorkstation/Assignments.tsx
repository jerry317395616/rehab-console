import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Drawer,
  Empty,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import type { Context } from '../DoctorWorkstation/service';
import { PatientIdentity } from '../PatientIntake/PatientIdentity';
import { stages, statuses, type Task } from './service';
import TaskDrawer from './TaskDrawer';

export function MyEvaluations({
  context,
  disabled,
  refresh,
}: {
  context: Context;
  disabled: boolean;
  refresh: () => void;
}) {
  const [open, toggle] = useState(false);
  const [selected, select] = useState<string>();
  const [data, set] = useState<Task[]>();
  const [error, fail] = useState('');
  const [tick, reload] = useState(0);
  const { patient, key } = context.context;
  useEffect(() => {
    if (!open) return;
    let current = true;
    set(undefined);
    fail('');
    get<Task[]>('initial_assessment', 'mine', { key })
      .then((v) => {
        if (current) set(v);
      })
      .catch((e) => {
        if (current) fail(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [key, open, tick]);
  return (
    <>
      <Button disabled={disabled} onClick={() => toggle(true)}>
        本人评估
      </Button>
      <Drawer
        open={open}
        size="min(680px,100vw)"
        title="本人评估 · 本次就诊"
        onClose={() => toggle(false)}
        extra={<Button onClick={() => reload((t) => t + 1)}>刷新</Button>}
      >
        <PatientIdentity
          name={context.visit.row.patient_name}
          patient={patient}
          visit={context.visit.row.name}
        />
        {error ? (
          <Alert type="error" title={error} />
        ) : !data ? (
          <Spin />
        ) : !data.length ? (
          <Empty description="本次就诊没有分配给我的待评估任务" />
        ) : (
          data.map((t) => (
            <ProCard
              key={t.name}
              title={t.assessment_template}
              extra={
                <Button type="primary" onClick={() => select(t.name)}>
                  填写评估
                </Button>
              }
            >
              <Space wrap>
                <Tag color="cyan">{stages[t.stage]}</Tag>
                {statuses[t.status]} · 截止 {t.due_date} · {t.name}
              </Space>
            </ProCard>
          ))
        )}
        {selected && (
          <TaskDrawer
            key={selected}
            name={selected}
            patient={patient}
            close={() => {
              select(undefined);
              refresh();
            }}
            saved={() => reload((t) => t + 1)}
          />
        )}
      </Drawer>
    </>
  );
}

type Referral = {
  name: string;
  encounter: string;
  patient: string;
  template: string;
  stage: string;
  modified: string;
  due_date: string;
};
type Queue = {
  company: string;
  department: string;
  date: string;
  rows: Referral[];
};
const api = 'assessment_routing';
export function AssessmentRouting() {
  const [open, toggle] = useState(false);
  const [data, set] = useState<Queue>();
  const [row, select] = useState<Referral>();
  const [staff, choices] = useState<{ label: string; value: string }[]>();
  const [person, choose] = useState<string>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState('');
  const [notice, success] = useState('');
  const [tick, reload] = useState(0);
  const request = useRef('');
  useEffect(() => {
    if (!open) return;
    let current = true;
    set(undefined);
    fail('');
    select(undefined);
    get<Queue>(api, 'inbox')
      .then((v) => {
        if (current) set(v);
      })
      .catch((e) => {
        if (current) fail(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [open, tick]);
  useEffect(() => {
    if (!row) return;
    let current = true;
    choices(undefined);
    choose(undefined);
    fail('');
    success('');
    get<{ value: string; label: string }[]>(api, 'candidates', {
      name: row.name,
    })
      .then((v) => {
        if (current) choices(v);
      })
      .catch((e) => {
        if (current) fail(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [row]);
  const dispatch = async () => {
    if (busy || !row || !person) return;
    lock(true);
    fail('');
    try {
      const result = await post<{ task: string }>(api, 'assign', {
        name: row.name,
        modified: row.modified,
        assignee: person,
        request_id: request.current,
      });
      success('分派成功 · 评估任务 ' + result.task);
      select(undefined);
      reload((t) => t + 1);
    } catch (e) {
      fail(errorMessage(e));
    } finally {
      lock(false);
    }
  };
  return (
    <>
      <Button
        onClick={() => {
          success('');
          toggle(true);
        }}
      >
        评估分派
      </Button>
      <Drawer
        open={open}
        size="min(1040px,100vw)"
        title="评估分派"
        extra={
          <Button disabled={busy} onClick={() => reload((t) => t + 1)}>
            刷新
          </Button>
        }
        onClose={() => {
          if (!busy) toggle(false);
        }}
        closable={!busy}
      >
        {error && <Alert type="error" showIcon title={error} />}
        {notice && <Alert type="success" showIcon title={notice} />}
        {data ? (
          <>
            <ProTable<Referral>
              rowKey="name"
              headerTitle={
                data.company +
                ' · ' +
                data.department +
                ' · 待分派 ' +
                data.rows.length
              }
              options={false}
              search={false}
              dataSource={data.rows}
              size="small"
              scroll={{ x: 750, y: '48vh' }}
              pagination={{
                pageSize: 10,
                hideOnSinglePage: true,
                showSizeChanger: false,
              }}
              locale={{
                emptyText: <Empty description="本科室没有待分派的评估医嘱" />,
              }}
              columns={[
                {
                  title: '患者编号 / 就诊',
                  render: (_, r) => (
                    <>
                      {r.patient}
                      <br />
                      <small>{r.encounter}</small>
                    </>
                  ),
                },
                { title: '评估量表', dataIndex: 'template' },
                {
                  title: '阶段',
                  width: 100,
                  render: (_, r) => stages[r.stage],
                },
                {
                  title: '要求完成',
                  width: 142,
                  render: (_, r) => (
                    <Tag color={r.due_date < data.date ? 'red' : 'cyan'}>
                      {r.due_date}
                    </Tag>
                  ),
                },
                {
                  title: '操作',
                  width: 90,
                  render: (_, r) => (
                    <Button
                      type="link"
                      disabled={busy}
                      onClick={() => {
                        select(r);
                        choose(undefined);
                        choices(undefined);
                      }}
                    >
                      分派
                    </Button>
                  ),
                },
              ]}
            />
            {row && (
              <ProCard title={row.template} headerBordered>
                <p>
                  患者编号 {row.patient}　就诊 {row.encounter}　
                  {stages[row.stage]}　{row.due_date}
                </p>
                <Space wrap>
                  <Select
                    aria-label="本科室执行治疗师"
                    placeholder="选择本科室执行治疗师"
                    disabled={busy}
                    showSearch={{ optionFilterProp: 'label' }}
                    style={{ width: 260 }}
                    value={person}
                    options={staff}
                    loading={!staff && !error}
                    onChange={(v) => {
                      choose(v);
                      request.current = crypto.randomUUID();
                    }}
                  />
                  <Popconfirm
                    title="确认分派这项评估？"
                    description={
                      row.patient +
                      ' · ' +
                      row.template +
                      ' → ' +
                      staff?.find((s) => s.value === person)?.label
                    }
                    okText="确认分派"
                    cancelText="取消"
                    onConfirm={dispatch}
                  >
                    <Button type="primary" disabled={!person} loading={busy}>
                      确认分派
                    </Button>
                  </Popconfirm>
                </Space>
                {staff && !staff.length && (
                  <Alert
                    type="warning"
                    title="没有符合条件的治疗师，请核对本科室人员、账号及本次就诊授权。"
                  />
                )}
              </ProCard>
            )}
          </>
        ) : (
          !error && <Spin />
        )}
      </Drawer>
    </>
  );
}
