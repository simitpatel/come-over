// Apply src/lib/schema.sql to DATABASE_URL. Safe to re-run.
import { readFileSync } from 'node:fs';
import pg from 'pg';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL not set');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query(readFileSync(new URL('../src/lib/schema.sql', import.meta.url), 'utf8'));
await client.end();
console.log('schema applied');
