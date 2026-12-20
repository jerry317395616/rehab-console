import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  DeleteOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { ProCard, ProTable } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Tag,
} from 'antd';
import { useEffect, useState } from 'react';
import { stages } from '../AssessmentWorkstation/service';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import type { Scale, ScaleSet, SetItem } from '../DoctorWorkstation/initial';
import ui from '../Evaluation.module.css';

const api = 'assessment_packages';
type Options = { companies: string[]; departments: string[]; scales: Scale[] };
const labels: Record<string, string> = {
  'Rehab Physician': '开单医师',
  'Rehab Therapist': '康复治疗师',
  'Rehab Nurse': '康复护士',
};
function labelsOf(values?: string[]) {
  return values?.map((value) => ({ value, label: value }));
}
function ages(p: ScaleSet) {
  return p.min_age == null && p.max_age == null
    ? '不限年龄'
    : (p.min_age ?? 0) +
        ' 岁至 ' +
        (p.max_age == null ? '不限' : p.max_age + ' 岁');
}

export default function AssessmentPackages() {
  const { message, modal } = App.useApp();
  const [options, set] = useState<Options>();
  const [company, select] = useState<string>();
  const [rows, show] = useState<ScaleSet[]>();
  const [error, fail] = useState('');
  const [tick, reload] = useState(0);
  const [editing, edit] = useState<Partial<ScaleSet>>();
  const [items, change] = useState<SetItem[]>([]);
  const [busy, lock] = useState(false);
  const [dirty, mark] = useState(false);
  const [failure, stop] = useState('');
  const [history, versions] = useState<string>();
  const [form] = Form.useForm();
  useEffect(() => {
    let live = true;
    fail('');
    get<Options>(api, 'options')
      .then((o) => {
        if (live) {
          set(o);
          select((previous) =>
            previous && o.companies.includes(previous)
              ? previous
              : o.companies[0],
          );
        }
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [tick]);
  useEffect(() => {
    if (!company) return;
    let live = true;
    show(undefined);
    fail('');
    get<ScaleSet[]>(api, 'listing', { company })
      .then((r) => {
        if (live) show(r);
      })
      .catch((e) => {
        if (live) fail(errorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [company, tick]);
  const latest = new Map<string, ScaleSet>();
  for (const row of rows || [])
    if ((latest.get(row.id)?.version || 0) < row.version)
      latest.set(row.id, row);
  const start = (p?: ScaleSet) => {
    edit(p || {});
    mark(false);
    stop('');
    change(p?.items || []);
  };
  const update = (v: SetItem[]) => {
    change(v);
    mark(true);
  };
  const move = (i: number, d: number) => {
    const next = [...items];
    next.splice(i + d, 0, ...next.splice(i, 1));
    update(next);
  };
  const save = async (values: Partial<ScaleSet>) => {
    if (busy || !items.length) return;
    lock(true);
    stop('');
    try {
      await post(api, 'save', {
        ...values,
        id: editing?.id,
        version: editing?.version,
        company,
        items,
        request_id: crypto.randomUUID(),
      });
      edit(undefined);
      reload((n) => n + 1);
      message.success('套餐版本已保存');
    } catch (e) {
      stop(errorMessage(e));
    } finally {
      lock(false);
    }
  };
  const close = () => {
    if (busy) return;
    if (!dirty) {
      edit(undefined);
      return;
    }
    modal.confirm({
      title: '放弃本次套餐修改？',
      okText: '放弃修改',
      cancelText: '继续编辑',
      onOk: () => edit(undefined),
    });
  };
  const name = (id: string) =>
    options?.scales.find((r) => r.value === id)?.label || id;
  return (
    <>
      {error && (
        <Alert
          type="error"
          title={error}
          action={<Button onClick={() => reload((n) => n + 1)}>重试</Button>}
        />
      )}
      <ProTable<ScaleSet>
        headerTitle="机构与科室套餐"
        search={false}
        options={false}
        rowKey="id"
        loading={(!options && !error) || (!!company && !rows && !error)}
        dataSource={[...latest.values()]}
        pagination={{ pageSize: 15, hideOnSinglePage: true }}
        scroll={{ x: 850, y: 'calc(100vh - 338px)' }}
        locale={{
          emptyText: (
            <Empty
              description={
                options && !company ? '暂无授权机构' : '当前机构尚未配置套餐'
              }
            />
          ),
        }}
        toolBarRender={() => [
          <Select
            key="company"
            aria-label="套餐机构"
            value={company}
            style={{ minWidth: 170 }}
            options={labelsOf(options?.companies)}
            onChange={(v) => {
              show(undefined);
              select(v);
            }}
          />,
          <Button
            key="new"
            type="primary"
            disabled={!company}
            icon={<PlusOutlined aria-hidden />}
            onClick={() => start()}
          >
            新增评估套餐
          </Button>,
        ]}
        columns={[
          {
            title: '套餐 / 编码',
            render: (_, p) => (
              <>
                <b>{p.title}</b>
                <br />
                <small>
                  {p.id} · V{p.version}
                </small>
              </>
            ),
          },
          {
            title: '适用范围',
            render: (_, p) => (
              <>
                {p.department || '全机构'}
                <br />
                <small>{ages(p)}</small>
              </>
            ),
          },
          {
            title: '评估阶段',
            render: (_, p) => p.stages.map((s) => stages[s]).join('、'),
          },
          {
            title: '量表',
            render: (_, p) =>
              p.items.length +
              ' 项 · 必选 ' +
              p.items.filter((i) => i.required).length,
          },
          {
            title: '状态',
            width: 80,
            render: (_, p) => (
              <Tag color={p.enabled ? 'green' : 'default'}>
                {p.enabled ? '启用' : '停用'}
              </Tag>
            ),
          },
          {
            title: '操作',
            width: 160,
            render: (_, p) => (
              <Space>
                <Button type="link" size="small" onClick={() => start(p)}>
                  修订
                </Button>
                <Button type="link" size="small" onClick={() => versions(p.id)}>
                  历史版本
                </Button>
              </Space>
            ),
          },
        ]}
      />
      <Drawer
        open={!!history}
        title="套餐版本历史"
        size="min(640px,100vw)"
        onClose={() => versions(undefined)}
      >
        {rows
          ?.filter((r) => r.id === history)
          .map((p) => (
            <ProCard
              key={p.version}
              title={p.title + ' · V' + p.version}
              headerBordered
            >
              <p>
                {p.enabled ? '启用' : '停用'}　{p.actor}　
                {p.saved_at?.slice(0, 16)}
              </p>
              <p>
                {p.department || '全机构'}　{ages(p)}　
                {p.stages.map((s) => stages[s]).join('、')}
              </p>
              <p>{p.indication}</p>
              {p.items.map((i) => (
                <div key={i.template}>
                  {name(i.template)} · {i.required ? '必选' : '可选'}　
                  {labels[i.role || '']}
                </div>
              ))}
            </ProCard>
          ))}
      </Drawer>
      <Drawer
        open={!!editing}
        title={
          editing?.id
            ? '修订评估套餐 · V' + ((editing.version || 0) + 1)
            : '新增评估套餐'
        }
        size="min(820px,100vw)"
        onClose={close}
        closable={!busy}
        destroyOnHidden
        footer={
          <div className={ui.row}>
            <small>保存为独立版本，已开立的医嘱保留原内容。</small>
            <Space>
              <Button disabled={busy} onClick={close}>
                取消
              </Button>
              <Button
                type="primary"
                disabled={!items.length}
                loading={busy}
                onClick={() => form.submit()}
              >
                保存版本
              </Button>
            </Space>
          </div>
        }
      >
        {editing && (
          <Form
            form={form}
            layout="vertical"
            initialValues={{ enabled: true, stages: ['Initial'], ...editing }}
            onValuesChange={() => mark(true)}
            onFinish={save}
            disabled={busy}
            clearOnDestroy
          >
            {failure && <Alert showIcon type="error" title={failure} />}
            <ProCard title={company} headerBordered>
              <div className={ui.row}>
                <Form.Item
                  style={{ flex: 1 }}
                  name="title"
                  label="套餐名称"
                  rules={[{ required: true, whitespace: true }]}
                >
                  <Input maxLength={60} placeholder="请输入套餐名称" />
                </Form.Item>
                <Form.Item name="enabled" label="启用" valuePropName="checked">
                  <Switch />
                </Form.Item>
              </div>
              <Form.Item label="适用科室" name="department">
                <Select
                  showSearch={{ optionFilterProp: 'label' }}
                  allowClear
                  options={labelsOf(options?.departments)}
                  placeholder="全机构"
                  disabled={!!editing.id || busy}
                />
              </Form.Item>
              <Form.Item
                name="stages"
                label="适用评估阶段"
                rules={[
                  {
                    required: true,
                    type: 'array',
                    min: 1,
                    message: '至少选择一个评估阶段',
                  },
                ]}
              >
                <Checkbox.Group
                  options={Object.entries(stages).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                />
              </Form.Item>
              <Space wrap>
                <Form.Item name="min_age" label="最小年龄">
                  <InputNumber
                    min={0}
                    max={150}
                    precision={0}
                    placeholder="不限"
                  />
                </Form.Item>
                <Form.Item name="max_age" label="最大年龄">
                  <InputNumber
                    min={0}
                    max={150}
                    precision={0}
                    placeholder="不限"
                  />
                </Form.Item>
                <Form.Item name="indication" label="适用疾病与说明">
                  <Input
                    maxLength={160}
                    placeholder="供医生核对，不作自动诊断"
                    style={{ width: 280, maxWidth: '100%' }}
                  />
                </Form.Item>
              </Space>
            </ProCard>
            <ProCard
              title={'组合量表 · ' + items.length + ' / 30'}
              headerBordered
            >
              <Select
                aria-label="添加套餐量表"
                showSearch={{ optionFilterProp: 'label' }}
                value={undefined}
                placeholder="按名称搜索并添加量表"
                style={{ width: '100%' }}
                disabled={items.length >= 30 || busy}
                options={options?.scales.filter(
                  (s) => !items.some((i) => i.template === s.value),
                )}
                onChange={(template: string) =>
                  update([...items, { template, required: true }])
                }
              />
              {!options?.scales.length && (
                <Alert
                  type="info"
                  title="请先在量表目录新增量表并完成审核发布。"
                />
              )}
              {items.map((item, i) => (
                <div className={ui.line} key={item.template}>
                  <div className={ui.row}>
                    <b>
                      {i + 1}. {name(item.template)}
                    </b>
                    <Space wrap>
                      <Checkbox
                        checked={item.required}
                        onChange={(e) =>
                          update(
                            items.map((r) =>
                              r === item
                                ? { ...item, required: e.target.checked }
                                : r,
                            ),
                          )
                        }
                      >
                        必选
                      </Checkbox>
                      <Select
                        aria-label={item.template + '建议执行岗位'}
                        placeholder="建议执行岗位"
                        allowClear
                        style={{ width: 145 }}
                        value={item.role || undefined}
                        options={Object.entries(labels).map(
                          ([value, label]) => ({ value, label }),
                        )}
                        onChange={(role) =>
                          update(
                            items.map((r) =>
                              r === item ? { ...item, role } : r,
                            ),
                          )
                        }
                      />
                      <Button
                        type="text"
                        aria-label="上移"
                        disabled={i === 0 || busy}
                        icon={<ArrowUpOutlined />}
                        onClick={() => move(i, -1)}
                      />
                      <Button
                        type="text"
                        aria-label="下移"
                        disabled={i === items.length - 1 || busy}
                        icon={<ArrowDownOutlined />}
                        onClick={() => move(i, 1)}
                      />
                      <Button
                        type="text"
                        aria-label="移除量表"
                        icon={<DeleteOutlined />}
                        onClick={() => update(items.filter((r) => r !== item))}
                      />
                    </Space>
                  </div>
                </div>
              ))}
            </ProCard>
          </Form>
        )}
      </Drawer>
    </>
  );
}
