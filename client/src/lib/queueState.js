/*
 * Updates can arrive late or twice, so an older version never replaces a newer one.
 *
 * clockOffset is how far this phone's clock is behind the server's clock. A message that was held
 * up, for example because the phone was asleep, makes it too small. So the larger value counts,
 * unless it is larger than possible. That happens when someone changed the clock of the phone.
 * maxDelay is the longest time the message can have been on its way.
 */
export function newerQueue(current, incoming, { now = Date.now(), maxDelay = Infinity } = {}) {
  let clockOffset = Date.parse(incoming.serverTime) - now;
  if (current?.id !== incoming.id) return { ...incoming, clockOffset };

  const possible = current.clockOffset <= clockOffset + maxDelay;
  if (possible) clockOffset = Math.max(clockOffset, current.clockOffset);
  const newer = incoming.version > current.version ? incoming : current;
  return { ...newer, clockOffset };
}

// What is happening with one ticket: waiting, called, done, passed, removed, left or gone.
export function ticketStatus(queue, ticketId) {
  if (queue.currentlyServing?.id === ticketId) {
    return { status: 'called', calls: queue.currentlyServing.calls };
  }
  const index = queue.waiting.findIndex((ticket) => ticket.id === ticketId);
  if (index >= 0) return { status: 'waiting', position: index + 1 };
  const old = queue.recent.find((ticket) => ticket.id === ticketId);
  return { status: old?.status ?? 'gone' };
}

export const isActive = ({ status }) => status === 'waiting' || status === 'called';
