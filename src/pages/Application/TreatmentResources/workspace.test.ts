import { describe, expect, it, vi } from 'vitest';
import { type Directory, initialScope, inScope } from './service';

vi.mock('@umijs/max', () => ({ request: vi.fn() }));

const directory: Directory = {
  can_create: false,
  read_fields: [],
  write_fields: [],
  link_fields: [],
  departments: ['康复科'],
  can_area: false,
  can_read_area: true,
  can_projects: false,
  kinds: [],
  companies: ['一院'],
  choices: { 一院: ['康复科'] },
  areas: [
    { name: 'a', company: '一院', department: '康复科', enabled: 1 },
    { name: 'b', company: '一院', department: '康复科', enabled: 0 },
    { name: 'c', company: '二院', department: '康复科', enabled: 1 },
  ].map((a) => ({
    ...a,
    area_name: a.name,
    display_label: a.name,
    modified: 'v1',
  })),
};
describe('新建场地归属', () => {
  it('带入唯一机构、唯一科室和当前启用区域', () => {
    expect(initialScope({ area: 'a' }, directory)).toEqual({
      company: '一院',
      department: '康复科',
      area: 'a',
    });
  });
  it('不跨机构带入区域，不带入停用区域', () => {
    for (const area of ['b', 'c'])
      expect(initialScope({ area }, directory).area).toBeUndefined();
    expect(
      inScope({ company: '一院', department: '康复科' }, directory.areas[2]),
    ).toBe(false);
  });
  it('多机构、多科室需明确选择', () => {
    expect(
      initialScope({}, { ...directory, companies: ['一院', '二院'] }).company,
    ).toBeUndefined();
    expect(
      initialScope(
        {},
        { ...directory, choices: { 一院: ['康复科', '治疗科'] } },
      ).department,
    ).toBeUndefined();
  });
});
