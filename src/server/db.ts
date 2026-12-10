import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "../env";

export type Db = NodePgDatabase;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { __queuelessDb?: Db };

/**
 * One small `pg` pool and Drizzle client per server instance. On Vercel,
 * `attachDatabasePool` lets Fluid Compute close idle connections before an
 * instance is suspended. Reads `DATABASE_URL` (Neon in production, the local
 * Docker Postgres in development and local production runs).
 */
export function getDb(): Db {
  if (globalForDb.__queuelessDb) return globalForDb.__queuelessDb;
  const pool = new Pool({ connectionString: env().DATABASE_URL, max: 5 });
  attachDatabasePool(pool);
  const db = drizzle({ client: pool });
  globalForDb.__queuelessDb = db;
  return db;
}

/**
 * Runs a Postgres transaction. Writers that must not interleave take row locks
 * (`SELECT ... FOR UPDATE`) or an advisory lock inside it.
 */
export function transact<T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(work);
}
