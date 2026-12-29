import { describe, expect, test } from 'vitest';
import { newerQueue, ticketStatus } from '../src/lib/queueState.js';

const NOW = Date.parse('2026-01-01T10:00:00Z');
const at = (version, id = 'a') => ({ id, version, serverTime: '2026-01-01T10:00:05Z' });

describe('newerQueue', () => {
  test('takes a newer version and remembers the clock difference', () => {
    expect(newerQueue(null, at(1), NOW)).toEqual({ ...at(1), clockOffset: 5000 });
    expect(newerQueue(at(1), at(2), NOW).version).toBe(2);
  });

  test('drops an older or equal version', () => {
    const current = at(5);
    expect(newerQueue(current, at(4))).toBe(current);
    expect(newerQueue(current, at(5))).toBe(current);
  });

  test('takes any version of another queue', () => {
    expect(newerQueue(at(5), at(1, 'b')).id).toBe('b');
  });
});

test('ticketStatus', () => {
  const queue = {
    currentlyServing: { id: 'called', number: 4, calls: 2 },
    waiting: [{ id: 'first', number: 5 }, { id: 'second', number: 6 }],
    recent: [{ id: 'old', number: 3, status: 'passed' }],
  };
  expect(ticketStatus(queue, 'called')).toEqual({ status: 'called', calls: 2 });
  expect(ticketStatus(queue, 'second')).toEqual({ status: 'waiting', position: 2 });
  expect(ticketStatus(queue, 'old')).toEqual({ status: 'passed' });
  expect(ticketStatus(queue, 'unknown')).toEqual({ status: 'gone' });
  expect(ticketStatus({ ...queue, currentlyServing: null }, 'called').status).toBe('gone');
});
