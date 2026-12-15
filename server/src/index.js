import { port } from './config.js';
import { closeDb, openDb } from './db.js';
import { seed } from './seed.js';
import { createApp } from './app.js';

await openDb();
await seed();
const server = createApp().listen(port, (err) => {
  if (err) { console.error(`Could not start on port ${port}: ${err.message}`); process.exit(1); }
  console.log(`PEZATRUCK API ready on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close();
    server.closeAllConnections();
    closeDb().finally(() => process.exit(0));
  });
}
