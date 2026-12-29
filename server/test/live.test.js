import assert from 'node:assert/strict';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { startMemoryDatabase } from '../memory-db.js';
import { watchQueues } from '../src/changes.js';
import { createDatabase } from '../src/database.js';
import { startServer, waitFor } from './helpers.js';

let database;
let first;
let second;

before(async () => {
  database = await startMemoryDatabase();
  first = await startServer({ mongoUri: database.getUri() });
  second = await startServer({ mongoUri: database.getUri(), connectionLifetime: 400 });
});

after(async () => {
  await first?.close();
  await second?.close();
  await database?.stop();
});

test('two server instances both deliver every change, without duplicates', async () => {
  const { id, admin } = await first.createQueue();
  const other = await first.createQueue();
  const onFirst = first.watch(id);
  const onSecond = second.watch(id);
  const onOther = second.watch(other.id);
  await waitFor(
    () => [onFirst, onSecond, onOther].every(({ updates }) => updates.length > 0),
    'the first state',
  );

  await first.join(id);
  await second.join(id);
  await second.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 1 } });
  await first.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 2 } });

  for (const { updates } of [onFirst, onSecond]) {
    await waitFor(() => updates.at(-1).currentlyServing?.number === 2, 'the last call');
  }
  // One message for the first state and one for each of the four changes.
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.deepEqual(onFirst.updates.map((queue) => queue.version), [1, 2, 3, 4, 5]);
  assert.ok(onOther.updates.every((queue) => queue.id === other.id));

  for (const { socket } of [onFirst, onSecond, onOther]) socket.close();
});

test('a dropped connection comes back by itself with the newest state', async () => {
  const { id } = await first.createQueue();
  const { socket, updates } = second.watch(id); // this instance closes connections after 400 ms
  await once(socket, 'connect');
  await once(socket, 'disconnect');
  await first.join(id); // happens while nobody is connected to the second instance
  await waitFor(() => updates.at(-1)?.version === 2, 'the missed change');
  assert.equal(updates.at(-1).waiting.length, 1);
  socket.close();
});

test('a connection without a valid queue id is closed', async () => {
  const { socket } = first.watch({ $ne: null });
  assert.equal((await once(socket, 'disconnect'))[0], 'io server disconnect');
});

test('changes arrive from a database that leaves out operationTime, like the free Atlas plan', async () => {
  const real = createDatabase(database.getUri());
  const db = await real.get();
  const likeAtlas = {
    async get() {
      return {
        collection: (name) => db.collection(name),
        async command(command) {
          const { operationTime, $clusterTime, ...answer } = await db.command(command);
          return answer;
        },
      };
    },
  };
  const seen = [];
  const watcher = watchQueues(likeAtlas, { onChange: (queue) => seen.push(queue), onRestart() {} });
  await watcher.ready;
  const { id } = await first.createQueue();
  await first.join(id);
  try {
    await waitFor(() => seen.some((queue) => queue._id === id && queue.version === 2), 'the join');
  } finally {
    watcher.close();
    await real.close();
  }
});
