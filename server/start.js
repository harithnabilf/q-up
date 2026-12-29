// Runs the backend as a normal Node server, and serves the built client if there is one.
// Used for local work and by `npm start`. On Vercel, api/server.js is used instead.
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createQueueServer } from './src/server.js';

const clientFolder = fileURLToPath(new URL('../client/dist', import.meta.url));

const staticFiles = express.Router();
staticFiles.use(express.static(clientFolder));
// Page addresses like /queue/abc are handled by the client. Paths with a dot are missing files.
staticFiles.get(/^[^.]*$/, (req, res) => res.sendFile('index.html', { root: clientFolder }));

const { server } = createQueueServer({ staticFiles });
const port = process.env.PORT || 3001;

server.listen(port, () => console.log(`Q-Up server is running on http://localhost:${port}`));
