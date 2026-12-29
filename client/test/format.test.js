import { expect, test } from 'vitest';
import { formatTicket, formatWait, ordinal } from '../src/lib/format.js';

test('ordinal', () => {
  const cases = {
    1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 10: '10th', 11: '11th', 12: '12th', 13: '13th',
    20: '20th', 21: '21st', 22: '22nd', 23: '23rd', 24: '24th', 101: '101st', 111: '111th',
    112: '112th', 113: '113th', 121: '121st', 1002: '1002nd',
  };
  for (const [number, text] of Object.entries(cases)) expect(ordinal(Number(number))).toBe(text);
});

test('formatTicket', () => {
  expect(formatTicket(7)).toBe('#007');
  expect(formatTicket(1234)).toBe('#1234');
});

test('formatWait', () => {
  expect(formatWait(5)).toBe('00:05');
  expect(formatWait(3599)).toBe('59:59');
  expect(formatWait(3600)).toBe('1 h 00 min');
  expect(formatWait(3601)).toBe('1 h 01 min');
  expect(formatWait(7199)).toBe('2 h 00 min');
});
