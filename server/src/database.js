import { MongoClient } from 'mongodb';
import { HttpError } from './errors.js';

const DEFAULT_NAME = 'qup';

function hasDatabaseName(uri) {
  return /^mongodb(\+srv)?:\/\/[^/]+\/[^?]+/.test(uri);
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
    });
    try {
      await client.connect();
    } catch (error) {
      console.error('Could not connect to MongoDB:', error.message);
      await client.close().catch(() => {});
      throw new HttpError(503, 'The database cannot be reached right now. Please try again.');
    }
    return client.db(hasDatabaseName(uri) ? undefined : DEFAULT_NAME);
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
