// Updates can arrive late or twice, so an older version never replaces a newer one.
// clockOffset is how far this phone's clock is behind the server's clock.
export function newerQueue(current, incoming, now = Date.now()) {
  if (current?.id === incoming.id && current.version >= incoming.version) return current;
  return { ...incoming, clockOffset: Date.parse(incoming.serverTime) - now };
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
