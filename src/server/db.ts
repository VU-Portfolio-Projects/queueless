import { getDatabase } from "@netlify/database";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";

export type Db = NodePgDatabase;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { __queuelessDb?: Db };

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
