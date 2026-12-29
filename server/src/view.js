// The only shape of a queue that ever leaves the server.
// Tokens, hashes and push subscriptions must not be added here.
export function publicView(queue) {
  const { currentlyServing, waiting, recent, lastCallAt } = queue;
  return {
    id: queue._id,
    name: queue.name,
    version: queue.version,
    serverTime: new Date(),
    minutesPerTicket: queue.minutesPerTicket,
    nextTicket: queue.nextTicket,
    // The wait of the first person in line is counted from here.
    slotStartedAt: lastCallAt ?? waiting[0]?.joinedAt ?? null,
    currentlyServing: currentlyServing && {
      id: currentlyServing.id,
      number: currentlyServing.number,
      calledAt: currentlyServing.calledAt,
      calls: currentlyServing.calls,
    },
    waiting: waiting.map(({ id, number, adjustMinutes }) => ({ id, number, adjustMinutes })),
    recent: recent.map(({ id, number, status, at }) => ({ id, number, status, at })),
  };
}
