import { HttpError } from './errors.js';
import { hashSecret, matchesHash, newId, newSecret } from './ids.js';
import { MAX_MINUTES } from './validate.js';
import { publicView } from './view.js';

/*
 * One queue is one document, and every change is one findOneAndUpdate. MongoDB runs updates of
 * the same document one after another, so two people joining at once can never get the same number.
 *
 * The updates below are aggregation pipelines: '$waiting' means "the waiting list as it is now in
 * the database". User text must never go into them, because a text like "$name" would be read as a
 * field. Only numbers, ids and hashes do.
 */

export const MAX_WAITING = 300;
const RECENT_LIMIT = 30;

// Left out of plain reads: they are large or secret, and nobody needs them there.
export const HIDDEN_FIELDS = {
  adminKeyHash: 0,
  'waiting.tokenHash': 0,
  'waiting.subscription': 0,
  'currentlyServing.tokenHash': 0,
  'currentlyServing.subscription': 0,
  'recent.tokenHash': 0,
};

const ticketWhere = (field, value) => ({
  $first: { $filter: { input: '$waiting', cond: { $eq: [`$$this.${field}`, value] } } },
});

const waitingWithout = (field, value) => ({
  $filter: { input: '$waiting', cond: { $ne: [`$$this.${field}`, value] } },
});

// Adds a ticket to the history, so a customer's page can say what happened to it.
const recentWith = (ticket, status) => ({
  $slice: [
    {
      $concatArrays: [
        '$recent',
        {
          $let: {
            vars: { ticket },
            in: {
              $cond: [
                { $ifNull: ['$$ticket', false] },
                [
                  {
                    id: '$$ticket.id',
                    number: '$$ticket.number',
                    tokenHash: '$$ticket.tokenHash',
                    status,
                    at: '$$NOW',
                  },
                ],
                [],
              ],
            },
          },
        },
      ],
    },
    -RECENT_LIMIT,
  ],
});

