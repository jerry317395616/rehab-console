import { SortAscendingOutlined, UserOutlined } from '@ant-design/icons';
import {
  type ActionType,
  type ProColumns,
  ProTable,
} from '@ant-design/pro-components';
import { Button, Dropdown, Grid, Result } from 'antd';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { statusOf } from '@/services/rehab/auth';
import {
  DirectoryPane,
  StaffName,
  staffColumns,
} from '../Personnel/DirectoryPane';
import styles from '../Personnel/DirectoryPane.module.css';
import CreateUserDrawer from './CreateUserDrawer';
import {
  getRoleAccess,
  getUsers,
  type RoleAccess,
  type UserRow,
  type UserSearch,
} from './service';
import UserRolesDrawer from './UserRolesDrawer';

const sortFields = {
  modified: '更新时间',
  full_name: '姓名',
  username: '用户名',
  email: '邮箱',
};
const columns: ProColumns<UserRow>[] = [
  {
    title: '关键词',
    dataIndex: 'keyword',
    hideInTable: true,
    fieldProps: {
      placeholder: '姓名、用户名或邮箱',
      maxLength: 120,
      allowClear: true,
    },
  },
  {
    title: '姓名',
    dataIndex: 'full_name',
    render: (_, row) => <StaffName name={row.full_name || row.name} />,
    search: false,
    sorter: true,
    ellipsis: true,
    width: 160,
  },
  {
    title: '用户名',
    dataIndex: 'username',
    search: false,
    sorter: true,
    ellipsis: true,
    width: 160,
  },
  {
    title: '邮箱',
    dataIndex: 'email',
    search: false,
    sorter: true,
    ellipsis: true,
    copyable: true,
    width: 240,
  },
  {
    title: '状态',
    dataIndex: 'enabled',
    valueType: 'select',
    width: 100,
    valueEnum: {
      1: { text: '启用', status: 'Success' },
      0: { text: '停用', status: 'Default' },
    },
  },
  {
    title: '用户类型',
    dataIndex: 'user_type',
    valueType: 'select',
    width: 130,
    valueEnum: {
      'System User': { text: '系统用户' },
      'Website User': { text: '网站用户' },
    },
  },
  {
    title: '更新时间',
    dataIndex: 'modified',
    valueType: 'dateTime',
    search: false,
    sorter: true,
    defaultSortOrder: 'descend',
    width: 180,
  },
];

export type PersonnelAccountActions = {
  onCreate?: () => void;
  onEdit?: (user: string) => void;
};

