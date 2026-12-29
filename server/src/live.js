import { Server } from 'socket.io';
import { watchQueues } from './changes.js';
import { isQueueId } from './validate.js';
import { publicView } from './view.js';

// Vercel cuts every connection after 300 seconds. Closing a bit earlier ourselves is cleaner:
// the browser connects again by itself, and no request ends in a timeout error.
const CONNECTION_LIFETIME_MS = 280_000;

const roomOf = (queueId) => `queue:${queueId}`;

// Socket.IO only pushes updates to browsers. All changes come in over HTTP.
export function createLive(server, { database, queues, lifetime = CONNECTION_LIFETIME_MS }) {
  const io = new Server(server, {
    path: '/api/socket.io',
    transports: ['websocket'],
    serveClient: false,
    pingInterval: 15_000,
    pingTimeout: 10_000,
    maxHttpBufferSize: 10_000,
  });
  const { adapter } = io.of('/');

  // The newest version sent to each room. Every change arrives here twice, once from our own
  // write and once from the database, and only the first one has to be sent.
  const sentVersions = new Map();
  adapter.on('delete-room', (room) => sentVersions.delete(room));

  function publish(queue) {
    const room = roomOf(queue._id);
    if (!adapter.rooms.has(room) || sentVersions.get(room) >= queue.version) return;
    sentVersions.set(room, queue.version);
    io.to(room).emit('queue', publicView(queue));
  }

  // Runs only while someone is connected, so an idle server has nothing open.
  let watcher = null;

  io.on('connection', async (socket) => {
    const { queueId } = socket.handshake.auth;
    if (!isQueueId(queueId)) return socket.disconnect(true);

    const timer = setTimeout(() => socket.conn.close(), lifetime);
    socket.on('disconnect', () => {
      clearTimeout(timer);
      if (io.of('/').sockets.size === 0) {
        watcher?.close();
        watcher = null;
      }
    });

    socket.join(roomOf(queueId));
    watcher ??= watchQueues(database, {
      onChange: publish,
      onRestart: () => io.emit('refetch'),
    });

    // Send the state after we are listening, so nothing can slip in between.
    // This also brings a page up to date after every reconnect.
    try {
      await watcher.ready;
      socket.emit('queue', publicView(await queues.find(queueId)));
    } catch {
      // Not found or no database. The page asks over HTTP and shows the reason.
    }
  });

  return {
    publish,
    close() {
      watcher?.close();
      return io.close();
    },
  };
}
