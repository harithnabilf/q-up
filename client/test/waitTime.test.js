import { describe, expect, test } from 'vitest';
import { secondsToWait } from '../src/lib/waitTime.js';

const START = Date.parse('2026-01-01T10:00:00Z');
const minutes = (count) => count * 60_000;

const queue = {
  minutesPerTicket: 5,
  slotStartedAt: '2026-01-01T10:00:00Z',
  clockOffset: 0,
  waiting: [{ adjustMinutes: 0 }, { adjustMinutes: 10 }, { adjustMinutes: 0 }],
};

describe('secondsToWait', () => {
  test('the first slot runs down from the last call', () => {
    expect(secondsToWait(queue, 1, START)).toBe(300);
    expect(secondsToWait(queue, 1, START + minutes(2))).toBe(180);
  });

  test('the first slot never goes below zero, later slots count in full', () => {
    expect(secondsToWait(queue, 1, START + minutes(60))).toBe(0);
    expect(secondsToWait(queue, 2, START + minutes(60))).toBe(15 * 60);
    expect(secondsToWait(queue, 3, START + minutes(1))).toBe((4 + 15 + 5) * 60);
  });

  test('a phone with a wrong clock gets the same answer', () => {
    const phoneBehind = { ...queue, clockOffset: minutes(30) };
    expect(secondsToWait(phoneBehind, 1, START + minutes(2) - minutes(30))).toBe(180);
  });

  test('a slot is never shorter than zero', () => {
    const shortened = { ...queue, waiting: [{ adjustMinutes: -20 }, { adjustMinutes: 0 }] };
    expect(secondsToWait(shortened, 2, START)).toBe(300);
  });

  test('there is no estimate when the merchant did not set a time', () => {
    expect(secondsToWait({ ...queue, minutesPerTicket: 0 }, 1, START)).toBe(null);
  });
});
