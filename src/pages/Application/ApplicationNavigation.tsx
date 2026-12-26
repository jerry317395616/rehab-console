import {
  AccountBookOutlined,
  AppstoreOutlined,
  CalendarOutlined,
  DatabaseOutlined,
  HeartOutlined,
  MedicineBoxOutlined,
  SearchOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { Link } from '@umijs/max';
import { Input, Menu, type MenuProps } from 'antd';
import React, { useEffect, useMemo, useState } from 'react';
import {
  type ApplicationModule,
  moduleRoute,
  type NavigationNode,
  navigationRoute,
} from '@/services/rehab/apps';
import styles from './ApplicationNavigation.module.css';
import {
  canCollapse,
  defaultSections,
  departmentPair,
  moduleNavigation,
  navigationEntries,
  rosterPair,
  selectedEntry,
  templatePair,
} from './navigation';

type Props = {
  modules: ApplicationModule[];
  appName: string;
  userId: string;
  moduleName?: string;
  itemId?: string;
  nodeKey?: string | null;
  collapsed: boolean;
  onNavigate: () => void;
};

const sectionIcons = new Map([
  ['heart-pulse', HeartOutlined],
  ['calendar-days', CalendarOutlined],
  ['database', DatabaseOutlined],
  ['stethoscope', MedicineBoxOutlined],
  ['receipt', AccountBookOutlined],
  ['settings', SettingOutlined],
]);

function NativeIcon({
  name,
  className,
}: {
  name: string | null;
  className?: string;
}) {
  const LocalIcon = name && sectionIcons.get(name);
  if (LocalIcon) return <LocalIcon className={className} aria-hidden />;
  if (name && /\p{Extended_Pictographic}/u.test(name))
    return (
      <span aria-hidden="true" className={className}>
        {name}
      </span>
    );
  const aliases: Record<string, string> = {
    home: 'house',
    web: 'globe',
    customization: 'sliders-horizontal',
  };
  const icon =
    name && /^[a-z0-9-]+$/.test(name) ? aliases[name] || name : 'list';
  return (
    <svg
      className={className}
      aria-hidden="true"
      focusable="false"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
    >
      <use href={`/assets/frappe/icons/lucide/icons.svg#icon-${icon}`} />
    </svg>
  );
}

export default function ApplicationNavigation({
  modules,
  appName,
  userId,
  moduleName,
  itemId,
  nodeKey,
  collapsed,
  onNavigate,
}: Props) {
  const storageKey = `rehab:console:menu:${appName}:${userId}`;
  const [query, setQuery] = useState('');
  const [popupKeys, setPopupKeys] = useState<string[]>([]);
  const [openKeys, setOpenKeys] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem(storageKey) || 'null',
      );
      if (Array.isArray(saved) && saved.every((key) => typeof key === 'string'))
        return saved;
    } catch {
      /* Browser storage can be unavailable. */
    }
    return defaultSections(modules);
  });
  const selected = selectedEntry(
    modules.find((module) => module.name === moduleName),
    itemId,
    nodeKey,
  );
  const selectedKey = selected?.item.key;
  const ancestorKeys = selected
    ? [
        moduleRoute(appName, moduleName || ''),
        ...selected.parents.filter(canCollapse).map((parent) => parent.key),
      ]
    : [];
  const ancestorSignature = ancestorKeys.join('|');
  useEffect(() => {
    const ancestors = ancestorSignature ? ancestorSignature.split('|') : [];
    setOpenKeys((keys) => [...new Set([...keys, ...ancestors])]);
  }, [ancestorSignature, selectedKey]);
  useEffect(() => {
    if (!collapsed) setPopupKeys([]);
  }, [collapsed]);

  const flat = appName === 'rehab' && modules.length === 1 && !collapsed;
  const items = useMemo<NonNullable<MenuProps['items']>>(
    () =>
      modules.flatMap<NonNullable<MenuProps['items']>[number]>((module) => {
        const renderNode = (
          node: NavigationNode,
          indentedParent = false,
          depth = 2,
        ): NonNullable<MenuProps['items']>[number][] => {
          if (node.type === 'divider')
            return [{ type: 'divider', key: node.key }];
          if (node.type === 'item')
            return [
              {
                key: node.key,
                style: collapsed
                  ? undefined
                  : { paddingInlineStart: depth * 16 },
                icon: indentedParent ? undefined : (
                  <NativeIcon name={node.icon} />
                ),
                label: (
                  <Link
                    to={navigationRoute(appName, module.name, node)}
                    aria-label={node.title}
                    title={node.title}
                    data-nav-key={node.key}
                    data-item-id={node.id}
                    onClick={() => {
                      if (collapsed) setPopupKeys([]);
                      onNavigate();
                    }}
                  >
                    {node.title}
                  </Link>
                ),
              },
            ];
          const children = node.children.flatMap((child) =>
            renderNode(child, node.indent, depth + (node.indent ? 1 : 0)),
          );
          const label = (
            <span
              data-nav-key={node.key}
              data-nav-kind={
                node.indent ? 'indented-section' : 'heading-section'
              }
            >
              {node.title}
            </span>
          );
          if (canCollapse(node))
            return [
              {
                key: node.key,
                label,
                icon: node.indent ? <NativeIcon name={node.icon} /> : undefined,
                children,
              },
            ];
          return [
            { type: 'divider', key: `${node.key}:heading-divider` },
            { type: 'group', key: node.key, label, children },
          ];
        };
        const children = moduleNavigation(module).flatMap((node) =>
          renderNode(node, false, flat ? 1 : 2),
        );
        if (flat) return children;
        return {
          key: moduleRoute(appName, module.name),
          label: <span data-module-name={module.name}>{module.title}</span>,
          icon: <AppstoreOutlined />,
          children,
        };
      }),
    [modules, appName, collapsed, onNavigate, flat],
  );

  const term = collapsed ? '' : query.trim().toLocaleLowerCase();
  const matches = term
    ? modules.flatMap((module) => {
        const roster = rosterPair(module);
        const units = departmentPair(module);
        const templates = templatePair(module);
        return navigationEntries(module)
          .filter(({ item, parents }) =>
            [
              item.title,
              ...(templates && item.id === templates.library.id
                ? [templates.categories.title, '文档分类', '模板字段']
                : []),
              ...(item.title === '治疗资源管理'
                ? ['治疗资源档案', '场地管理', '治疗区域', '资源日程']
                : []),
              ...(units && item.id === units.medical.id
                ? [
                    units.org.title,
                    units.medical.title,
                    '部门管理',
                    '医疗科室管理',
                  ]
                : []),
              ...(roster && item.id === roster.plan.id
                ? [roster.plan.title, roster.slot.title]
                : []),
              module.title,
              ...parents.map((parent) => parent.title),
            ].some((title) => title.toLocaleLowerCase().includes(term)),
          )
          .map(({ item, parents }) => ({
            item,
            module,
            scope: [
              module.title,
              ...parents.map((parent) => parent.title),
            ].join(' / '),
          }));
      })
    : [];

  return (
    <nav aria-label="业务导航" className={styles.navigation}>
      {!collapsed && (
        <div className={styles.search}>
          <Input
            aria-label="搜索菜单"
            placeholder="搜索功能"
            allowClear
            prefix={<SearchOutlined />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'ArrowDown' || e.key === 'Enter') {
                const first = e.currentTarget
                  .closest('nav')
                  ?.querySelector<HTMLAnchorElement>(
                    'ul[aria-label="匹配的菜单"] a',
                  );
                if (first) {
                  e.preventDefault();
                  if (e.key === 'Enter' && matches.length === 1) first.click();
                  else first.focus();
                }
              }
              if (e.key === 'Escape') setQuery('');
            }}
          />
        </div>
      )}
      {term ? (
        matches.length ? (
          <ul className={styles.matches} aria-label="匹配的菜单">
            {matches.map(({ item, module, scope }) => (
              <li key={`${module.name}:${item.key}`}>
                <Link
                  to={navigationRoute(appName, module.name, item)}
                  onClick={() => {
                    setQuery('');
                    onNavigate();
                  }}
                >
                  <strong>{item.title}</strong>
                  <small>{scope}</small>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.none} role="status">
            没有匹配的菜单
          </p>
        )
      ) : (
        <Menu
          key={collapsed ? `popup:${selectedKey ?? ''}` : 'inline'}
          aria-label="应用模块"
          mode="inline"
          triggerSubMenuAction={collapsed ? 'click' : undefined}
          inlineIndent={16}
          inlineCollapsed={collapsed}
          items={items}
          selectedKeys={selectedKey ? [selectedKey] : []}
          openKeys={collapsed ? popupKeys : openKeys}
          onOpenChange={(keys) => {
            if (collapsed) {
              setPopupKeys(keys);
              return;
            }
            setOpenKeys(keys);
            try {
              localStorage.setItem(storageKey, JSON.stringify(keys));
            } catch {
              /* Keep the current interaction usable without storage. */
            }
          }}
        />
      )}
    </nav>
  );
}
