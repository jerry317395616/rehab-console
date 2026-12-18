import { expect, it } from 'vitest';
import { recommendations } from '../DoctorWorkstation/chartTemplates';
import { landingItem, moduleNavigation, selectedEntry } from '../navigation';

it('only joins the authorized template pages, including bookmarked category routes', () => {
  const entry = (name: string) => ({
    id: name,
    icon: null,
    key: name,
    title: name,
    type: 'item' as const,
    target: { type: 'Page' as const, name },
  });
  const library = entry('rehab-medical-templates');
  const category = entry('rehab-medical-template-categories');
  const both = {
    name: 'Rehab',
    title: '康复管理',
    items: [library, category],
    navigation: [library, category],
    default_item_id: category.id,
  };
  expect(moduleNavigation(both).map((v) => v.key)).toEqual([library.key]);
  expect(landingItem(both)?.id).toBe(library.id);
  expect(selectedEntry(both, category.id)?.item.id).toBe(library.id);
  expect(
    moduleNavigation({ ...both, items: [category], navigation: [category] }),
  ).toEqual([category]);
  expect(moduleNavigation({ ...both, name: 'Other' })).toHaveLength(2);
});

it('ranks templates available to this visit and carries preferences across published versions', () => {
  const rows = ['住院', '复诊', '门诊'].map((category, n) => ({
    value: 'v2-' + n,
    category,
    label: '记录',
    kind: 'Chart',
    group: '康复病历',
    family: 'f' + n,
  }));
  const prefs = { stars: ['f0', 'f1', 'unavailable'], recent: ['f1'] };
  const ranked = recommendations(rows, 'outpatient', prefs);
  expect(ranked.map((v) => v.category)).toEqual(['门诊', '复诊', '住院']);
  expect(ranked[1]).toMatchObject({ star: true, recent: 0 });
  expect(recommendations(rows, 'inpatient', prefs)[0].value).toBe('v2-0');
});
