import { describe, expect, test } from 'vitest';
import { newerQueue, ticketStatus } from '../src/lib/queueState.js';

const NOW = Date.parse('2026-01-01T10:00:00Z');
const SECONDS = 1000;
const at = (version, id = 'a') => ({ id, version, serverTime: '2026-01-01T10:00:05Z' });

describe('newerQueue', () => {
  const current = { ...at(5), clockOffset: 5 * SECONDS };

  test('takes a newer version and remembers the clock difference', () => {
    expect(newerQueue(null, at(1), { now: NOW })).toEqual({ ...at(1), clockOffset: 5 * SECONDS });
    expect(newerQueue(current, at(6), { now: NOW }).version).toBe(6);
  });

  test('drops an older or equal version', () => {
    expect(newerQueue(current, at(4), { now: NOW })).toEqual(current);
    expect(newerQueue(current, at(5), { now: NOW })).toEqual(current);
  });

  test('takes any version of another queue', () => {
    expect(newerQueue(current, at(1, 'b')).id).toBe('b');
  });

  test('a message that was held up does not change the clock difference', () => {
    const late = newerQueue(current, at(6), { now: NOW + 60 * SECONDS });
    expect(late.version).toBe(6);
    expect(late.clockOffset).toBe(5 * SECONDS);
  });

  test('a message on time corrects the clock, also when the version is not new', () => {
    const late = newerQueue(null, at(8), { now: NOW + 60 * SECONDS });
    expect(late.clockOffset).toBe(-55 * SECONDS);
    expect(newerQueue(late, at(8), { now: NOW }).clockOffset).toBe(5 * SECONDS);
  });

  test('a quick answer shows that the clock of the phone was moved ahead', () => {
    const options = { now: NOW + 3600 * SECONDS, maxDelay: 200 };
    expect(newerQueue(current, at(5), options).clockOffset).toBe(-3595 * SECONDS);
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
