import { HttpError } from './errors.js';

// Refuses an address that asks for the same thing too often. The counts are in memory, so every
// running copy of the server counts for itself. That stops a prank, not a planned attack.
export function limitPerMinute(max, message) {
  let counts = new Map();
  let startedAt = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (now - startedAt > 60_000) {
      counts = new Map();
      startedAt = now;
    }
    // On Vercel this header is always the visitor's own address. Visitors cannot change it.
    const key = `${req.get('x-forwarded-for') ?? req.ip} ${req.path}`;
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count > max) throw new HttpError(429, message);
    next();
  };
}
