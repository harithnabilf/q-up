// Starts the backend for local work and restarts it when a file changes.
// Without a MONGODB_URI it uses a temporary database, so there is nothing to set up.
import { spawn } from 'node:child_process';
import { startMemoryDatabase } from './memory-db.js';

if (!process.env.MONGODB_URI && !process.env.MONGO_URI) {
  console.log('No MONGODB_URI found. Starting a temporary database, it is empty on every start.');
  const database = await startMemoryDatabase();
  process.env.MONGODB_URI = database.getUri('qup');
}

const child = spawn(process.execPath, ['--watch', 'start.js'], {
  cwd: import.meta.dirname,
  stdio: 'inherit',
});
child.on('exit', (code) => process.exit(code ?? 0));
