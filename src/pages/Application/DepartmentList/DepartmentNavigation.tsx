import {
  ApartmentOutlined,
  BankOutlined,
  FolderOpenOutlined,
  PartitionOutlined,
} from '@ant-design/icons';
import { Button, Empty, Input, Select, Tree } from 'antd';
import { type Key, useMemo, useState } from 'react';
import styles from './DepartmentDirectory.module.css';
import type { DepartmentNode } from './service';
import { type DepartmentTreeNode, departmentTree } from './tree';

export type DepartmentScope = { company?: string; department?: string };

export default function DepartmentNavigation({
  nodes,
  scope,
  showCompany,
  onScope,
}: {
  nodes: DepartmentNode[];
  scope: DepartmentScope;
  showCompany: boolean;
  onScope: (next: DepartmentScope) => void;
}) {
  const groups = useMemo(() => departmentTree(nodes), [nodes]);
  const roots = groups.flatMap((group) =>
    group.company && showCompany ? [group] : group.children,
  );
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Key[]>();
  const keys = useMemo(
    () =>
      groups.flatMap((g) => [
        g.key,
        ...nodes
          .filter((n) => n.company === g.company && n.is_group)
          .map((n) => `d:${n.name}`),
      ]),
    [groups, nodes],
  );
  const match = query.trim().toLowerCase();
  const target = new Set(
    nodes
      .filter((n) =>
        [
          n.name,
          n.department_name,
          n.profile?.short_name,
          n.profile?.code,
        ].some((v) => v?.toLowerCase().includes(match)),
      )
      .map((n) => n.name),
  );
  function prune(node: DepartmentTreeNode): DepartmentTreeNode[] {
    if (node.department && target.has(node.department)) return [node];
    const children = node.children.flatMap(prune);
    return children.length ? [{ ...node, children }] : [];
  }
  const treeData = match ? roots.flatMap(prune) : roots;
  return (
    <nav className={styles.navigation} aria-label="部门组织导航">
      <div className={styles.navHeading}>
        <ApartmentOutlined aria-hidden="true" />
        <h3>组织结构</h3>
        <Button
          size="small"
          type="text"
          style={{ marginInlineStart: 'auto' }}
          disabled={Boolean(match)}
          onClick={() => setExpanded((expanded ?? keys).length ? [] : keys)}
        >
          {(expanded ?? keys).length ? '收起' : '展开'}
        </Button>
      </div>
      {showCompany && (
        <Select
          className={styles.company}
          aria-label="定位所属机构"
          placeholder="定位所属机构"
          value={scope.company}
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          options={groups.flatMap(({ company }) =>
            company ? [{ value: company, label: company }] : [],
          )}
          onChange={(company) => onScope({ company })}
        />
      )}
      <Input
        aria-label="搜索组织树"
        placeholder="查找部门或编码"
        allowClear
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ marginBottom: 8 }}
      />
      <Button
        type="text"
        className={styles.all}
        aria-pressed={!scope.department && !scope.company}
        onClick={() => onScope({})}
      >
        <PartitionOutlined aria-hidden="true" /> 全部部门{' '}
        <span>{nodes.length}</span>
      </Button>
      {treeData.length ? (
        <Tree
          aria-label="部门树"
          blockNode
          expandedKeys={match ? keys : (expanded ?? keys)}
          onExpand={setExpanded}
          className={styles.tree}
          treeData={treeData}
          selectedKeys={
            scope.department
              ? [`d:${scope.department}`]
              : scope.company
                ? [`c:${scope.company}`]
                : []
          }
          titleRender={(node) => (
            <span title={node.title} className={styles.node}>
              {!node.department ? (
                <BankOutlined aria-hidden="true" />
              ) : node.children.length > 0 ? (
                <FolderOpenOutlined aria-hidden="true" />
              ) : null}
              <span>{node.title}</span>
            </span>
          )}
          onSelect={(_, { node }) =>
            onScope({ company: node.company, department: node.department })
          }
        />
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={match ? '未找到匹配部门' : '暂无可见部门'}
        />
      )}
    </nav>
  );
}
