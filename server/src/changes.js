import { setTimeout as sleep } from 'node:timers/promises';
import { HIDDEN_FIELDS } from './queues.js';

const withoutHiddenFields = Object.fromEntries(
  Object.keys(HIDDEN_FIELDS).map((field) => [`fullDocument.${field}`, 0]),
);

// Do not look at `operationTime` to find this out: the free Atlas clusters are replica sets, but
// they leave it out of their answers.
const NOT_A_REPLICA_SET = 40573;

/*
 * Watches the queues in the database, so this server also hears about changes that were made by
 * another server instance. It keeps one MongoDB change stream open and restarts it after an error.
 *
 * `ready` resolves when no later change can be missed. It never rejects.
 */
export function watchQueues(database, { onChange, onRestart }) {
  let closed = false;
  let stream = null;
  const { promise: ready, resolve: markReady } = Promise.withResolvers();

  async function run() {
    let delay = 1000;
    let restarted = false;

    while (!closed) {
      try {
        const db = await database.get();
        if (closed) return;
        stream = db.collection('queues').watch([{ $project: withoutHiddenFields }], {
          fullDocument: 'updateLookup',
        });
        // The driver opens the stream when it is first read. The event tells us within milliseconds
        // that it is open. If it does not come, tryNext is done after a second at the latest.
        stream.once('resumeTokenChanged', markReady);
        const first = await stream.tryNext();
        if (first?.fullDocument) onChange(first.fullDocument);
        markReady();
        if (restarted) onRestart();

        for await (const change of stream) {
          delay = 1000;
          if (change.fullDocument) onChange(change.fullDocument);
        }
      } catch (error) {
        if (closed) return;
        if (error.code === NOT_A_REPLICA_SET) {
          console.warn('MongoDB is not a replica set. Only one server instance will work.');
          return;
        }
        console.error('Watching for changes failed, trying again:', error.message);
      } finally {
        markReady();
        await stream?.close().catch(() => {});
      }
      restarted = true;
      await sleep(delay, undefined, { ref: false });
      delay = Math.min(delay * 2, 30_000);
    }
  }

  run();

  return {
    ready,
    close() {
      closed = true;
      stream?.close().catch(() => {});
    },
  };
}
