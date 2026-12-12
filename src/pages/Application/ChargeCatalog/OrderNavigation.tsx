import {
  ApartmentOutlined,
  AppstoreOutlined,
  FolderOutlined,
  SearchOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { Button, Empty, Input, Tree } from 'antd';
import { useState } from 'react';
import type {
  ClassificationOptions,
  DictionaryKind,
} from './OrderDictionaries';
import styles from './OrderDirectory.module.css';
import type { OrderBranch } from './service';

export type Selection = { type?: string; category?: string };
function keyOf(value: Selection) {
  return JSON.stringify([value.type, value.category]);
}

type Props = {
  branches: OrderBranch[];
  selection: Selection;
  total?: number;
  classification?: ClassificationOptions;
  onChange: (selection: Selection) => void;
  onManage?: (kind: DictionaryKind) => void;
};

export function selectedBranch(branches: OrderBranch[], selection: Selection) {
  const type = branches.find((o) => o.value === selection.type);
  const category = type?.children?.find((o) => o.value === selection.category);
  return { type, category };
}

export default function OrderNavigation({
  branches,
  selection,
  total,
  classification,
  onChange,
  onManage,
}: Props) {
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const term = query.trim().toLowerCase();
  const matches = (b: OrderBranch) =>
    [b.label, b.value].some((str) => str.toLowerCase().includes(term));
  const node = (b: OrderBranch, path: Selection) => ({
    key: keyOf(path),
    icon: path.category ? null : <FolderOutlined aria-hidden />,
    title: (
      <span className={styles.node} title={b.label}>
        <span>
          {b.label}
          {!!b.disabled && <small>（停用）</small>}
        </span>
        <small>{b.count}</small>
      </span>
    ),
    path,
  });
  const nodes = branches.flatMap((branch) => {
    const children = (branch.children || [])
      .filter((child) => matches(branch) || matches(child))
      .map((child) =>
        node(child, { type: branch.value, category: child.value }),
      );
    return !matches(branch) && !children.length
      ? []
      : [{ ...node(branch, { type: branch.value }), children }];
  });
  const keys = nodes.map((n) => n.key);
  return (
    <aside className={styles.navigation} aria-label="医嘱分类导航">
      <div className={styles.navTitle}>
        <ApartmentOutlined aria-hidden />
        项目分类
      </div>
      <Input
        prefix={<SearchOutlined aria-hidden />}
        placeholder="搜索类型或分类"
        aria-label="搜索类型或分类"
        allowClear
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <button
        type="button"
        className={styles.all}
        aria-pressed={!selection.type}
        onClick={() => {
          setQuery('');
          onChange({});
        }}
      >
        <AppstoreOutlined aria-hidden />
        全部项目<small>{total ?? '—'}</small>
      </button>
      <div className={styles.scroll}>
        {nodes.length ? (
          <Tree
            blockNode
            showIcon
            treeData={nodes}
            expandedKeys={keys.filter((key) => term || !closed.includes(key))}
            onExpand={(_, info) => {
              if (!term)
                setClosed((vals) =>
                  info.expanded
                    ? vals.filter((x) => x !== info.node.key)
                    : [...vals, String(info.node.key)],
                );
            }}
            selectedKeys={[keyOf(selection)]}
            onSelect={(_, info) => onChange(info.node.path)}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={term ? '未找到分类' : '暂无可见分类'}
          />
        )}
      </div>
      {onManage &&
        (classification?.type.can_read ||
          classification?.category.can_read) && (
          <div className={styles.manage}>
            {classification?.type.can_read && (
              <Button type="text" size="small" onClick={() => onManage('type')}>
                类型管理
              </Button>
            )}
            {classification?.category.can_read && (
              <Button
                type="text"
                size="small"
                icon={<SettingOutlined />}
                onClick={() => onManage('category')}
              >
                分类管理
              </Button>
            )}
          </div>
        )}
    </aside>
  );
}
