import { waitUntil } from '@vercel/functions';
import { Router } from 'express';
import { HttpError } from './errors.js';
import { limitPerMinute } from './limit.js';
import {
  MAX_MINUTES,
  MAX_NEXT_NUMBER,
  isQueueId,
  parseInteger,
  parseName,
  parseSubscription,
  parseTicketNumber,
  parseTicketToken,
} from './validate.js';
import { publicView } from './view.js';

// All customers in one shop can share one Wi-Fi address, so the limit for joining is generous.
const JOINS_PER_MINUTE = 120;
const NEW_QUEUES_PER_MINUTE = 20;

export function createRoutes({ database, queues, live, push }) {
  const router = Router();

  // Shows a changed queue to everyone who is watching, and to the person who changed it.
  function reply(res, queue, extra = {}) {
    live.publish(queue);
    res.json({ queue: publicView(queue), ...extra });
  }

  function replyAndNotify(res, queue) {
    // Keeps a Vercel function awake until the push is sent, without making the merchant wait.
    waitUntil(push.notifyCurrent(queue));
    reply(res, queue);
  }

  router.get('/health', async (req, res) => {
    await (await database.get()).command({ ping: 1 });
    res.json({ ok: true });
  });

  router.get('/push/public-key', async (req, res) => {
    res.json({ publicKey: await push.publicKey() });
  });

  router.param('id', (req, res, next, id) => {
    next(isQueueId(id) ? undefined : new HttpError(404, 'Queue not found.'));
  });

  const limitNewQueues = limitPerMinute(
    NEW_QUEUES_PER_MINUTE,
    'Too many new queues from this network. Please try again in a minute.',
  );
  const limitJoins = limitPerMinute(
    JOINS_PER_MINUTE,
    'Too many people are joining from this network. Please try again in a minute.',
  );

  router.post('/queues', limitNewQueues, async (req, res) => {
    const { queue, adminKey } = await queues.create(parseName(req.body.name));
    res.status(201).json({ queue: publicView(queue), adminKey });
  });

  router.get('/queues/:id', async (req, res) => {
    res.json({ queue: publicView(await queues.find(req.params.id)) });
  });

  // Customers. The ticket token proves that a ticket is theirs.

  router.post('/queues/:id/tickets', limitJoins, async (req, res) => {
    const token = parseTicketToken(req.body.token);
    const { queue, ticket } = await queues.join(req.params.id, token);
    reply(res, queue, { ticket });
  });

  router.delete('/queues/:id/tickets/me', async (req, res) => {
    const token = parseTicketToken(req.get('x-ticket-token'));
    reply(res, await queues.leave(req.params.id, token));
  });

  router.post('/queues/:id/tickets/me/subscription', async (req, res) => {
    const token = parseTicketToken(req.get('x-ticket-token'));
    await queues.saveSubscription(req.params.id, token, parseSubscription(req.body));
    res.status(204).end();
  });

  // Merchants. Everything below needs the admin key.

  async function requireAdmin(req, res, next) {
    await queues.checkAdminKey(req.params.id, req.get('x-admin-key'));
    next();
  }

  router.get('/queues/:id/admin', requireAdmin, (req, res) => res.json({ ok: true }));

  router.post('/queues/:id/call-next', requireAdmin, async (req, res) => {
    const expected = parseTicketNumber(req.body.expected);
    replyAndNotify(res, await queues.callNext(req.params.id, expected));
  });

  router.post('/queues/:id/recall', requireAdmin, async (req, res) => {
    const number = parseTicketNumber(req.body.number);
    replyAndNotify(res, await queues.recall(req.params.id, number));
  });

  router.post('/queues/:id/done', requireAdmin, async (req, res) => {
    const number = parseTicketNumber(req.body.number);
    reply(res, await queues.done(req.params.id, number));
  });

  router.post('/queues/:id/tickets/:number/call', requireAdmin, async (req, res) => {
    const number = parseTicketNumber(req.params.number);
    replyAndNotify(res, await queues.callTicket(req.params.id, number));
  });

  router.patch('/queues/:id/tickets/:number', requireAdmin, async (req, res) => {
    const number = parseTicketNumber(req.params.number);
    const minutes = parseInteger(req.body.adjustMinutes, -MAX_MINUTES, MAX_MINUTES, 'Minutes');
    reply(res, await queues.adjustTime(req.params.id, number, minutes));
  });

  router.delete('/queues/:id/tickets/:number', requireAdmin, async (req, res) => {
    const number = parseTicketNumber(req.params.number);
    reply(res, await queues.remove(req.params.id, number));
  });

  router.patch('/queues/:id/settings', requireAdmin, async (req, res) => {
    const { minutesPerTicket, nextTicket } = req.body;
    const settings = {};
    if (minutesPerTicket !== undefined) {
      settings.minutesPerTicket = parseInteger(minutesPerTicket, 0, MAX_MINUTES, 'Minutes');
    }
    if (nextTicket !== undefined) {
      settings.nextTicket = parseInteger(nextTicket, 1, MAX_NEXT_NUMBER, 'Next number');
    }
    if (Object.keys(settings).length === 0) throw new HttpError(400, 'Nothing to save.');
    reply(res, await queues.saveSettings(req.params.id, settings));
  });

  router.post('/queues/:id/new-day', requireAdmin, async (req, res) => {
    reply(res, await queues.startNewDay(req.params.id));
  });

  return router;
}
