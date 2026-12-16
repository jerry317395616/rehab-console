import {
  ModalForm,
  ProFormSelect,
  ProFormTextArea,
  ProTable,
} from '@ant-design/pro-components';
import { Alert, App, Button, Input, Select, Skeleton, Space } from 'antd';
import { useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import PersonnelDrawer from '../Personnel/PersonnelDrawer';
import {
  type Members,
  members,
  type Person,
  type StaffOption,
  staffOptions,
  transfer,
} from './directory';
import type { DepartmentNode } from './service';

export default function DepartmentPeople({
  department,
  nodes,
  onSaved,
}: {
  department: DepartmentNode;
  nodes: DepartmentNode[];
  onSaved: () => void;
}) {
  const [result, setResult] = useState<Members>();
  const [error, setError] = useState('');
  const [create, setCreate] = useState(false);
  const [attempt, retry] = useState(0);
  const [search, setSearch] = useState('');
  const [job, setJob] = useState<string>();
  const [move, setMove] = useState<Person | 'in'>();
  const [choices, setChoices] = useState<StaffOption[]>([]);
  const [moveError, setMoveError] = useState('');
  const { message } = App.useApp();
  const company = department.company || '';
  const name = department.name;
  function complete() {
    setMove(undefined);
    setCreate(false);
    retry((r) => r + 1);
    onSaved();
  }
  useEffect(() => {
    let active = true;
    setResult(undefined);
    setError('');
    members(name)
      .then((r) => {
        if (active) setResult(r);
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [name, attempt]);
  if (error)
    return (
      <Alert
        type="error"
        title={error}
        action={<Button onClick={() => retry((n) => n + 1)}>重试</Button>}
      />
    );
  if (!result) return <Skeleton active />;
  const targets = nodes.filter(
    (n) => n.company === company && !n.disabled && n.name !== name,
  );
  const visible = result.data.filter(
    (r) =>
      (!job || r.designation === job) &&
      [r.employee_name, r.employee_number, r.name].some((v) =>
        v?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  return (
    <>
      <Space wrap>
        <Input
          aria-label="查找在职人员"
          placeholder="姓名、工号或员工编号"
          allowClear
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          aria-label="筛选职务"
          placeholder="全部职务"
          style={{ minWidth: 128 }}
          allowClear
          value={job}
          onChange={setJob}
          options={[
            ...new Set(result.data.map((r) => r.designation).filter(Boolean)),
          ].map((value) => ({ label: value, value }))}
        />
        {!department.disabled && result.can_transfer && (
          <Button
            onClick={() => {
              setMoveError('');
              setChoices([]);
              setMove('in');
            }}
          >
            调入人员
          </Button>
        )}
        {!department.disabled &&
          result.rights.can_create_employee &&
          result.rights.employee_write_fields?.includes('department') && (
            <Button type="primary" onClick={() => setCreate(true)}>
              新增人员
            </Button>
          )}
      </Space>
      <ProTable<Person>
        search={false}
        size="small"
        toolBarRender={false}
        cardProps={false}
        rowKey="name"
        dataSource={visible}
        pagination={{
          pageSize: 10,
          showTotal: (total) => `直属在职 ${total} 人`,
        }}
        columns={[
          { title: '姓名', dataIndex: 'employee_name' },
          {
            title: '工号 / 员工编号',
            render: (_, r) => r.employee_number || r.name,
          },
          { title: '职务', dataIndex: 'designation' },
          {
            title: '操作',
            width: 72,
            hideInTable: !result.can_transfer,
            render: (_, row) => (
              <Button
                type="link"
                size="small"
                onClick={() => {
                  setMoveError('');
                  setMove(row);
                }}
              >
                调出
              </Button>
            ),
          },
        ]}
      />
      <PersonnelDrawer
        open={create}
        rights={result.rights}
        initialView="employee"
        placement={{ company, department: name }}
        onSaved={complete}
        onClose={() => setCreate(false)}
      />
      {move && (
        <ModalForm
          title={move === 'in' ? '调入人员' : '调出人员'}
          open
          width={520}
          onOpenChange={(v) => {
            if (!v) setMove(undefined);
          }}
          submitter={{ searchConfig: { submitText: '确认调动' } }}
          onFinish={async (values) => {
            const person =
              move === 'in'
                ? choices.find((c) => c.value === values.employee)
                : move;
            if (!person) {
              setMoveError('请选择调入人员');
              return false;
            }
            try {
              await transfer({
                employee: move === 'in' ? values.employee : move.name,
                modified: person.modified,
                source: person.department,
                destination: move === 'in' ? name : values.destination,
                reason: values.reason,
              });
              message.success('已更新人员所属部门');
              complete();
              return true;
            } catch (e) {
              setMoveError(errorMessage(e));
              return false;
            }
          }}
        >
          {moveError && <Alert type="error" title={moveError} />}
          <p>
            {move === 'in'
              ? `调入部门 · ${name}`
              : `${move.employee_name || move.name} · 从 ${name} 调出`}
          </p>
          {move === 'in' ? (
            <ProFormSelect
              name="employee"
              label="调入人员"
              rules={[{ required: true }]}
              showSearch
              fieldProps={{ filterOption: false }}
              request={async ({ keyWords }) => {
                const results = (await staffOptions(company, keyWords))
                  .filter((r) => r.department && r.department !== name)
                  .map((r) => ({
                    ...r,
                    label: `${r.label} · ${r.department}`,
                  }));
                setChoices((previous) => [
                  ...results,
                  ...previous.filter(
                    (row) => !results.some((r) => r.value === row.value),
                  ),
                ]);
                return results;
              }}
            />
          ) : (
            <ProFormSelect
              name="destination"
              label="调入部门"
              rules={[{ required: true }]}
              options={targets.map((n) => ({ label: n.name, value: n.name }))}
              showSearch
            />
          )}
          <ProFormTextArea
            name="reason"
            label="调动原因"
            rules={[{ required: true, whitespace: true }]}
            fieldProps={{ rows: 2, maxLength: 140 }}
          />
          <Alert
            showIcon
            type="warning"
            title="仅变更员工组织归属"
            description="已有医疗科室、排班、治疗任务和账号岗位保持原状。请核对人员后确认。"
          />
        </ModalForm>
      )}
    </>
  );
}
