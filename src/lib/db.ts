// Postgres in production (DATABASE_URL); an embedded PGlite for local dev and tests.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Row = Record<string, any>;
export interface Q { query(text: string, params?: unknown[]): Promise<{ rows: Row[] }> }
interface Db extends Q { tx<T>(fn: (q: Q) => Promise<T>): Promise<T> }

async function open(): Promise<Db> {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
    return {
      query: (t, p) => pool.query(t, p as any[]),
      async tx(fn) {
        const c = await pool.connect();
        try {
          await c.query('begin');
          const out = await fn({ query: (t, p) => c.query(t, p as any[]) });
          await c.query('commit');
          return out;
        } catch (e) {
          await c.query('rollback');
          throw e;
        } finally {
          c.release();
        }
      },
    };
  }
  if (process.env.VERCEL) throw new Error('DATABASE_URL is not set');
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR ?? '.data/pg';
  if (!dir.startsWith('memory:')) mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  await lite.exec(readFileSync(join(process.cwd(), 'src/lib/schema.sql'), 'utf8'));
  return {
    query: (t, p) => lite.query<Row>(t, p as any[]),
    tx: (fn) => lite.transaction((t) => fn({ query: (s, p) => t.query<Row>(s, p as any[]) })) as Promise<any>,
  };
}

const g = globalThis as unknown as { __db?: Promise<Db> };
export const db = () => (g.__db ??= open().catch((e) => { g.__db = undefined; throw e; }));
