// How many seconds until the person at this position is called, or null without an estimate.
//
// Everyone in line has a slot. The first slot started when the last number was called, so the time
// since then is taken off. The other slots have not started and count in full. Everything comes
// from server times, so the answer is the same after a refresh and on every phone.
export function secondsToWait(queue, position, now = Date.now()) {
  if (!queue.minutesPerTicket) return null;

  const [first, ...others] = queue.waiting
    .slice(0, position)
    .map((ticket) => Math.max(0, queue.minutesPerTicket + ticket.adjustMinutes) * 60);

  const serverNow = now + queue.clockOffset;
  const elapsed = Math.max(0, (serverNow - Date.parse(queue.slotStartedAt)) / 1000);

  const seconds = Math.max(0, first - elapsed) + others.reduce((sum, slot) => sum + slot, 0);
  return Math.ceil(seconds);
}
