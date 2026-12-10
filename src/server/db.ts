import { getConnectionString, getDatabase } from "@netlify/database";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";

export type Db = NodePgDatabase;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as {
  __queuelessDb?: Db;
  __queuelessSingleSession?: boolean;
  __queuelessChain?: Promise<unknown>;
};

/**
 * One Drizzle client per server instance. Netlify Database hands back either a
 * `pg` pool (local dev, long-lived servers) or a Neon serverless pool; both
 * support the interactive transactions the queue relies on.
 */
export function getDb(): Db {
  if (globalForDb.__queuelessDb) return globalForDb.__queuelessDb;
  const conn = getDatabase();
  const db =
    conn.driver === "serverless"
      ? (drizzleNeon({ client: conn.pool }) as unknown as Db)
      : drizzlePg({ client: conn.pool });
  globalForDb.__queuelessDb = db;
  return db;
}

/**
 * Runs a transaction. In production this is a plain Postgres transaction and
 * row locks (`SELECT ... FOR UPDATE`) keep concurrent writers apart.
 *
 * The local Netlify dev database is PGlite: one Postgres session shared by
 * every connection, so two transactions at once would interleave inside a
 * single BEGIN. Locally we therefore run transactions one after another.
 */
function isSingleSession(): boolean {
  if (globalForDb.__queuelessSingleSession === undefined) {
    try {
      const host = new URL(getConnectionString()).hostname;
      globalForDb.__queuelessSingleSession = host === "localhost" || host === "127.0.0.1";
    } catch {
      globalForDb.__queuelessSingleSession = false;
    }
  }
  return globalForDb.__queuelessSingleSession;
}

export async function transact<T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> {
  if (!isSingleSession()) return db.transaction(work);
  const previous = globalForDb.__queuelessChain ?? Promise.resolve();
  const run = previous.then(
    () => db.transaction(work),
    () => db.transaction(work),
  );
  globalForDb.__queuelessChain = run.catch(() => undefined);
  return run;
}
