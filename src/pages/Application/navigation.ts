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

// The API supplies targets in the authorized item list. Sidebar nodes only carry IDs.
export function rosterPair(module?: ApplicationModule) {
  const find = (name: string) =>
    module?.items.find(
      ({ target }) => target?.type === 'DocType' && target.name === name,
    );
  const plan = find('Rehab Staff Roster Plan');
  const slot = find('Rehab Staff Roster Slot');
  return plan && slot ? { plan, slot } : undefined;
}

export function departmentPair(module?: ApplicationModule) {
  if (module?.name !== 'Rehab') return;
  const find = (name: string) =>
    module.items.find(
      ({ target }) => target?.type === 'DocType' && target.name === name,
    );
  const org = find('Department');
  const medical = find('Medical Department');
  return org && medical ? { org, medical } : undefined;
}

export function templatePair(module?: ApplicationModule) {
  if (module?.name !== 'Rehab') return;
  const find = (name: string) =>
    module.items.find(
      ({ target }) => target?.type === 'Page' && target.name === name,
    );
  const library = find('rehab-medical-templates');
  const categories = find('rehab-medical-template-categories');
  return library && categories ? { library, categories } : undefined;
}

function menuId(module: ApplicationModule, id?: string) {
  const templates = templatePair(module);
  if (templates && templates.categories.id === id) return templates.library.id;
  const units = departmentPair(module);
  if (units && units.org.id === id) return units.medical.id;
  const pair = rosterPair(module);
  return pair && pair.slot.id === id ? pair.plan.id : id;
}

export function moduleNavigation(module: ApplicationModule): NavigationNode[] {
  const nodes = sourceNavigation(module);
  const resource =
    module.name === 'Rehab'
      ? module.items.find(
          (i) =>
            i.target?.type === 'DocType' && i.target.name === 'Rehab Resource',
        )
      : undefined;
  const pair = rosterPair(module);
  const units = departmentPair(module);
  const templates = templatePair(module);
  if (!pair && !units && !resource && !templates) return nodes;
  let unitShown = false;
  let shown = false;
  const combine = (node: NavigationItem): NavigationItem[] => {
    if (templates && node.id === templates.categories.id) return [];
    if (resource && resource.id === node.id)
      return [{ ...node, title: '治疗资源管理' }];
    if (units && node.id === units.org.id) return [];
    if (units && node.id === units.medical.id) {
      if (unitShown) return [];
      unitShown = true;
      return [{ ...node, title: '科室管理' }];
    }
    if (!pair) return [node];
    if (node.id === pair.slot.id) return [];
    if (node.id !== pair.plan.id) return [node];
    if (shown) return [];
    shown = true;
    return [{ ...node, title: '排班管理' }];
  };
  return nodes.flatMap((node): NavigationNode[] => {
    if (node.type === 'item') return combine(node);
    if (node.type !== 'section') return [node];
    const children = node.children.flatMap((child): typeof node.children =>
      child.type === 'item' ? combine(child) : [child],
    );
    if (
      children.length !== node.children.length &&
      !children.some((child) => child.type === 'item')
    )
      return [];
    return [{ ...node, children }];
  });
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
  const current = menuId(module, itemId);
  const matches = navigationEntries(module).filter(
    ({ item }) => item.id === current,
  );
  return matches.find(({ item }) => item.key === nodeKey) || matches[0];
}

export function landingItem(module: ApplicationModule) {
  const entries = navigationEntries(module);
  const preferred = menuId(module, module.default_item_id);
  return (entries.find(({ item }) => item.id === preferred) ?? entries[0])
    ?.item;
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
