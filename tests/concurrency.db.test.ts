import { existsSync } from "node:fs";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clinics, doctors, sessions, tokens } from "../db/schema";
import type { Db } from "@/server/db";

// Proves the session-row lock on a real Postgres (the local Docker database in
// .env.development.local, or DATABASE_URL). Skipped when neither is available.
if (!process.env.DATABASE_URL && existsSync(".env.development.local")) {
  process.loadEnvFile(".env.development.local");
}
const hasDb = Boolean(process.env.DATABASE_URL);
process.env.SESSION_SECRET ??= "x".repeat(32);

describe.skipIf(!hasDb)("token issue under real concurrency", () => {
  let db: Db;
  let slug: string;
  let sessionId: string;
  let issueToken: typeof import("@/server/queue").issueToken;

  beforeAll(async () => {
    ({ issueToken } = await import("@/server/queue"));
    const { getDb } = await import("@/server/db");
    const { createDemoClinic } = await import("@/server/seed");
    db = getDb();
    slug = await createDemoClinic(db);
    const [row] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .innerJoin(doctors, eq(sessions.doctorId, doctors.id))
      .innerJoin(clinics, eq(doctors.clinicId, clinics.id))
      .where(and(eq(clinics.slug, slug), eq(doctors.sort, 0)));
    sessionId = row!.id;
  });

  afterAll(async () => {
    if (!db) return;
    await db.delete(clinics).where(eq(clinics.slug, slug));
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  it("twenty desks issuing at once get twenty consecutive numbers", async () => {
    const [before] = await db
      .select({ next: sessions.nextNumber })
      .from(sessions)
      .where(eq(sessions.id, sessionId));
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        issueToken(db, { clinic: slug, sessionId, key: `race-${i}`, name: null, phone: null }),
      ),
    );
    const numbers = results.map((r) => r.number).sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => before!.next + i));
  });

  it("the same key sent five times at once makes one token", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        issueToken(db, { clinic: slug, sessionId, key: "double-tap", name: null, phone: null }),
      ),
    );
    expect(new Set(results.map((r) => r.publicId)).size).toBe(1);
    const rows = await db
      .select({ id: tokens.id })
      .from(tokens)
      .where(and(eq(tokens.sessionId, sessionId), inArray(tokens.idempotencyKey, ["double-tap"])));
    expect(rows).toHaveLength(1);
  });
});
