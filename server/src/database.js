import { MongoClient } from 'mongodb';
import { HttpError } from './errors.js';

const DEFAULT_NAME = 'qup';
const ONE_YEAR = 365 * 24 * 60 * 60;

function hasDatabaseName(uri) {
  return /^mongodb(\+srv)?:\/\/[^/]+\/[^?]+/.test(uri);
}

// MongoDB itself deletes every queue that nobody has changed for a year.
async function deleteOldQueues(db) {
  try {
    const queues = db.collection('queues');
    await queues.createIndex({ updatedAt: 1 }, { expireAfterSeconds: ONE_YEAR });
  } catch (error) {
    console.error('Could not create the index for old queues:', error.message);
  }
}

// Connects on first use and keeps the connection, so a warm function reuses it.
export function createDatabase(uri) {
  let connecting = null;
  let client = null;

  async function connect() {
    if (!uri) {
      console.error('MONGODB_URI is not set.');
      throw new HttpError(503, 'The database is not set up yet.');
    }
    client = new MongoClient(uri, {
      maxPoolSize: 5,
      // A paused function can wake up with dead connections. Do not reuse old ones.
      maxIdleTimeMS: 30_000,
      serverSelectionTimeoutMS: 5_000,
      // A connection can go silent without being closed. The browser waits 12 seconds for an
      // answer, so give up before that. The change stream hears something every second.
      connectTimeoutMS: 4_000,
      socketTimeoutMS: 5_000,
      waitQueueTimeoutMS: 5_000,
    });
    try {
      await client.connect();
    } catch (error) {
      console.error('Could not connect to MongoDB:', error.message);
      await client.close().catch(() => {});
      throw new HttpError(503, 'The database cannot be reached right now. Please try again.');
    }
    const db = client.db(hasDatabaseName(uri) ? undefined : DEFAULT_NAME);
    await deleteOldQueues(db);
    return db;
  }

  return {
    get() {
      connecting ??= connect().catch((error) => {
        connecting = null; // let the next request try again
        throw error;
      });
      return connecting;
    },
    async close() {
      await client?.close();
    },
  };
}
