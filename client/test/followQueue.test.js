import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getQueue } from '../src/lib/api.js';
import { followQueue } from '../src/lib/followQueue.js';
import { connectToQueue } from '../src/lib/socket.js';

vi.mock('../src/lib/api.js', () => ({ getQueue: vi.fn() }));
vi.mock('../src/lib/socket.js', () => ({ connectToQueue: vi.fn() }));

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

let queue;
let socket;
let page; // what the page was told
let stop;

// Connects at once and sends the current queue, like the real server.
function fakeSocket() {
  const handlers = {};
  return {
    connected: false,
    connections: 0,
    on(event, handler) {
      handlers[event] = handler;
    },
    off() {},
    emit: (event, data) => handlers[event]?.(data),
    connect() {
      this.connected = true;
      this.connections += 1;
      this.emit('queue', queue);
      return this;
    },
    disconnect() {
      const wasConnected = this.connected;
      this.connected = false;
      if (wasConnected) this.emit('disconnect');
      return this;
    },
  };
}

function follow(options) {
  page = { queue: null, problem: null, idle: false };
  stop = followQueue(
    'a',
    { live: true, known: false, idleAfter: HOUR, sleepWhenHidden: false, ...options },
    {
      onQueue: (latest) => (page.queue = latest),
      onProblem: (problem) => (page.problem = problem),
      onIdle: (idle) => (page.idle = idle),
    },
  );
  socket.connect();
}

function change() {
  queue = { ...queue, version: queue.version + 1 };
  if (socket.connected) socket.emit('queue', queue);
}

function setHidden(hidden) {
  document.hidden = hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}

// Lets the time go by and returns how often the page asked over HTTP.
async function checksDuring(time) {
  getQueue.mockClear();
  await vi.advanceTimersByTimeAsync(time);
  return getQueue.mock.calls.length;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('window', new EventTarget());
  queue = { id: 'a', version: 1 };
  socket = fakeSocket();
  connectToQueue.mockReturnValue(socket);
  getQueue.mockImplementation(async () => queue);
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('a connected page only checks every two minutes', async () => {
  follow();
  await checksDuring(SECOND);
  expect(await checksDuring(20 * MINUTE)).toBe(10);
  expect(page).toEqual({ queue, problem: null, idle: false });
});

test('a page without a connection checks every four seconds', async () => {
  follow();
  await checksDuring(SECOND);
  socket.disconnect();
  expect(await checksDuring(MINUTE)).toBe(15);
});

test('a page that already has the queue does not ask for it again', async () => {
  follow({ known: true });
  expect(await checksDuring(MINUTE)).toBe(0);
  expect(page.queue).toEqual(queue);
});

test('a page where nothing changes gives up its connection and checks now and then', async () => {
  follow();
  await checksDuring(HOUR + SECOND);
  expect(page.idle).toBe(true);
  expect(socket.connected).toBe(false);
  expect(await checksDuring(10 * MINUTE)).toBe(20);
  expect(socket.connections).toBe(1);
});

test('an idle page connects again when a check finds a change', async () => {
  follow();
  await checksDuring(HOUR + SECOND);
  change();
  await checksDuring(30 * SECOND);
  expect(page).toEqual({ queue, problem: null, idle: false });
  expect(socket.connected).toBe(true);
});

test.each(['pointerdown', 'keydown'])('an idle page connects again after a %s', async (type) => {
  follow();
  await checksDuring(HOUR + SECOND);
  document.dispatchEvent(new Event(type));
  expect(page.idle).toBe(false);
  expect(socket.connected).toBe(true);
});

test('changes and taps keep a page connected', async () => {
  follow();
  await checksDuring(50 * MINUTE);
  change();
  await checksDuring(50 * MINUTE);
  document.dispatchEvent(new Event('pointerdown'));
  await checksDuring(50 * MINUTE);
  expect(page.idle).toBe(false);
  expect(socket.connections).toBe(1);
});

test('a hidden dashboard sleeps, even with a check under way, and wakes up', async () => {
  follow({ sleepWhenHidden: true });
  await checksDuring(SECOND);
  setHidden(true);

  // This check starts before the page falls asleep and its answer arrives after that.
  await vi.advanceTimersByTimeAsync(59 * SECOND);
  getQueue.mockImplementation(
    () => new Promise((resolve) => setTimeout(resolve, 3 * SECOND, queue)),
  );
  socket.emit('refetch');
  await vi.advanceTimersByTimeAsync(4 * SECOND);
  expect(socket.connected).toBe(false);
  expect(await checksDuring(HOUR)).toBe(0);

  setHidden(false);
  expect(socket.connected).toBe(true);
  expect(getQueue).toHaveBeenCalledOnce();
});

test('a missing queue is not asked for again and again', async () => {
  getQueue.mockRejectedValue(Object.assign(new Error('Queue not found.'), { status: 404 }));
  follow();
  await checksDuring(SECOND);
  expect(page.problem).toBe('missing');
  expect(await checksDuring(HOUR)).toBe(0);
});

test('without a live connection the queue is only loaded once', async () => {
  follow({ live: false });
  expect(await checksDuring(HOUR)).toBe(0);
  expect(page.queue).toEqual(queue);
});
