import { expect, it } from 'vitest';
import { formatVisitTime } from './visitTime';

it.each([
  ['8:16:42', '08:16'],
  ['0:05:00.000000', '00:05'],
  ['17:20:03', '17:20'],
  ['09:45', '09:45'],
  ['', ''],
  [undefined, ''],
  [null, ''],
])('displays visit time %s without changing timezone', (input, expected) => {
  expect(formatVisitTime(input)).toBe(expected);
});
