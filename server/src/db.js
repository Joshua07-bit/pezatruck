// One small interface over two databases:
//  - a real PostgreSQL server when DATABASE_URL is set
//  - PGlite (PostgreSQL running inside Node) otherwise, so there is nothing to install
import fs from 'node:fs';
import path from 'node:path';
import { dataDir, serverDir } from './config.js';

let impl;

async function openPostgres(url) {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(1082, (v) => v); // keep DATE as 'YYYY-MM-DD'
  const pool = new pg.Pool({ connectionString: url });
  return {
    query: async (text, params) => (await pool.query(text, params)).rows,
    exec: (text) => pool.query(text),
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(async (text, params) => (await client.query(text, params)).rows);
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function openEmbedded(dir) {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) fs.mkdirSync(path.dirname(dir), { recursive: true });
  const db = new PGlite(dir, { parsers: { 1082: (v) => v } });
  await db.waitReady;
  return {
    query: async (text, params) => (await db.query(text, params)).rows,
    exec: (text) => db.exec(text),
    tx: (fn) => db.transaction((t) => fn(async (text, params) => (await t.query(text, params)).rows)),
    close: () => db.close(),
  };
}

export async function openDb({ memory = false } = {}) {
  impl = process.env.DATABASE_URL
    ? await openPostgres(process.env.DATABASE_URL)
    : await openEmbedded(memory ? undefined : path.join(dataDir, 'db'));
  await impl.exec(fs.readFileSync(path.join(serverDir, 'src', 'schema.sql'), 'utf8'));
}

export const query = (text, params) => impl.query(text, params);
export const one = async (text, params) => (await impl.query(text, params))[0];
/** Run several queries as one unit: all succeed or none do. Use the `q` it passes in. */
export const tx = (fn) => impl.tx(fn);
export const closeDb = () => impl.close();
