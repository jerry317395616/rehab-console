import { describe, expect, it } from 'vitest';
import type {
  ApplicationModule,
  NavigationItem,
  NavigationSection,
} from '@/services/rehab/apps';
import {
  canCollapse,
  defaultSections,
  landingItem,
  moduleNavigation,
  navigationEntries,
  selectedEntry,
} from './navigation';

const leaf = (key: string, id = key): NavigationItem => ({
  type: 'item',
  key,
  id,
  title: key,
  icon: null,
});
const section = (
  key: string,
  children: NavigationItem[],
  settings: Partial<NavigationSection> = {},
): NavigationSection => ({
  type: 'section',
  key,
  title: key,
  icon: 'lock',
  indent: true,
  collapsible: true,
  show_arrow: false,
  keep_closed: true,
  children,
  ...settings,
});
const module: ApplicationModule = {
  name: 'Users',
  title: '用户',
  items: [{ id: 'user', title: 'User' }],
  navigation: [
    leaf('home'),
    section('permissions', [leaf('first', 'user')]),
    leaf('second', 'user'),
  ],
};

describe('native sidebar navigation', () => {
  it('opens the server-selected visible destination and falls back for a stale ID', () => {
    expect(landingItem({ ...module, default_item_id: 'user' })?.key).toBe(
      'first',
    );
    expect(landingItem({ ...module, default_item_id: 'hidden' })?.key).toBe(
      'home',
    );
    expect(landingItem({ ...module, navigation: [] })).toBeUndefined();
  });
  it('keeps grouped and direct entries in rendered order with their parent path', () => {
    expect(
      navigationEntries(module).map(({ item, parents }) => [
        item.key,
        parents.map((parent) => parent.key),
      ]),
    ).toEqual([
      ['home', []],
      ['first', ['permissions']],
      ['second', []],
    ]);
  });
  it('selects the requested occurrence without changing its shared route identity', () => {
    expect(selectedEntry(module, 'user', 'second')?.item.key).toBe('second');
    expect(selectedEntry(module, 'user', 'unknown')?.parents[0].key).toBe(
      'permissions',
    );
    expect(selectedEntry(module, 'forged', 'second')).toBeUndefined();
  });
  it('respects native collapse and initial closed flags', () => {
    const staticHeading = section('static', [leaf('a')], {
      indent: false,
      collapsible: false,
      keep_closed: false,
    });
    const arrow = section('arrow', [leaf('b')], {
      collapsible: false,
      show_arrow: true,
      keep_closed: false,
    });
    const opened = section('opened', [leaf('c')], { keep_closed: false });
    expect(canCollapse(staticHeading)).toBe(false);
    expect(canCollapse(arrow)).toBe(true);
    expect(
      defaultSections([
        {
          ...module,
          navigation: [
            staticHeading,
            arrow,
            opened,
            section('closed', [leaf('d')]),
          ],
        },
      ]),
    ).toEqual(['arrow', 'opened']);
  });
  it('allows cached flat responses during an interface rollout', () => {
    expect(moduleNavigation({ ...module, navigation: undefined })).toEqual([
      { type: 'item', key: 'user', id: 'user', title: 'User', icon: null },
    ]);
  });
});

describe('排班管理入口', () => {
  const plan = {
    id: 'plan',
    title: '排班计划管理',
    target: { type: 'DocType', name: 'Rehab Staff Roster Plan' },
  };
  const slot = {
    id: 'slot',
    title: '排班明细管理',
    target: { type: 'DocType', name: 'Rehab Staff Roster Slot' },
  };
  const native: ApplicationModule = {
    name: 'Rehab',
    title: '康复管理',
    items: [plan, slot],
    default_item_id: 'slot',
    navigation: [
      leaf('home'),
      section('排班与分派', [
        { ...leaf('a', 'plan'), title: plan.title },
        { ...leaf('b', 'slot'), title: slot.title },
        leaf('治疗预约'),
      ]),
    ],
  };
  it('用授权清单关联没有 target 的生产菜单节点，保留原路由和父级', () => {
    expect(navigationEntries(native).map(({ item }) => item.title)).toEqual([
      'home',
      '排班管理',
      '治疗预约',
    ]);
    expect(landingItem(native)?.key).toBe('a');
    expect(selectedEntry(native, 'slot', 'b')?.item.id).toBe('plan');
    expect(selectedEntry(native, 'slot', 'b')?.parents[0]?.key).toBe(
      '排班与分派',
    );
    expect(native.items).toEqual([plan, slot]);
    expect(
      navigationEntries({ ...native, navigation: moduleNavigation(native) }),
    ).toEqual(navigationEntries(native));
  });
  it.each([plan, slot])('单项授权只保留 $title', (item) => {
    const partial = {
      ...native,
      items: [item],
      navigation: [{ ...leaf('a', item.id), title: item.title }],
    };
    expect(navigationEntries(partial).map((r) => r.item.title)).toEqual([
      item.title,
    ]);
    expect(
      selectedEntry(partial, item === slot ? plan.id : slot.id),
    ).toBeUndefined();
  });
  it('兼容扁平清单并避免重复入口', () => {
    expect(
      moduleNavigation({ ...native, navigation: undefined }),
    ).toMatchObject([{ title: '排班管理', id: 'plan' }]);
    expect(
      navigationEntries({
        ...native,
        navigation: [leaf('plan'), leaf('slot'), leaf('other', 'plan')],
      }),
    ).toHaveLength(1);
  });
});
describe('合并科室管理入口', () => {
  const org = {
    id: 'org',
    title: '部门管理',
    target: { type: 'DocType', name: 'Department' },
  };
  const med = {
    id: 'med',
    title: '医疗科室管理',
    target: { type: 'DocType', name: 'Medical Department' },
  };
  const both: ApplicationModule = {
    name: 'Rehab',
    title: '康复管理',
    items: [org, med],
    default_item_id: org.id,
    navigation: [
      section('基础数据', [leaf('medical', med.id)]),
      section('系统管理', [leaf('department', org.id)]),
    ],
  };
  it('从授权项目匹配菜单，旧地址、默认页和搜索均定位同一个入口', () => {
    const nav = moduleNavigation(both);
    expect(nav).toHaveLength(1);
    expect(navigationEntries(both)).toMatchObject([
      { item: { id: 'med', title: '科室管理' } },
    ]);
    expect(selectedEntry(both, 'org')?.item).toEqual(landingItem(both));
    expect(selectedEntry(both, 'med')?.parents[0]?.key).toBe('基础数据');
    expect(moduleNavigation({ ...both, navigation: nav })).toEqual(nav);
    expect(both.items).toEqual([org, med]);
  });
  it.each([org, med])('单独授权 $title 时保留该入口', (item) => {
    const one = { ...both, items: [item], navigation: undefined };
    expect(navigationEntries(one)).toMatchObject([{ item }]);
    expect(selectedEntry(one, item === org ? 'med' : 'org')).toBeUndefined();
  });
});
