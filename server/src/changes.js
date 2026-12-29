import { setTimeout as sleep } from 'node:timers/promises';
import { HIDDEN_FIELDS } from './queues.js';

const withoutHiddenFields = Object.fromEntries(
  Object.keys(HIDDEN_FIELDS).map((field) => [`fullDocument.${field}`, 0]),
);

let warned = false;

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
        // Start from the database's own clock. Changes made while the stream is opening count too.
        const { operationTime } = await db.command({ ping: 1 });
        if (!operationTime) {
          if (!warned) {
            console.warn('MongoDB is not a replica set. Only one server instance will work.');
          }
          warned = true;
          return;
        }
        if (closed) return;
        stream = db.collection('queues').watch([{ $project: withoutHiddenFields }], {
          fullDocument: 'updateLookup',
          startAtOperationTime: operationTime,
        });
        markReady();
        if (restarted) onRestart();

        for await (const change of stream) {
          delay = 1000;
          if (change.fullDocument) onChange(change.fullDocument);
        }
      } catch (error) {
        if (closed) return;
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
