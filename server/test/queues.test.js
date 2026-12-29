import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startMemoryDatabase } from '../memory-db.js';
import { newToken, startServer, subscription, waitFor } from './helpers.js';

let database;
let api;
const pushes = [];
let sendPush = async () => {};

before(async () => {
  database = await startMemoryDatabase();
  api = await startServer({
    mongoUri: database.getUri(),
    sendPush: (target, payload) => {
      pushes.push({ target, payload: JSON.parse(payload) });
      return sendPush();
    },
  });
});

after(async () => {
  await api?.close();
  await database?.stop();
});

const view = async (id) => (await api.request('GET', `/queues/${id}`)).body.queue;
const numbers = (queue) => queue.waiting.map((ticket) => ticket.number);

describe('creating a queue', () => {
  test('checks the name', async () => {
    for (const name of [undefined, '', '   ', 5, 'x'.repeat(61), { $ne: 1 }]) {
      const { status, body } = await api.request('POST', '/queues', { body: { name } });
      assert.equal(status, 400);
      assert.match(body.error, /name/i);
    }
  });

  test('keeps special characters in the name as they are', async () => {
    const { id } = await api.createQueue('  $name & <b>Kopi</b>\n Satu ');
    assert.equal((await view(id)).name, '$name & <b>Kopi</b> Satu');
  });

  test('unknown queues and unknown routes give a 404', async () => {
    assert.equal((await api.request('GET', '/queues/nothere')).status, 404);
    assert.equal((await api.request('GET', '/queues/%7B%22$ne%22:1%7D')).status, 404);
    assert.equal((await api.request('GET', '/nothing')).status, 404);
  });
});

describe('joining', () => {
  test('100 people joining at once get 100 different numbers in a row', async () => {
    const { id } = await api.createQueue();
    const tickets = await Promise.all(Array.from({ length: 100 }, () => api.join(id)));
    const expected = Array.from({ length: 100 }, (_, i) => i + 1);
    assert.deepEqual(tickets.map((ticket) => ticket.number).sort((a, b) => a - b), expected);

    const queue = await view(id);
    assert.deepEqual(numbers(queue), expected);
    assert.equal(queue.nextTicket, 101);
    assert.equal(queue.version, 101);
  });

  test('the same token joins once, also in parallel and after being called', async () => {
    const { id, admin } = await api.createQueue();
    const token = newToken();
    const tickets = await Promise.all(Array.from({ length: 10 }, () => api.join(id, token)));
    assert.equal(new Set(tickets.map((ticket) => ticket.id)).size, 1);
    assert.deepEqual(numbers(await view(id)), [1]);

    await api.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 1 } });
    assert.equal((await api.join(id, token)).id, tickets[0].id);
    await api.request('POST', `/queues/${id}/done`, { admin, body: { number: 1 } });
    assert.equal((await api.join(id, token)).id, tickets[0].id);
  });

  test('a bad token or an unknown queue is refused', async () => {
    const { id } = await api.createQueue();
    for (const token of [undefined, 'short', 12, '$waiting.tokenHash.long.enough']) {
      const { status } = await api.request('POST', `/queues/${id}/tickets`, { body: { token } });
      assert.equal(status, 400);
    }
    const body = { token: newToken() };
    assert.equal((await api.request('POST', '/queues/nothere/tickets', { body })).status, 404);
  });

  test('a full queue is refused', async () => {
    const { id } = await api.createQueue();
    for (let i = 0; i < 6; i += 1) {
      await Promise.all(Array.from({ length: 50 }, () => api.join(id)));
    }
    const body = { token: newToken() };
    const { status, body: answer } = await api.request('POST', `/queues/${id}/tickets`, { body });
    assert.equal(status, 409);
    assert.match(answer.error, /full/);
    assert.equal((await view(id)).waiting.length, 300);
  });

  test('one address can only join a queue 120 times a minute', async () => {
    const { id } = await api.createQueue();
    const joinFrom = async (address, queueId = id) => {
      const body = { token: newToken() };
      const answer = await api.request('POST', `/queues/${queueId}/tickets`, { body, address });
      return answer.status;
    };
    const statuses = await Promise.all(Array.from({ length: 130 }, () => joinFrom('prankster')));
    assert.equal(statuses.filter((status) => status === 200).length, 120);
    assert.equal(statuses.filter((status) => status === 429).length, 10);

    assert.equal(await joinFrom('somebody else'), 200);
    const other = await api.createQueue();
    assert.equal(await joinFrom('prankster', other.id), 200);
  });

  test('one address can only make 20 queues a minute', async () => {
    const options = { body: { name: 'Test Cafe' }, address: 'prankster' };
    const answers = await Promise.all(
      Array.from({ length: 25 }, () => api.request('POST', '/queues', options)),
    );
    assert.equal(answers.filter((answer) => answer.status === 201).length, 20);
    assert.match(answers.find((answer) => answer.status === 429).body.error, /minute/);
  });

  test('leaving works with your own token only', async () => {
    const { id } = await api.createQueue();
    const first = await api.join(id);
    await api.join(id);

    const wrong = await api.request('DELETE', `/queues/${id}/tickets/me`, { ticket: newToken() });
    assert.equal(wrong.status, 409);
    const right = await api.request('DELETE', `/queues/${id}/tickets/me`, { ticket: first.token });
    assert.equal(right.status, 200);
    assert.deepEqual(numbers(right.body.queue), [2]);
    assert.equal(right.body.queue.recent[0].status, 'left');
  });
});

