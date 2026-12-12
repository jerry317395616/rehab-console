import { EnvironmentOutlined, PlusOutlined } from '@ant-design/icons';
import type { ActionType, ProColumns } from '@ant-design/pro-components';
import { Alert, Button, Space, Spin, Tabs } from 'antd';
import { useEffect, useRef, useState } from 'react';
import EquipmentCatalog from '../EquipmentCatalog';
import {
  activeFilters,
  OpsDirectory,
  OpsFilter,
  OpsIdentity,
} from '../OpsWorkspace';
import RoomEditor, { type Editor } from './RoomEditor';
import { api, errorMessage, links, type Options, type Room } from './service';

export default function TreatmentResources() {
  const table = useRef<ActionType>(undefined);
  const [statusFilter, setStatusFilter] = useState('all');
  const [options, setOptions] = useState<Options>();
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let active = true;
    setError(undefined);
    api<Options>('get_options')
      .then((value) => active && setOptions(value))
      .catch((reason) => active && setError(errorMessage(reason)));
    return () => {
      active = false;
    };
  }, [attempt]);
  const fields = new Set(options?.read_fields || []);
  const columns: ProColumns<Room>[] = [
    {
      title: '关键词',
      dataIndex: 'keyword',
      hideInTable: true,
      fieldProps: { placeholder: '场地名称或大屏代号' },
    },
    {
      title: '场地名称',
      dataIndex: 'resource_name',
      search: false,
      hideInTable: !fields.has('resource_name') && !fields.has('display_label'),
      render: (_, room) => (
        <OpsIdentity
          name={
            fields.has('resource_name')
              ? room.resource_name || room.name
              : room.display_label || room.name
          }
          detail={
            fields.has('resource_name') && fields.has('display_label')
              ? room.display_label
              : undefined
          }
          onOpen={() => setEditor({ mode: 'view', name: room.name })}
        />
      ),
    },
    ...(['company', 'department'] as const).map((field) => ({
      title: field === 'company' ? '所属机构' : '医疗科室',
      dataIndex: field,
      valueType: 'select' as const,
      search: options?.link_fields.includes(field) ? undefined : false,
      hideInTable: !fields.has(field),
      request: ({ keyWords }: { keyWords?: string }) =>
        links(field, keyWords || ''),
      fieldProps: { showSearch: true, filterOption: false },
    })),
    {
      title: '治疗区域',
      dataIndex: 'area',
      search: false,
      hideInTable: !fields.has('area'),
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      width: 92,
      valueEnum: {
        0: { text: '停用', status: 'Default' },
        1: { text: '启用', status: 'Success' },
      },
      search: false,
      hideInTable: !fields.has('enabled'),
    },
    {
      title: '操作',
      valueType: 'option',
      width: 120,
      render: (_, row) => (
        <Space>
          <Button
            type="link"
            onClick={() => setEditor({ mode: 'view', name: row.name })}
          >
            详情
          </Button>
          {row.can_edit && (
            <Button
              type="link"
              onClick={() => setEditor({ mode: 'edit', name: row.name })}
            >
              编辑
            </Button>
          )}
        </Space>
      ),
    },
  ];
  return (
    <Tabs
      items={[
        {
          key: 'room',
          label: '治疗场地',
          children: !options ? (
            error ? (
              <Alert
                type="error"
                showIcon
                title="无法加载场地目录"
                description={error}
                action={
                  <Button onClick={() => setAttempt((n) => n + 1)}>重试</Button>
                }
              />
            ) : (
              <Spin aria-label="正在加载场地目录" />
            )
          ) : (
            <>
              {error && <Alert type="error" showIcon title={error} />}
              <OpsDirectory<Room>
                heading="场地目录"
                icon={<EnvironmentOutlined />}
                emptyMessage="当前范围暂无治疗场地"
                failed={Boolean(error)}
                filters={
                  fields.has('enabled') && (
                    <OpsFilter
                      label="筛选启停状态"
                      value={statusFilter}
                      onChange={setStatusFilter}
                      options={activeFilters}
                    />
                  )
                }
                params={{
                  enabled:
                    fields.has('enabled') && statusFilter !== 'all'
                      ? statusFilter
                      : undefined,
                }}
                rowKey="name"
                actionRef={table}
                columns={columns}
                tableLayout="fixed"
                scroll={{ x: 700 }}
                search={{ labelWidth: 'auto' }}
                request={async ({
                  current,
                  pageSize,
                  keyword,
                  company,
                  department,
                  enabled,
                }) => {
                  try {
                    const value = await api<{
                      data: Room[];
                      total: number;
                      success: boolean;
                    }>('list_rooms', {
                      current,
                      page_size: pageSize,
                      keyword,
                      company,
                      department,
                      enabled,
                    });
                    setError(undefined);
                    return value;
                  } catch (reason) {
                    setError(errorMessage(reason));
                    return { success: false, data: [], total: 0 };
                  }
                }}
                primaryAction={
                  options?.can_create && (
                    <Button
                      key="create"
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => setEditor({ mode: 'create' })}
                    >
                      新增治疗场地
                    </Button>
                  )
                }
              />
              {editor && options && (
                <RoomEditor
                  editor={editor}
                  options={options}
                  onClose={() => setEditor(undefined)}
                  onSaved={() => table.current?.reload()}
                />
              )}
            </>
          ),
        },
        { key: 'equipment', label: '治疗设备', children: <EquipmentCatalog /> },
      ]}
    />
  );
}
