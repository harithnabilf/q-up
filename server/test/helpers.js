import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { io } from 'socket.io-client';
import { createQueueServer } from '../src/server.js';

export const newToken = () => randomBytes(16).toString('hex');

export const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/example',
  keys: { p256dh: 'BExampleExampleExample', auth: 'ExampleExample' },
};

// Starts one server instance on a free port, with a small client to talk to it.
export async function startServer(options) {
  const { server, close } = createQueueServer(options);
  server.listen(0);
  await once(server, 'listening');
  const url = `http://localhost:${server.address().port}`;

  // Every request comes from a different address, or the limit per minute would stop the tests.
  let visitors = 0;
  async function request(method, path, { body, admin, ticket, address } = {}) {
    visitors += 1;
    const headers = {
      'Content-Type': 'application/json',
      'X-Forwarded-For': address ?? `visitor-${visitors}`,
    };
    if (admin) headers['X-Admin-Key'] = admin;
    if (ticket) headers['X-Ticket-Token'] = ticket;
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, text };
  }

  async function createQueue(name = 'Test Cafe') {
    const { body } = await request('POST', '/queues', { body: { name } });
    return { id: body.queue.id, admin: body.adminKey };
  }

  async function join(id, token = newToken()) {
    const { body } = await request('POST', `/queues/${id}/tickets`, { body: { token } });
    return { ...body.ticket, token };
  }

  // Opens a live connection and collects every queue state it receives.
  function watch(queueId) {
    const socket = io(url, {
      path: '/api/socket.io',
      transports: ['websocket'],
      auth: { queueId },
      forceNew: true,
      reconnectionDelay: 50,
    });
    const updates = [];
    socket.on('queue', (queue) => updates.push(queue));
    return { socket, updates };
  }

  return { url, request, createQueue, join, watch, close };
}

export async function waitFor(check, message, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out waiting for: ${message}`);
}