describe('the merchant', () => {
  test('needs the right admin key for everything', async () => {
    const { id } = await api.createQueue();
    const other = await api.createQueue();
    await api.join(id);

    const routes = [
      ['GET', 'admin'],
      ['POST', 'call-next', { expected: 1 }],
      ['POST', 'recall', { number: 1 }],
      ['POST', 'done', { number: 1 }],
      ['POST', 'tickets/1/call'],
      ['PATCH', 'tickets/1', { adjustMinutes: 5 }],
      ['DELETE', 'tickets/1'],
      ['PATCH', 'settings', { minutesPerTicket: 5 }],
      ['POST', 'new-day'],
    ];
    for (const [method, path, body] of routes) {
      for (const admin of [undefined, 'wrong', other.admin]) {
        const { status } = await api.request(method, `/queues/${id}/${path}`, { admin, body });
        assert.equal(status, 403, `${method} ${path}`);
      }
    }
    const queue = await view(id);
    assert.equal(queue.version, 2);
    assert.deepEqual(numbers(queue), [1]);
  });

  test('calling next many times with the same number calls one person', async () => {
    const { id, admin } = await api.createQueue();
    for (let i = 0; i < 5; i += 1) await api.join(id);

    const answers = await Promise.all(
      Array.from({ length: 10 }, () =>
        api.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 1 } }),
      ),
    );
    assert.equal(answers.filter((answer) => answer.status === 200).length, 1);
    const refused = answers.filter((answer) => answer.status === 409);
    assert.equal(refused.length, 9);
    assert.equal(refused[0].body.queue.currentlyServing.number, 1);

    const queue = await view(id);
    assert.equal(queue.currentlyServing.number, 1);
    assert.deepEqual(numbers(queue), [2, 3, 4, 5]);
  });

  test('call, call again, done, call one number, remove', async () => {
    const { id, admin } = await api.createQueue();
    for (let i = 0; i < 4; i += 1) await api.join(id);
    const post = (path, body) => api.request('POST', `/queues/${id}/${path}`, { admin, body });

    let { queue } = (await post('call-next', { expected: 1 })).body;
    const { calledAt } = queue.currentlyServing;
    assert.equal(queue.currentlyServing.calls, 1);
    assert.equal(queue.slotStartedAt, calledAt);

    ({ queue } = (await post('recall', { number: 1 })).body);
    assert.equal(queue.currentlyServing.calls, 2);
    assert.equal(queue.currentlyServing.calledAt, calledAt);
    assert.equal((await post('recall', { number: 2 })).status, 409);

    ({ queue } = (await post('tickets/3/call')).body);
    assert.equal(queue.currentlyServing.number, 3);
    assert.deepEqual(numbers(queue), [2, 4]);
    assert.equal(queue.recent.at(-1).status, 'passed');

    ({ queue } = (await post('done', { number: 3 })).body);
    assert.equal(queue.currentlyServing, null);
    assert.equal(queue.recent.at(-1).status, 'done');
    assert.equal((await post('done', { number: 3 })).status, 409);

    ({ queue } = (await api.request('DELETE', `/queues/${id}/tickets/2`, { admin })).body);
    assert.deepEqual(numbers(queue), [4]);
    assert.deepEqual(
      queue.recent.map(({ number, status }) => [number, status]),
      [
        [1, 'passed'],
        [3, 'done'],
        [2, 'removed'],
      ],
    );
  });

  test('adjusting time adds up and stays inside the limits', async () => {
    const { id, admin } = await api.createQueue();
    await api.join(id);
    await api.join(id);
    const settings = { admin, body: { minutesPerTicket: 10 } };
    await api.request('PATCH', `/queues/${id}/settings`, settings);
    const adjust = async (adjustMinutes) => {
      const options = { admin, body: { adjustMinutes } };
      const { body } = await api.request('PATCH', `/queues/${id}/tickets/2`, options);
      return body.queue.waiting.map((ticket) => ticket.adjustMinutes);
    };
    await Promise.all([adjust(5), adjust(5), adjust(5)]);
    assert.deepEqual(await adjust(-5), [0, 10]);
    assert.deepEqual(await adjust(-200), [0, -10]);
    assert.deepEqual(await adjust(240), [0, 230]);
  });

  test('settings can never create a duplicate number', async () => {
    const { id, admin } = await api.createQueue();
    for (let i = 0; i < 5; i += 1) await api.join(id);
    const save = (body) => api.request('PATCH', `/queues/${id}/settings`, { admin, body });

    for (const nextTicket of [1, 3, 5]) {
      const { status, body } = await save({ nextTicket });
      assert.equal(status, 409);
      assert.equal(body.queue.nextTicket, 6);
    }
    for (const nextTicket of [0, -1, 1.5, '7', 100000, null]) {
      assert.equal((await save({ nextTicket })).status, 400);
    }
    assert.equal((await save({})).status, 400);

    // Changing only the time keeps the next number, even while people join.
    await Promise.all([save({ minutesPerTicket: 7 }), api.join(id), api.join(id)]);
    assert.equal((await view(id)).nextTicket, 8);

    assert.equal((await save({ nextTicket: 50 })).status, 200);
    assert.equal((await api.join(id)).number, 50);

    // Joining and changing the number at the same moment.
    await Promise.all([save({ nextTicket: 51 }), api.join(id), save({ nextTicket: 52 }), api.join(id)]);
    const waiting = numbers(await view(id));
    assert.equal(new Set(waiting).size, waiting.length);
  });

  test('going back to a lower number starts over', async () => {
    const { id, admin } = await api.createQueue();
    const old = await api.join(id);
    await api.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 1 } });

    const options = { admin, body: { nextTicket: 1 } };
    const { queue } = (await api.request('PATCH', `/queues/${id}/settings`, options)).body;
    assert.equal(queue.currentlyServing, null);
    assert.equal(queue.slotStartedAt, null);
    assert.deepEqual(queue.recent, []);

    const fresh = await api.join(id);
    assert.equal(fresh.number, old.number);
    assert.notEqual(fresh.id, old.id);
  });

  test('a new day clears everything in one step, also when the queue is full', async () => {
    const { id, admin } = await api.createQueue();
    const settings = { admin, body: { minutesPerTicket: 5 } };
    await api.request('PATCH', `/queues/${id}/settings`, settings);
    const tickets = await Promise.all(Array.from({ length: 300 }, () => api.join(id)));
    await api.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 1 } });
    const before = await view(id);

    const { status, body } = await api.request('POST', `/queues/${id}/new-day`, { admin });
    assert.equal(status, 200);
    assert.deepEqual(
      { ...body.queue, serverTime: null },
      {
        ...before,
        serverTime: null,
        version: before.version + 1,
        nextTicket: 1,
        slotStartedAt: null,
        currentlyServing: null,
        waiting: [],
        recent: [],
      },
    );

    const fresh = await api.join(id);
    assert.equal(fresh.number, 1);
    assert.ok(tickets.every((ticket) => ticket.id !== fresh.id));
  });

  test('the numbers go on after the highest number a merchant can set', async () => {
    const { id, admin } = await api.createQueue();
    const save = (body) => api.request('PATCH', `/queues/${id}/settings`, { admin, body });
    await save({ nextTicket: 99999 });
    assert.equal((await api.join(id)).number, 99999);
    assert.equal((await api.join(id)).number, 100000);
    assert.equal((await save({ minutesPerTicket: 5 })).status, 200);
    const call = await api.request('POST', `/queues/${id}/tickets/100000/call`, { admin });
    assert.equal(call.body.queue.currentlyServing.number, 100000);
  });
});

