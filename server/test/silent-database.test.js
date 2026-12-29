import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { after, before, test } from 'node:test';
import { startMemoryDatabase } from '../memory-db.js';
import { startServer, waitFor } from './helpers.js';

let database;
let proxy;
let api;
let silent = false;
const connections = new Set();

// Sits between the server and the database. When it is silent, it drops everything but keeps the
// connections open, like a network that went away without saying so.
before(async () => {
  database = await startMemoryDatabase();
  const databasePort = Number(new URL(database.getUri()).port);
  proxy = net.createServer((inside) => {
    const outside = net.connect(databasePort, '127.0.0.1');
    for (const [from, to] of [[inside, outside], [outside, inside]]) {
      connections.add(from);
      from.on('data', (data) => silent || to.write(data));
      from.on('error', () => {});
      from.on('close', () => to.destroy());
    }
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const { port } = proxy.address();
  api = await startServer({ mongoUri: `mongodb://127.0.0.1:${port}/?directConnection=true` });
});

after(async () => {
  for (const connection of connections) connection.destroy();
  await api?.close();
  proxy?.close();
  await database?.stop();
});

test('a silent database gives a 503 before the browser gives up, and comes back', async () => {
  const { id } = await api.createQueue();
  const { socket, updates } = api.watch(id);
  await waitFor(() => updates.length === 1, 'the first state');

  silent = true;
  const startedAt = Date.now();
  const answers = await Promise.all([
    api.request('GET', '/health'),
    ...Array.from({ length: 10 }, () => api.request('GET', `/queues/${id}`)),
  ]);
  assert.ok(answers.every((answer) => answer.status === 503));
  assert.ok(Date.now() - startedAt < 12_000, `took ${Date.now() - startedAt} ms`);

  silent = false;
  for (const connection of connections) connection.destroy();
  await waitFor(async () => (await api.request('GET', '/health')).status === 200, 'the database');
  await api.join(id);
  await waitFor(() => updates.at(-1).version === 2, 'live updates', 20_000);
  socket.close();
});
