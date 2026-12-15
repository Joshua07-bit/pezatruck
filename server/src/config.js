import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(serverDir, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

export const production = process.env.NODE_ENV === 'production';
export const port = Number(process.env.PORT) || 4000;
export const dataDir = path.join(serverDir, 'data');
export const seedDemo = !production && process.env.SEED_DEMO !== 'false';

function loadJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (production) throw new Error('Set JWT_SECRET in server/.env before running in production.');
  if (process.env.NODE_ENV === 'test') return crypto.randomBytes(32).toString('hex');
  // While developing, make a secret once and keep it so logins survive restarts.
  const file = path.join(dataDir, 'jwt-secret');
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8');
}
export const jwtSecret = loadJwtSecret();
