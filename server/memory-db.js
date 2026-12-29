import { MongoMemoryReplSet } from 'mongodb-memory-server-core';

// A real MongoDB that runs on this computer and forgets everything when it stops.
// It downloads MongoDB the first time. A replica set is needed for live updates.
export function startMemoryDatabase() {
  return MongoMemoryReplSet.create({
    binary: { version: '7.0.14' },
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
}
