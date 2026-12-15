// Deletes the built-in development database. Stop the app before running this.
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './config.js';

if (process.env.DATABASE_URL) {
  console.log('DATABASE_URL is set, so nothing was deleted. Reset your PostgreSQL database yourself.');
} else {
  fs.rmSync(path.join(dataDir, 'db'), { recursive: true, force: true });
  console.log('Database cleared. It will be created again the next time you start the app.');
}