describe('privacy', () => {
  test('the public view has no tokens, hashes or push addresses', async () => {
    const { id, admin } = await api.createQueue();
    const tickets = [await api.join(id), await api.join(id), await api.join(id)];
    for (const { token } of tickets) {
      const path = `/queues/${id}/tickets/me/subscription`;
      const { status } = await api.request('POST', path, { ticket: token, body: subscription });
      assert.equal(status, 204);
    }
    const { socket, updates } = api.watch(id);
    const answers = [
      await api.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 1 } }),
      await api.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 2 } }),
      await api.request('POST', `/queues/${id}/call-next`, { admin, body: { expected: 2 } }),
      await api.request('GET', `/queues/${id}`),
    ];
    await waitFor(() => updates.at(-1)?.currentlyServing?.number === 2, 'live update');
    socket.close();

    const all = answers.map((answer) => answer.text).join() + JSON.stringify(updates);
    assert.doesNotMatch(all, /hash|token|subscription|endpoint|googleapis|p256dh/i);
    for (const { token } of tickets) assert.ok(!all.includes(token));
    assert.ok(!all.includes(admin));
  });
});

describe('push notifications', () => {
  test('the public key route works and always gives the same key', async () => {
    const second = await startServer({ mongoUri: database.getUri() });
    const answers = await Promise.all([
      api.request('GET', '/push/public-key'),
      second.request('GET', '/push/public-key'),
      second.request('GET', '/push/public-key'),
    ]);
    await second.close();
    for (const { status, body } of answers) {
      assert.equal(status, 200);
      assert.equal(body.publicKey, answers[0].body.publicKey);
      assert.equal(Buffer.from(body.publicKey, 'base64url').length, 65);
    }
  });

  test('only real push services are accepted', async () => {
    const { id } = await api.createQueue();
    const { token } = await api.join(id);
    const save = (endpoint) =>
      api.request('POST', `/queues/${id}/tickets/me/subscription`, {
        ticket: token,
        body: { ...subscription, endpoint },
      });
    const bad = [
      'http://fcm.googleapis.com/a',
      'https://example.com/a',
      'https://fcm.googleapis.com.example.com/a',
      'https://fcm.googleapis.com:8443/a',
      'https://user@fcm.googleapis.com/a',
      'https://localhost/a',
      'https://evilnotify.windows.com/a',
      'https://notpush.apple.com/a',
      'not a url',
      undefined,
    ];
    for (const endpoint of bad) assert.equal((await save(endpoint)).status, 400, endpoint);
    const good = [
      'https://fcm.googleapis.com/fcm/send/a',
      'https://updates.push.services.mozilla.com/wpush/v2/a',
      'https://wns2-sg2p.notify.windows.com/w/?token=a',
      'https://web.push.apple.com/a',
    ];
    for (const endpoint of good) assert.equal((await save(endpoint)).status, 204, endpoint);
  });

  test('a call sends one push, and a dead or slow push service does no harm', async () => {
    const { id, admin } = await api.createQueue('Kopi Satu');
    const { token } = await api.join(id);
    const path = `/queues/${id}/tickets/me/subscription`;
    await api.request('POST', path, { ticket: token, body: subscription });
    const stored = async () => {
      const queue = await (await mongo()).collection('queues').findOne({ _id: id });
      return queue.currentlyServing.subscription;
    };

    // A push service that never answers.
    pushes.length = 0;
    sendPush = () => new Promise(() => {});
    const started = Date.now();
    const call = { admin, body: { expected: 1 } };
    assert.equal((await api.request('POST', `/queues/${id}/call-next`, call)).status, 200);
    assert.ok(Date.now() - started < 1000);
    await waitFor(() => pushes.length === 1, 'the push');
    assert.equal(pushes[0].target.endpoint, subscription.endpoint);
    assert.equal(pushes[0].payload.url, `/queue/${id}/ticket`);
    assert.match(pushes[0].payload.body, /Kopi Satu.*#001/);

    // A temporary problem keeps the subscription, an expired one is dropped.
    const fail = (statusCode) => () => Promise.reject(Object.assign(new Error('no'), { statusCode }));
    const recall = () =>
      api.request('POST', `/queues/${id}/recall`, { admin, body: { number: 1 } });
    sendPush = fail(500);
    assert.equal((await recall()).status, 200);
    await waitFor(() => pushes.length === 2, 'the second push');
    assert.ok(await stored());
    sendPush = fail(410);
    assert.equal((await recall()).status, 200);
    await waitFor(async () => (await stored()) === null, 'the subscription to be dropped');
    sendPush = async () => {};
  });
});

describe('the server', () => {
  test('health checks the database', async () => {
    assert.deepEqual((await api.request('GET', '/health')).body, { ok: true });
  });

  test('gives a clean 503 without a database', async () => {
    const cases = [
      ['', ['/health', '/queues/abcd1234', '/push/public-key']],
      ['mongodb://127.0.0.1:1/', ['/health']], // nothing listens there, takes five seconds
    ];
    for (const [mongoUri, paths] of cases) {
      const broken = await startServer({ mongoUri });
      for (const path of paths) {
        const { status, body, text } = await broken.request('GET', path);
        assert.equal(status, 503);
        assert.match(body.error, /database/);
        assert.doesNotMatch(text, /127\.0\.0\.1|stack/);
      }
      await broken.close();
    }
  });

  test('broken JSON gives a 400', async () => {
    const response = await fetch(`${api.url}/api/queues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":',
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'The request could not be read.' });
  });

  test('the database deletes queues that nobody used for a year', async () => {
    const indexes = await (await mongo()).collection('queues').indexes();
    const { key } = indexes.find((index) => index.expireAfterSeconds === 365 * 24 * 60 * 60);
    assert.deepEqual(key, { updatedAt: 1 });
  });

  test('uses the database named qup when the address has no name', async () => {
    const names = (await (await mongo()).admin().listDatabases()).databases.map((db) => db.name);
    assert.ok(names.includes('qup'));
    assert.ok(!names.includes('test'));
  });
});

let mongoClient;
async function mongo() {
  if (!mongoClient) {
    const { MongoClient } = await import('mongodb');
    mongoClient = await MongoClient.connect(database.getUri());
  }
  return mongoClient.db('qup');
}
after(() => mongoClient?.close());
