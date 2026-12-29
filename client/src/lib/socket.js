import { io } from 'socket.io-client';

// Opens a live connection for one queue. The queue id is part of the handshake, which is sent
// again on every reconnect, so the server always knows which queue to send.
export function connectToQueue(queueId) {
  return io({
    path: '/api/socket.io',
    transports: ['websocket'], // Vercel does not support the polling fallback
    auth: { queueId },
    forceNew: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });
}
