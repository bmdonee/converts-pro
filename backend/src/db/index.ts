import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {env} from '../config/env.js';
import * as schema from './schema.js';

const {Pool} = pg;

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 15,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

export const db = drizzle(pool, {schema});

export async function checkDatabaseHealth(): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    return true;
  } finally {
    client.release();
  }
}