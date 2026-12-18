import type {
  ApplicationModule,
  NavigationItem,
  NavigationNode,
  NavigationSection,
} from '@/services/rehab/apps';

export type NavigationEntry = {
  item: NavigationItem;
  parents: NavigationSection[];
};

function sourceNavigation(module: ApplicationModule): NavigationNode[] {
  return (
    module.navigation ??
    module.items.map((item) => ({
      ...item,
      type: 'item',
      key: item.id,
      icon: null,
    }))
  );
}

export function moduleNavigation(module: ApplicationModule): NavigationNode[] {
  const nodes = sourceNavigation(module);
  const has = (name: string) =>
    module.items.some((r) => r.target?.name === name);
  if (!has('Rehab Staff Roster Plan') || !has('Rehab Staff Roster Slot'))
    return nodes;
  function keep(node: NavigationNode) {
    return (
      node.type !== 'item' || node.target?.name !== 'Rehab Staff Roster Slot'
    );
  }
  function title<T extends NavigationNode>(node: T): T {
    return node.type === 'item' &&
      node.target?.name === 'Rehab Staff Roster Plan'
      ? { ...node, title: '排班管理' }
      : node;
  }
  return nodes
    .filter(keep)
    .map((node) =>
      node.type === 'section'
        ? { ...node, children: node.children.filter(keep).map(title) }
        : title(node),
    );
}

export function navigationEntries(
  module: ApplicationModule,
): NavigationEntry[] {
  return moduleNavigation(module).flatMap((node): NavigationEntry[] => {
    if (node.type === 'item') return [{ item: node, parents: [] }];
    if (node.type === 'section')
      return node.children.flatMap((child) =>
        child.type === 'item' ? [{ item: child, parents: [node] }] : [],
      );
    return [];
  });
}

export function selectedEntry(
  module: ApplicationModule | undefined,
  itemId?: string,
  nodeKey?: string | null,
) {
  if (!module || !itemId) return undefined;
  const matches = navigationEntries(module).filter(
    ({ item }) => item.id === itemId,
  );
  return matches.find(({ item }) => item.key === nodeKey) || matches[0];
}

export function landingItem(module: ApplicationModule) {
  const entries = navigationEntries(module);
  return (
    entries.find(({ item }) => item.id === module.default_item_id) ?? entries[0]
  )?.item;
}

export function canCollapse(section: NavigationSection) {
  return section.collapsible || (section.indent && section.show_arrow);
}

export function defaultSections(modules: ApplicationModule[]) {
  return modules.flatMap((module) =>
    moduleNavigation(module).flatMap((node) =>
      node.type === 'section' && canCollapse(node) && !node.keep_closed
        ? [node.key]
        : [],
    ),
  );
}
