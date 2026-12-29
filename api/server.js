// The one Vercel function. vercel.json sends every /api request here, WebSockets included.
import { createQueueServer } from '../server/src/server.js';

export default createQueueServer().server;
