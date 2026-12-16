import { expect, it, vi } from 'vitest';
import {
  matching,
  pageRows,
  parseImport,
  scoped,
  withCounts,
} from './directory';

const api = vi.hoisted(() => vi.fn());
vi.mock('@umijs/max', () => ({ request: api }));
const rows = [
  {
    name: 'A',
    company: '一院',
    is_group: 1,
    profile: {
      code: 'BM-00001',
      direct: 2,
      manager_name: '林医师',
      category: '临床',
    },
  },
  {
    name: 'B',
    company: '一院',
    parent_department: 'A',
    profile: { code: 'BM-00002', direct: 1, medical: ['康复科'] },
  },
  {
    name: 'C',
    company: '一院',
    parent_department: 'B',
    profile: { code: 'BM-00003', direct: 3, issues: ['未分类'] },
  },
  {
    name: 'D',
    company: '二院',
    parent_department: 'A',
    profile: { code: 'BM-00004', direct: 14 },
  },
  { name: 'X', company: '一院', profile: {} },
];
it('按授权树汇总直属及下级人员，不拼接其他机构和不可见人员', () => {
  const result = withCounts(rows);
  expect(result.find((n) => n.name === 'A')?.profile?.inclusive).toBe(6);
  expect(
    result.find((n) => n.name === 'X')?.profile?.inclusive,
  ).toBeUndefined();
  expect(scoped(result, { company: '一院', department: 'A' })).toHaveLength(3);
  expect(matching(rows, { incomplete: true }).map((n) => n.name)).toEqual([
    'C',
  ]);
  expect(matching(rows, { keyword: '林医师' }).map((n) => n.name)).toEqual([
    'A',
  ]);
  expect(matching(rows, { keyword: '康复科' }).map((n) => n.name)).toEqual([
    'B',
  ]);
});
it('批量导入只接受同机构启用分组，保留空列位置', () => {
  const text = '康复中心\t临床\t\tBM-00001\t普通';
  expect(parseImport(text, rows, '一院')[0]).toMatchObject({
    parent_department: 'A',
    is_group: 0,
    short_name: '',
  });
  expect(() => parseImport(text, rows, '二院')).toThrow();
  expect(() =>
    parseImport(
      text,
      rows.map((n) => ({ ...n, disabled: 1 })),
      '一院',
    ),
  ).toThrow();
  expect(() => parseImport(text.repeat(2), rows, '一院')).toThrow();
});
it('翻页时只加载当前页的操作权限，已无权读取的行不再展示', async () => {
  api.mockResolvedValue({ message: [{ name: 'C', can_edit: false }] });
  const page = await pageRows(rows, { current: 2, pageSize: 2 });
  expect(api.mock.calls[0][1].data.data.names).toEqual(['C', 'D']);
  expect(page.data.map((n) => n.name)).toEqual(['C']);
});
