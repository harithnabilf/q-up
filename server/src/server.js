import { createServer } from 'node:http';
import express from 'express';
import { MongoError } from 'mongodb';
import { createDatabase } from './database.js';
import { HttpError } from './errors.js';
import { createLive } from './live.js';
import { createPush } from './push.js';
import { createQueues } from './queues.js';
import { createRoutes } from './routes.js';

// Builds the whole backend. The options are there for the tests and for start.js.
export function createQueueServer({
  mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI,
  staticFiles,
  connectionLifetime,
  sendPush,
} = {}) {
  const app = express();
  const server = createServer(app);

  const database = createDatabase(mongoUri);
  const queues = createQueues(database);
  const push = createPush({ database, queues, send: sendPush });
  const live = createLive(server, { database, queues, lifetime: connectionLifetime });

  app.disable('x-powered-by');
  app.disable('etag');
  app.use('/api', express.json({ limit: '10kb' }), (req, res, next) => {
    req.body ??= {};
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', createRoutes({ database, queues, live, push }));
  app.use('/api', () => {
    throw new HttpError(404, 'Not found.');
  });
  if (staticFiles) app.use(staticFiles);
  app.use(handleError);

  async function close() {
    await live.close();
    await database.close();
  }

  return { server, close };
}

// Express only treats this as an error handler when it has four parameters.
function handleError(error, req, res, next) {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message, ...error.details });
  }
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: 'The request could not be read.' });
  }
  console.error(error);
  if (error instanceof MongoError) {
    return res.status(503).json({ error: 'The database had a problem. Please try again.' });
  }
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}
