import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';

const code = readFileSync(new URL('../public/service-worker.js', import.meta.url), 'utf8');

// Runs the service worker with these pages open, and taps a notification for queue "abcd".
async function tapNotification(openPaths) {
  const handlers = {};
  const pages = openPaths.map((path) => ({ url: `https://qup.test${path}`, focus: vi.fn() }));
  const openWindow = vi.fn();
  const self = {
    addEventListener: (name, handler) => (handlers[name] = handler),
    clients: { matchAll: async () => pages, openWindow },
  };
  new Function('self', code)(self);

  let finished;
  handlers.notificationclick({
    notification: { close() {}, data: { url: '/queue/abcd/ticket' } },
    waitUntil: (promise) => (finished = promise),
  });
  await finished;
  return { focused: pages.map((page) => page.focus.mock.calls.length > 0), openWindow };
}

test('goes back to the open ticket, also when the page was opened by scanning the code', async () => {
  for (const path of ['/queue/abcd/ticket', '/queue/abcd']) {
    const { focused, openWindow } = await tapNotification(['/', '/queue/other/ticket', path]);
    expect(focused).toEqual([false, false, true]);
    expect(openWindow).not.toHaveBeenCalled();
  }
});

test('opens the ticket when it is not open any more', async () => {
  const { focused, openWindow } = await tapNotification(['/', '/admin/abcd', '/queue/other']);
  expect(focused).toEqual([false, false, false]);
  expect(openWindow).toHaveBeenCalledWith('/queue/abcd/ticket');
});
