import { AuditOutlined, MoreOutlined, PlusOutlined } from '@ant-design/icons';
import {
  type ActionType,
  ModalForm,
  type ProColumns,
  ProDescriptions,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Drawer,
  Dropdown,
  Form,
  type MenuProps,
  Space,
} from 'antd';
import React, { useEffect, useRef, useState } from 'react';
import { OpsDirectory, OpsFilter, OpsIdentity } from '../OpsWorkspace';
import InspectionEditor from './InspectionEditor';
import {
  deviceOptions,
  errorMessage,
  type InspectionOptions,
  inspectionApi,
  inspectionSave,
  type Page,
  type Plan,
  type PlanContext,
} from './inspectionService';
import PlanEditor, { type PlanEditorState } from './PlanEditor';

export default function InspectionPlans({
  device,
  readOnly = false,
  onChanged,
}: {
  device?: string;
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const action = useRef<ActionType>(undefined);
  const [form] = Form.useForm();
  const [options, setOptions] = useState<InspectionOptions>();
  const [optionError, setOptionError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState<string>();
  const [view, setView] = useState('all');
  const [editor, setEditor] = useState<PlanEditorState>();
  const [inspecting, setInspecting] = useState<string>();
  const [detail, setDetail] = useState<PlanContext>();
  const [retiring, setRetiring] = useState<Plan>();
  const [saving, setSaving] = useState(false);
  const working = useRef(false);
  const { message } = App.useApp();
  useEffect(() => {
    let active = true;
    setOptionError(undefined);
    inspectionApi<InspectionOptions>('get_options')
      .then((value) => {
        if (active) setOptions(value);
      })
      .catch((reason) => {
        if (active) setOptionError(errorMessage(reason));
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const readable = new Set(options?.plan_fields || []);
  const changed = () => {
    action.current?.reload();
    onChanged?.();
  };
  async function openDetail(name: string) {
    try {
      setDetail(await inspectionApi<PlanContext>('get_plan', { name }));
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }
  const columns: ProColumns<Plan>[] = [
    {
      title: '医疗科室',
      dataIndex: 'department',
      hideInTable: true,
      search: device ? false : undefined,
    },
    {
      title: '关键词',
      order: 100,
      dataIndex: 'keyword',
      hideInTable: true,
      fieldProps: { placeholder: '计划名称或记录编号', maxLength: 120 },
    },
    {
      title: '计划名称',
      dataIndex: 'plan_title',
      search: false,
      width: 156,
      hideInTable: !readable.has('plan_title'),
      render: (_, row) => (
        <OpsIdentity
          name={row.plan_title || row.name}
          onOpen={() => openDetail(row.name)}
        />
      ),
    },
    {
      title: '设备',
      dataIndex: 'device',
      valueType: 'select',
      width: 124,
      search: device ? false : undefined,
      request: ({ keyWords }) => deviceOptions(keyWords || ''),
      fieldProps: { showSearch: true },
      render: (_, row) => row.resource || '-',
    },
    {
      title: '所属机构',
      dataIndex: 'company',
      width: 110,
      hideInTable: !readable.has('company'),
      search: !device && readable.has('company') ? undefined : false,
    },
    {
      title: '责任人',
      dataIndex: 'assigned_to',
      width: 112,
      hideInTable: !readable.has('assigned_to'),
      search: false,
    },
    {
      title: '间隔（天）',
      dataIndex: 'interval_days',
      width: 92,
      hideInTable: !readable.has('interval_days'),
      search: false,
    },
    {
      title: '应检状态',
      dataIndex: 'due_state',
      width: 120,
      search: false,
      valueEnum: {
        future: { text: '未到期', status: 'Success' },
        today: { text: '今日应检', status: 'Warning' },
        overdue: { text: '已逾期', status: 'Error' },
        unknown: { text: '需要核验', status: 'Warning' },
      },
      render: (label, row) => (
        <div>
          {label}
          {row.next_due && <div title="下次应检">{row.next_due}</div>}
        </div>
      ),
    },
    {
      title: '最近合格时间',
      dataIndex: 'last_passed_at',
      valueType: 'dateTime',
      width: 112,
      search: false,
    },
    {
      title: '计划状态',
      dataIndex: 'status',
      width: 86,
      search: false,
      hideInTable: !readable.has('status'),
      valueEnum: {
        Active: { text: '启用', status: 'Success' },
        Retired: { text: '停用', status: 'Default' },
      },
    },
    {
      title: '操作',
      valueType: 'option',
      width: 166,
      fixed: 'right',
      render: (_, row) => {
        const manage = row.can_manage && row.status === 'Active';
        const items: MenuProps['items'] = [];
        if (!readOnly && options?.can_create_plans) {
          items.push({
            key: 'copy',
            label: '复制新建',
            onClick: () => setEditor({ mode: 'copy', name: row.name, device }),
          });
          if (manage)
            items.push({
              key: 'replace',
              label: '调整版本',
              onClick: () =>
                setEditor({ mode: 'replace', name: row.name, device }),
            });
        }
        if (!readOnly && manage)
          items.push({
            key: 'retire',
            label: '停用',
            danger: true,
            onClick: () => {
              form.resetFields();
              setError(undefined);
              setRetiring(row);
            },
          });
        return (
          <Space size={2} wrap>
            <Button type="link" onClick={() => openDetail(row.name)}>
              详情
            </Button>
            {!readOnly && row.can_inspect && (
              <Button type="link" onClick={() => setInspecting(row.name)}>
                执行巡检
              </Button>
            )}
            {items.length > 0 && (
              <Dropdown trigger={['click']} menu={{ items }}>
                <Button
                  type="text"
                  icon={<MoreOutlined />}
                  aria-label="更多计划操作"
                />
              </Dropdown>
            )}
          </Space>
        );
      },
    },
  ];
  return (
    <>
      {optionError && (
        <Alert
          type="error"
          showIcon
          title="无法加载巡检权限和计划字段"
          description={optionError}
          action={<Button onClick={() => setRetry((v) => v + 1)}>重试</Button>}
        />
      )}
      {error && <Alert type="error" title={error} showIcon />}

      <OpsDirectory<Plan>
        heading="巡检计划清单"
        icon={<AuditOutlined />}
        emptyMessage="当前范围和状态下暂无巡检计划"
        failed={Boolean(error)}
        filters={
          <OpsFilter
            label="巡检计划清单视图"
            value={view}
            onChange={setView}
            options={[
              { value: 'all', label: '全部计划' },
              { value: 'mine', label: '我的待检' },
              { value: 'today', label: '今日应检' },
              { value: 'overdue', label: '已逾期' },
              { value: 'retired', label: '已停用' },
            ]}
          />
        }
        actionRef={action}
        rowKey="name"
        columns={columns}
        params={{ device, view }}
        search={{ labelWidth: 'auto' }}
        tableLayout="fixed"
        scroll={{ x: 1078 }}
        pagination={{ defaultPageSize: 20 }}
        request={async (params) => {
          try {
            const result = await inspectionApi<Page<Plan>>('get_plans', {
              device: device || params.device,
              keyword: params.keyword,
              company: params.company,
              department: params.department,
              view,
              current: params.current,
              page_size: params.pageSize,
            });
            setError(undefined);
            return result;
          } catch (reason) {
            setError(errorMessage(reason));
            return { data: [], total: 0, success: false };
          }
        }}
        primaryAction={
          !readOnly &&
          options?.can_create_plans && (
            <Button
              key="create"
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setEditor({ mode: 'new', device })}
            >
              新建巡检计划
            </Button>
          )
        }
      />
      <PlanEditor
        editor={editor}
        options={options}
        onClose={() => setEditor(undefined)}
        onSaved={changed}
      />
      <InspectionEditor
        name={inspecting}
        onClose={() => setInspecting(undefined)}
        onSaved={changed}
      />
      <Drawer
        title="巡检计划详情"
        open={Boolean(detail)}
        onClose={() => setDetail(undefined)}
        size="min(900px, 100vw)"
        destroyOnHidden
      >
        {detail && (
          <>
            <ProDescriptions
              column={{ xs: 1, sm: 2 }}
              dataSource={detail.plan}
              columns={[
                { title: '计划编号', dataIndex: 'name' },
                { title: '计划名称', dataIndex: 'plan_title' },
                { title: '设备', dataIndex: 'resource' },
                { title: '所属机构', dataIndex: 'company' },
                { title: '责任人', dataIndex: 'assigned_to' },
                { title: '首次应检', dataIndex: 'first_due' },
                { title: '巡检间隔（天）', dataIndex: 'interval_days' },
                { title: '下次应检', dataIndex: 'next_due' },
                { title: '替换的原计划', dataIndex: 'supersedes_plan' },
                { title: '规范依据', dataIndex: 'reference' },
              ]}
            />
            <ProTable
              rowKey="key"
              search={false}
              options={false}
              pagination={false}
              dataSource={detail.schema}
              columns={[
                { title: '序号', valueType: 'index', width: 70 },
                { title: '检查项目', dataIndex: 'label' },
              ]}
            />
          </>
        )}
      </Drawer>
      <ModalForm
        scrollToFirstError={{ block: 'center', focus: true }}
        form={form}
        title="停用巡检计划"
        open={Boolean(retiring)}
        modalProps={{
          destroyOnHidden: true,
          closable: !saving,
          keyboard: !saving,
          mask: { closable: !saving },
        }}
        onOpenChange={(open) => {
          if (!open && !working.current) setRetiring(undefined);
        }}
        onFinish={async (values) => {
          if (!retiring || working.current) return false;
          working.current = true;
          setError(undefined);
          setSaving(true);
          try {
            await inspectionSave('retire_plan', {
              name: retiring.name,
              modified: retiring.modified,
              reason: values.reason,
            });
            message.success('巡检计划已停用');
            setRetiring(undefined);
            changed();
            return true;
          } catch (reason) {
            setError(errorMessage(reason));
            return false;
          } finally {
            working.current = false;
            setSaving(false);
          }
        }}
      >
        <Alert
          type="warning"
          title="停用后保留历史检查记录"
          description="到期未完成巡检或仍有未处理巡检异常的计划，不能通过停用清除设备限制。"
          showIcon
        />
        {error && <Alert type="error" title={error} showIcon />}
        <ProFormTextArea
          name="reason"
          label="停用原因"
          rules={[{ required: true }]}
          fieldProps={{ maxLength: 2000 }}
        />
      </ModalForm>
    </>
  );
}
