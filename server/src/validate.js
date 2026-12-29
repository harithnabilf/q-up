import { HttpError } from './errors.js';

export const MAX_NAME_LENGTH = 60;
export const MAX_MINUTES = 240;
// Only for what a merchant types in. The numbers go on past it when more people join.
export const MAX_NEXT_NUMBER = 99999;

export function isQueueId(value) {
  return typeof value === 'string' && /^[a-z0-9]{4,20}$/.test(value);
}

export function parseName(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'Queue name is required.');
  // Control characters would break the printable QR code file.
  const name = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name) throw new HttpError(400, 'Queue name is required.');
  if (name.length > MAX_NAME_LENGTH) {
    throw new HttpError(400, `Queue name can have at most ${MAX_NAME_LENGTH} characters.`);
  }
  return name;
}

export function parseInteger(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(400, `${label} must be a whole number from ${min} to ${max}.`);
  }
  return value;
}

export function parseTicketNumber(value) {
  return parseInteger(Number(value), 1, Number.MAX_SAFE_INTEGER, 'Ticket number');
}

export function parseTicketToken(value) {
  if (typeof value !== 'string' || !/^[\w-]{20,100}$/.test(value)) {
    throw new HttpError(400, 'The ticket token is missing or not valid.');
  }
  return value;
}

// The server sends requests to this URL, so only real push services are allowed.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([\w-]+\.)*push\.services\.mozilla\.com$/,
  /^([\w-]+\.)+notify\.windows\.com$/,
  /^([\w-]+\.)*push\.apple\.com$/,
];

export function parseSubscription(value) {
  const invalid = new HttpError(400, 'This browser gave a push address that is not supported.');
  const { endpoint, keys } = value ?? {};
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) throw invalid;

  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.port || url.username || url.password) throw invalid;
  if (!PUSH_HOSTS.some((host) => host.test(url.hostname))) throw invalid;

  const isKey = (key) => typeof key === 'string' && /^[\w-]{10,200}={0,2}$/.test(key);
  if (!isKey(keys?.p256dh) || !isKey(keys?.auth)) throw invalid;

  return { endpoint: url.href, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}