export default function UserList({
  initialKeyword,
  personnelActions,
}: {
  initialKeyword?: string;
  personnelActions?: PersonnelAccountActions;
} = {}) {
  const actionRef = useRef<ActionType>(undefined);
  const [failure, setFailure] = useState<'403' | '500'>();
  const [roleAccess, setRoleAccess] = useState<RoleAccess>();
  const [roleUser, setRoleUser] = useState<string>();
  const inPersonnel = !!personnelActions;
  const wide = Grid.useBreakpoint().md;
  const [mobileSort, setMobileSort] = useState('modified:descend');
  const refreshRoleAccess = useCallback(() => {
    if (inPersonnel) return;
    getRoleAccess()
      .then(setRoleAccess)
      .catch(() => setRoleAccess(undefined));
  }, [inPersonnel]);
  useEffect(refreshRoleAccess, [refreshRoleAccess]);
  if (failure) {
    return (
      <Result
        status={failure}
        title={
          failure === '403'
            ? '当前账号没有读取用户列表的权限'
            : '暂时无法读取用户列表'
        }
        extra={<Button onClick={() => setFailure(undefined)}>重新加载</Button>}
      />
    );
  }
  return (
    <div className={styles.workspace}>
      <DirectoryPane
        title="登录账号"
        icon={<UserOutlined />}
        detail="账号状态、用户类型与角色"
        actions={
          personnelActions
            ? [
                personnelActions.onCreate && (
                  <Button
                    key="add-person"
                    type="primary"
                    onClick={personnelActions.onCreate}
                  >
                    新增人员
                  </Button>
                ),
              ]
            : [
                <CreateUserDrawer
                  key="create-user"
                  onCreated={() => {
                    void actionRef.current?.reload();
                  }}
                />,
              ]
        }
      />
      <ProTable<UserRow, UserSearch & { mobileSort?: string }>
        actionRef={actionRef}
        form={{ initialValues: { keyword: initialKeyword } }}
        rowKey="name"
        className={styles.records}
        columns={staffColumns<UserRow>(
          personnelActions
            ? personnelActions.onEdit
              ? [
                  ...columns,
                  {
                    title: '操作',
                    valueType: 'option',
                    key: 'personnel-jobs',
                    width: 140,
                    fixed: wide ? 'right' : undefined,
                    render: (_, row) =>
                      !['Administrator', 'Guest'].includes(row.name) && (
                        <Button
                          type="link"
                          onClick={() => personnelActions.onEdit?.(row.name)}
                        >
                          配置康复岗位
                        </Button>
                      ),
                  },
                ]
              : columns
            : roleAccess?.can_view
              ? [
                  ...columns,
                  {
                    title: '操作',
                    key: 'role_actions',
                    valueType: 'option',
                    width: 140,
                    fixed: wide ? 'right' : undefined,
                    render: (_, row) =>
                      !roleAccess.is_administrator &&
                      ['Administrator', 'Guest'].includes(row.name) ? null : (
                        <Button
                          type="link"
                          onClick={() => setRoleUser(row.name)}
                        >
                          {roleAccess.can_edit &&
                          !['Administrator', 'Guest'].includes(row.name)
                            ? '角色与权限'
                            : '查看角色'}
                        </Button>
                      ),
                  },
                ]
              : columns,
        )}
        params={wide ? undefined : { mobileSort }}
        request={({ mobileSort: selectedSort, ...params }, sort) => {
          if (!selectedSort) return getUsers(params, sort);
          const [key, direction] = selectedSort.split(':');
          return getUsers(params, {
            [key]: direction === 'descend' ? 'descend' : 'ascend',
          });
        }}
        headerTitle={wide ? '用户列表' : undefined}
        options={wide ? undefined : { density: false, setting: false }}
        toolBarRender={
          wide
            ? undefined
            : () => [
                <Dropdown
                  key="sort"
                  trigger={['click']}
                  menu={{
                    selectable: true,
                    selectedKeys: [mobileSort],
                    items: Object.entries(sortFields).flatMap(([key, text]) => [
                      { key: `${key}:ascend`, label: `${text}升序` },
                      { key: `${key}:descend`, label: `${text}降序` },
                    ]),
                    onClick: ({ key }) => {
                      setMobileSort(key);
                      actionRef.current?.setPageInfo?.({ current: 1 });
                    },
                  }}
                >
                  <Button
                    aria-label="账号排序"
                    size="small"
                    icon={<SortAscendingOutlined aria-hidden />}
                  >
                    排序
                  </Button>
                </Dropdown>,
              ]
        }
        search={{ labelWidth: 'auto', defaultCollapsed: true }}
        pagination={{
          defaultPageSize: 20,
          pageSizeOptions: [10, 20, 50, 100],
          showSizeChanger: Boolean(wide),
          simple: !wide,
        }}
        scroll={
          wide
            ? {
                x:
                  roleAccess?.can_view || personnelActions?.onEdit ? 1110 : 970,
              }
            : undefined
        }
        dateFormatter="string"
        onRequestError={(error) => {
          const status = statusOf(error);
          setFailure(status === 401 || status === 403 ? '403' : '500');
          if (status === 401)
            window.dispatchEvent(new Event('rehab:session-expired'));
        }}
      />
      {!inPersonnel && (
        <UserRolesDrawer
          user={roleUser}
          onClose={() => setRoleUser(undefined)}
          onSaved={() => {
            void actionRef.current?.reload();
            refreshRoleAccess();
          }}
        />
      )}
    </div>
  );
}