export function createQueues(database) {
  const collection = async () => (await database.get()).collection('queues');

  async function find(id) {
    const queue = await (await collection()).findOne({ _id: id }, { projection: HIDDEN_FIELDS });
    if (!queue) throw new HttpError(404, 'Queue not found.');
    return queue;
  }

  // Returns the new queue, or null when the filter no longer matches.
  async function update(filter, changes) {
    const step = {
      $set: { ...changes, version: { $add: ['$version', 1] }, updatedAt: '$$NOW' },
    };
    return (await collection()).findOneAndUpdate(filter, [step], { returnDocument: 'after' });
  }

  // Someone else changed the queue first. Send the current state along, so the page can catch up.
  async function conflict(id, message) {
    return new HttpError(409, message, { queue: publicView(await find(id)) });
  }

  async function call(id, filter, number, message) {
    const queue = await update(
      { _id: id, ...filter },
      {
        currentlyServing: {
          $mergeObjects: [ticketWhere('number', number), { calledAt: '$$NOW', calls: 1 }],
        },
        waiting: waitingWithout('number', number),
        recent: recentWith('$currentlyServing', 'passed'),
        lastCallAt: '$$NOW',
      },
    );
    if (!queue) throw await conflict(id, message);
    return queue;
  }

  return {
    find,

    async create(name) {
      const adminKey = newSecret();
      const now = new Date();
      const queue = {
        _id: newId(),
        name,
        adminKeyHash: hashSecret(adminKey),
        version: 1,
        nextTicket: 1,
        minutesPerTicket: 0,
        currentlyServing: null,
        lastCallAt: null,
        waiting: [],
        recent: [],
        createdAt: now,
        updatedAt: now,
      };
      await (await collection()).insertOne(queue);
      return { queue, adminKey };
    },

    async checkAdminKey(id, key) {
      const queue = await (
        await collection()
      ).findOne({ _id: id }, { projection: { adminKeyHash: 1 } });
      if (!queue) throw new HttpError(404, 'Queue not found.');
      if (!matchesHash(key, queue.adminKeyHash)) {
        throw new HttpError(403, 'This link does not have permission to manage the queue.');
      }
    },

    // The same token always gets the same ticket, so a retry or a double tap is harmless.
    async join(id, token) {
      const tokenHash = hashSecret(token);
      const ticket = {
        id: newId(10),
        number: '$nextTicket',
        tokenHash,
        subscription: null,
        adjustMinutes: 0,
        joinedAt: '$$NOW',
      };
      const joined = await update(
        {
          _id: id,
          'waiting.tokenHash': { $ne: tokenHash },
          'currentlyServing.tokenHash': { $ne: tokenHash },
          'recent.tokenHash': { $ne: tokenHash },
          [`waiting.${MAX_WAITING - 1}`]: { $exists: false },
        },
        {
          waiting: { $concatArrays: ['$waiting', [ticket]] },
          nextTicket: { $add: ['$nextTicket', 1] },
        },
      );

      const queue = joined ?? (await (await collection()).findOne({ _id: id }));
      if (!queue) throw new HttpError(404, 'Queue not found.');
      const mine = [...queue.waiting, queue.currentlyServing, ...queue.recent].find(
        (entry) => entry?.tokenHash === tokenHash,
      );
      if (!mine) throw new HttpError(409, 'This queue is full right now. Please try again later.');
      return { queue, ticket: { id: mine.id, number: mine.number } };
    },

    async leave(id, token) {
      const tokenHash = hashSecret(token);
      const queue = await update(
        { _id: id, 'waiting.tokenHash': tokenHash },
        {
          waiting: waitingWithout('tokenHash', tokenHash),
          recent: recentWith(ticketWhere('tokenHash', tokenHash), 'left'),
        },
      );
      if (!queue) throw await conflict(id, 'This ticket is no longer waiting.');
      return queue;
    },

    // Nothing public changes here, so the version stays the same.
    async saveSubscription(id, token, subscription) {
      const tokenHash = hashSecret(token);
      const queues = await collection();
      const waiting = await queues.updateOne(
        { _id: id, 'waiting.tokenHash': tokenHash },
        { $set: { 'waiting.$.subscription': subscription } },
      );
      if (waiting.matchedCount) return;
      const serving = await queues.updateOne(
        { _id: id, 'currentlyServing.tokenHash': tokenHash },
        { $set: { 'currentlyServing.subscription': subscription } },
      );
      if (!serving.matchedCount) throw await conflict(id, 'This ticket is no longer waiting.');
    },

    async dropSubscription(id, ticketId) {
      await (
        await collection()
      ).updateOne(
        { _id: id, 'currentlyServing.id': ticketId },
        { $set: { 'currentlyServing.subscription': null } },
      );
    },

    // `expected` is the number the merchant saw first in line. If it is not first any more,
    // nothing happens, so a double click or a second staff member can never skip a customer.
    callNext(id, expected) {
      return call(
        id,
        { 'waiting.0.number': expected },
        expected,
        'The queue has changed. Please check who is next.',
      );
    },

    callTicket(id, number) {
      return call(id, { 'waiting.number': number }, number, 'This number is no longer waiting.');
    },

    async recall(id, number) {
      const queue = await update(
        { _id: id, 'currentlyServing.number': number },
        { 'currentlyServing.calls': { $add: ['$currentlyServing.calls', 1] } },
      );
      if (!queue) throw await conflict(id, 'This number is no longer being served.');
      return queue;
    },

    async done(id, number) {
      const queue = await update(
        { _id: id, 'currentlyServing.number': number },
        { currentlyServing: null, recent: recentWith('$currentlyServing', 'done') },
      );
      if (!queue) throw await conflict(id, 'This number is no longer being served.');
      return queue;
    },

    async remove(id, number) {
      const queue = await update(
        { _id: id, 'waiting.number': number },
        {
          waiting: waitingWithout('number', number),
          recent: recentWith(ticketWhere('number', number), 'removed'),
        },
      );
      if (!queue) throw await conflict(id, 'This number is no longer waiting.');
      return queue;
    },

    // Makes one person's slot longer or shorter. The slot itself stays from 0 to MAX_MINUTES.
    async adjustTime(id, number, minutes) {
      const adjusted = {
        $min: [
          { $subtract: [MAX_MINUTES, '$minutesPerTicket'] },
          {
            $max: [
              { $subtract: [0, '$minutesPerTicket'] },
              { $add: ['$$this.adjustMinutes', minutes] },
            ],
          },
        ],
      };
      const queue = await update(
        { _id: id, 'waiting.number': number },
        {
          waiting: {
            $map: {
              input: '$waiting',
              in: {
                $cond: [
                  { $eq: ['$$this.number', number] },
                  { $mergeObjects: ['$$this', { adjustMinutes: adjusted }] },
                  '$$this',
                ],
              },
            },
          },
        },
      );
      if (!queue) throw await conflict(id, 'This number is no longer waiting.');
      return queue;
    },

    async saveSettings(id, { minutesPerTicket, nextTicket }) {
      const filter = { _id: id };
      const changes = {};

      if (minutesPerTicket !== undefined) changes.minutesPerTicket = minutesPerTicket;

      if (nextTicket !== undefined) {
        // Must be higher than every number that is still waiting, or two people get the same one.
        filter['waiting.number'] = { $not: { $gte: nextTicket } };
        changes.nextTicket = nextTicket;
        // Going back to a lower number means a fresh start, for example a new day.
        const startsOver = { $lt: [nextTicket, '$nextTicket'] };
        changes.currentlyServing = { $cond: [startsOver, null, '$currentlyServing'] };
        changes.lastCallAt = { $cond: [startsOver, null, '$lastCallAt'] };
        changes.recent = { $cond: [startsOver, [], '$recent'] };
      }

      const queue = await update(filter, changes);
      if (!queue) {
        throw await conflict(
          id,
          'The next number must be higher than every number still waiting. To clear the list and begin at 1, start a new day.',
        );
      }
      return queue;
    },

    // Clears everything in one step. People who are still waiting lose their place.
    async startNewDay(id) {
      const queue = await update(
        { _id: id },
        { waiting: [], currentlyServing: null, lastCallAt: null, recent: [], nextTicket: 1 },
      );
      if (!queue) throw new HttpError(404, 'Queue not found.');
      return queue;
    },
  };
}
