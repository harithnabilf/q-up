// Every call to the backend is in this file.

export class ApiError extends Error {
  constructor(message, status, queue) {
    super(message);
    this.status = status;
    this.queue = queue; // the current state, when the change came too late
  }
}

const NO_CONNECTION = 'No connection to the server. Please try again.';
// The server may have got the request even when no answer came back. Trying "Call Next" again
// without looking could pass a customer who was just called.
const ANSWER_LOST = 'The connection was lost. Check what the queue shows before you try again.';

async function request(method, path, { body, adminKey, ticketToken } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (adminKey) headers['X-Admin-Key'] = adminKey;
  if (ticketToken) headers['X-Ticket-Token'] = ticketToken;

  let response;
  let answer;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    answer = response.status === 204 ? null : await response.json();
  } catch {
    throw new ApiError(adminKey ? ANSWER_LOST : NO_CONNECTION, 0);
  }
  if (!response.ok) throw new ApiError(answer.error, response.status, answer.queue);
  return answer;
}

export const createQueue = (name) => request('POST', '/queues', { body: { name } });

export const getQueue = async (id) => (await request('GET', `/queues/${id}`)).queue;

export const joinQueue = (id, token) =>
  request('POST', `/queues/${id}/tickets`, { body: { token } });

export const leaveQueue = (id, ticketToken) =>
  request('DELETE', `/queues/${id}/tickets/me`, { ticketToken });

export const getPushKey = async () => (await request('GET', '/push/public-key')).publicKey;

export const savePushSubscription = (id, ticketToken, subscription) =>
  request('POST', `/queues/${id}/tickets/me/subscription`, { ticketToken, body: subscription });

export const checkAdminKey = (id, adminKey) => request('GET', `/queues/${id}/admin`, { adminKey });

// What a merchant can do. Every action answers with the new queue.
export function merchantActions(id, adminKey) {
  const send = async (method, path, body) =>
    (await request(method, `/queues/${id}/${path}`, { adminKey, body })).queue;

  return {
    callNext: (expected) => send('POST', 'call-next', { expected }),
    callAgain: (number) => send('POST', 'recall', { number }),
    done: (number) => send('POST', 'done', { number }),
    call: (number) => send('POST', `tickets/${number}/call`),
    remove: (number) => send('DELETE', `tickets/${number}`),
    adjustTime: (number, adjustMinutes) => send('PATCH', `tickets/${number}`, { adjustMinutes }),
    saveSettings: (settings) => send('PATCH', 'settings', settings),
    startNewDay: () => send('POST', 'new-day'),
  };
}
