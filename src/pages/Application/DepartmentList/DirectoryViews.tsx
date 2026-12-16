import {
  ApartmentOutlined,
  CheckCircleOutlined,
  InfoCircleOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import {
  ModalForm,
  ProFormSelect,
  ProFormTextArea,
  ProTable,
  StatisticCard,
} from '@ant-design/pro-components';
import { Alert, App, Empty, Form } from 'antd';
import { useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import styles from './DepartmentDirectory.module.css';
import { bulk, type ImportRow, parseImport } from './directory';
import { type DepartmentNode, searchDepartmentCompanies } from './service';
import { type DepartmentTreeNode, departmentTree } from './tree';

export function Indicators({
  rows,
  staff,
  enabled,
  onIssues,
  issues,
}: {
  rows: DepartmentNode[];
  staff: boolean;
  enabled: boolean;
  issues: boolean;
  onIssues: () => void;
}) {
  const departments = rows.filter((n) => n.company);
  const stats = [
    {
      title: '部门总数',
      value: departments.length,
      icon: <ApartmentOutlined />,
    },
    {
      title: '已启用',
      value: enabled ? departments.filter((n) => !n.disabled).length : '—',
      icon: <CheckCircleOutlined />,
    },
    {
      title: '在职人员',
      value: !staff
        ? '无权限'
        : departments.length &&
            !departments.some((n) => n.profile?.direct !== undefined)
          ? '—'
          : departments.reduce((sum, n) => sum + (n.profile?.direct ?? 0), 0),
      icon: <TeamOutlined />,
    },
    {
      title: '待完善',
      value: departments.filter((n) => n.profile?.issues?.length).length,
      icon: <InfoCircleOutlined />,
    },
  ];
  return (
    <section className={styles.metrics} aria-label="当前组织范围统计">
      {stats.map((item, i) => {
        const card = (
          <StatisticCard
            className={styles.metric}
            key={item.title}
            statistic={{
              title: item.title,
              value: item.value,
              icon: item.icon,
            }}
          />
        );
        return i === 3 ? (
          <button
            type="button"
            key={item.title}
            aria-pressed={issues}
            aria-label="只看待完善部门"
            onClick={onIssues}
          >
            {card}
          </button>
        ) : (
          card
        );
      })}
    </section>
  );
}

export function Chart({
  rows,
  onView,
}: {
  rows: DepartmentNode[];
  onView: (name: string) => void;
}) {
  const byName = new Map(rows.map((n) => [n.name, n]));
  function branch(node: DepartmentTreeNode) {
    const item = node.department ? byName.get(node.department) : undefined;
    return (
      <li key={node.key}>
        {item ? (
          <button type="button" onClick={() => onView(item.name)}>
            <strong>{node.title}</strong>
            <small>
              {[
                item.profile?.category,
                item.profile?.manager_name,
                item.profile?.inclusive !== undefined
                  ? `含下级 ${item.profile.inclusive} 人`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ') || '查看部门资料'}
            </small>
          </button>
        ) : (
          <b>{node.title}</b>
        )}
        {node.children.length > 0 && <ul>{node.children.map(branch)}</ul>}
      </li>
    );
  }
  return (
    <div className={styles.chart}>
      {rows.length ? (
        <ul>{departmentTree(rows).map(branch)}</ul>
      ) : (
        <Empty description="没有符合筛选条件的部门" />
      )}
    </div>
  );
}

export function ImportDepartments({
  nodes,
  company,
  onClose,
  onSaved,
}: {
  nodes: DepartmentNode[];
  company?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [preview, setPreview] = useState<ImportRow[]>();
  const [error, setError] = useState<string>();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  return (
    <ModalForm
      title="批量新增部门"
      open
      form={form}
      initialValues={{ company }}
      width={720}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onValuesChange={() => {
        setError(undefined);
        setPreview(undefined);
      }}
      submitter={{
        searchConfig: {
          submitText: preview
            ? `确认新增 ${preview.length} 个部门`
            : '检查并预览',
        },
      }}
      onFinish={async (values) => {
        try {
          const rows = parseImport(values.content, nodes, values.company);
          await bulk(values.company, rows, Boolean(preview));
          if (!preview) {
            setPreview(rows);
            setError(undefined);
            return false;
          }
          message.success(`已新增 ${rows.length} 个部门`);
          onSaved();
          onClose();
          return true;
        } catch (e) {
          setError(errorMessage(e));
          return false;
        }
      }}
    >
      <ProFormSelect
        name="company"
        label="所属机构"
        showSearch
        request={({ keyWords }) => searchDepartmentCompanies(keyWords)}
        rules={[{ required: true }]}
      />
      <ProFormTextArea
        name="content"
        label="从 Excel 粘贴部门资料"
        rules={[{ required: true }]}
        fieldProps={{ rows: 4 }}
        placeholder={
          '部门名称\t分类\t简称\t上级部门\t类型\n康复治疗部\t临床\t康复部\t\t分组'
        }
        extra="依次为部门名称、分类、简称、已有上级部门和类型（普通或分组）。列间用制表符分隔。只新增，不覆盖，单次最多 100 行。"
      />
      {error && <Alert showIcon type="error" title={error} />}
      {preview && (
        <ProTable<ImportRow>
          rowKey="department_name"
          size="small"
          dataSource={preview}
          cardProps={false}
          toolBarRender={false}
          search={false}
          pagination={{ pageSize: 6 }}
          columns={[
            { title: '部门名称', dataIndex: 'department_name' },
            { title: '分类', dataIndex: 'category' },
            { title: '简称', dataIndex: 'short_name' },
            { title: '上级', dataIndex: 'parent_department' },
            { title: '类型', render: (_, r) => (r.is_group ? '分组' : '普通') },
          ]}
        />
      )}
    </ModalForm>
  );
}
