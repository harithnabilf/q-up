import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// No 0/o, 1/i/l or u, so an id can be read out loud or typed from paper.
const ALPHABET = '23456789abcdefghjkmnpqrstvwxyz';

export function newId(length = 8) {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}

export function newSecret() {
  return randomBytes(24).toString('base64url');
}

// Admin keys and ticket tokens are long random strings, so a plain SHA-256 is enough.
export function hashSecret(secret) {
  return createHash('sha256').update(secret).digest('hex');
}

export function matchesHash(secret, hash) {
  if (!secret || !hash) return false;
  return timingSafeEqual(Buffer.from(hashSecret(secret)), Buffer.from(hash));
}
