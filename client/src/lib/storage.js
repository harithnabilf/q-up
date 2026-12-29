// Remembers tickets and admin keys in this browser.
// Some browsers block localStorage. Then things are only remembered until the page is closed.
const memory = new Map();

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Only the copy in memory is kept.
  }
}

function remove(key) {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing was stored.
  }
}

const ticketKey = (queueId) => `qup.ticket.${queueId}`;
const adminKey = (queueId) => `qup.admin.${queueId}`;

// A ticket is { token, id, number, heardCalls }. It only has a token until the server answers.
export const loadTicket = (queueId) => read(ticketKey(queueId));
export const saveTicket = (queueId, ticket) => write(ticketKey(queueId), ticket);

// Another tab may have a newer ticket by now, and that one has to stay.
export function forgetTicket(queueId, ticketId) {
  if (loadTicket(queueId)?.id === ticketId) remove(ticketKey(queueId));
}

export const loadAdminKey = (queueId) => read(adminKey(queueId));
export const saveAdminKey = (queueId, key) => write(adminKey(queueId), key);

// crypto.randomUUID only works on https, this also works when testing on a local network.
export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
