import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { clinics, doctors, sessions, tokens } from "../../db/schema";
import { transact, type Db, type Tx } from "./db";
import { newPublicId } from "./ids";

export const SHARED_CLINIC_SLUG = "sri-sai";
const SHARED_CLINIC_NAME = "Sri Sai Clinic";

// Sample data only. None of these are real patients.
const SAMPLE_NAMES = [
  "Lakshmi", "Ravi", "Sunitha", "Anil", "Padma", "Kiran", "Sarada", "Venkat",
  "Madhavi", "Suresh", "Anitha", "Prasad", "Jyothi", "Ramesh", "Swathi", "Naresh",
  "Bhavani", "Srinu", "Kavitha", "Gopal", "Sirisha", "Mahesh", "Vani", "Raju",
  "Deepika", "Chandu", "Usha", "Hari",
];

const SEED_DOCTORS = [
  { name: "Dr. Lakshmi Rao", room: "1", sort: 0, done: 22, waiting: 4, minutes: [6, 8, 5, 9, 7, 6, 8, 7, 6, 9] },
  { name: "Dr. Arun Kumar", room: "2", sort: 1, done: 8, waiting: 3, minutes: [10, 12, 9, 11, 13, 10, 12, 11] },
] as const;

export function todayIn(timezone: string, now = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Fills a brand-new session with a believable morning: a run of finished
 * consults (so the wait estimate has history), one patient with the doctor and
 * a few waiting.
 */
export async function seedSessionQueue(
  tx: Tx,
  sessionId: string,
  shape: { done: number; waiting: number; minutes: readonly number[] },
  nameOffset: number,
): Promise<void> {
  const now = Date.now();
  const rows: (typeof tokens.$inferInsert)[] = [];
  const total = shape.done + 1 + shape.waiting;
  // Walk backwards from now so the consult in progress started 3 minutes ago.
  let cursor = now - 3 * 60_000;
  const doneTimes: { calledAt: Date; doneAt: Date }[] = [];
  for (let i = shape.done - 1; i >= 0; i--) {
    const mins = shape.minutes[i % shape.minutes.length] ?? 7;
    const doneAt = new Date(cursor);
    const calledAt = new Date(cursor - mins * 60_000);
    doneTimes[i] = { calledAt, doneAt };
    cursor = calledAt.getTime();
  }
  for (let n = 1; n <= total; n++) {
    const name = SAMPLE_NAMES[(n + nameOffset) % SAMPLE_NAMES.length] ?? null;
    const base = {
      sessionId,
      number: n,
      publicId: newPublicId(),
      idempotencyKey: `seed-${n}`,
      patientName: n % 4 === 0 ? null : name,
      phone: null,
    };
    if (n <= shape.done) {
      const t = doneTimes[n - 1];
      if (!t) continue;
      rows.push({
        ...base,
        status: "done",
        issuedAt: new Date(t.calledAt.getTime() - 25 * 60_000),
        calledAt: t.calledAt,
        doneAt: t.doneAt,
      });
    } else if (n === shape.done + 1) {
      rows.push({
        ...base,
        status: "called",
        issuedAt: new Date(now - 30 * 60_000),
        calledAt: new Date(now - 3 * 60_000),
      });
    } else {
      rows.push({
        ...base,
        status: "waiting",
        issuedAt: new Date(now - (total - n + 2) * 4 * 60_000),
      });
    }
  }
  await tx.insert(tokens).values(rows);
  await tx
    .update(sessions)
    .set({ nextNumber: total + 1 })
    .where(eq(sessions.id, sessionId));
}

async function createSeededClinic(
  tx: Tx,
  opts: { slug: string; name: string; isDemo: boolean },
): Promise<string> {
  const [clinic] = await tx
    .insert(clinics)
    .values({ slug: opts.slug, name: opts.name, isDemo: opts.isDemo })
    .returning({ id: clinics.id, timezone: clinics.timezone });
  if (!clinic) throw new Error("Could not create clinic");
  const date = todayIn(clinic.timezone);
  for (const [i, d] of SEED_DOCTORS.entries()) {
    const [doctor] = await tx
      .insert(doctors)
      .values({ clinicId: clinic.id, name: d.name, room: d.room, sort: d.sort })
      .returning({ id: doctors.id });
    if (!doctor) throw new Error("Could not create doctor");
    const [session] = await tx
      .insert(sessions)
      .values({ doctorId: doctor.id, date, seq: 1 })
      .returning({ id: sessions.id });
    if (!session) throw new Error("Could not create session");
    await seedSessionQueue(tx, session.id, d, i * 9);
  }
  return clinic.id;
}

/** A private clinic for one /demo visitor, so two visitors never share a queue. */
export async function createDemoClinic(db: Db): Promise<string> {
  const slug = `demo-${newPublicId().replace(/[^a-z0-9]/gi, "").slice(0, 10).toLowerCase()}`;
  await transact(db, (tx) =>
    createSeededClinic(tx, { slug, name: SHARED_CLINIC_NAME, isDemo: true }),
  );
  return slug;
}

/** Shape used when a seeded clinic rolls over to a new day. */
export function seedShapeFor(sort: number) {
  return SEED_DOCTORS[sort % SEED_DOCTORS.length] ?? SEED_DOCTORS[0];
}

/**
 * Restores the shared sample clinic to its seeded morning and removes
 * per-visitor demo clinics older than a day. Called by the nightly function
 * and safe to run at any time.
 */
export async function resetDemoData(db: Db): Promise<{ removedDemoClinics: number }> {
  return transact(db, async (tx) => {
    // Serialise concurrent resets (and first-visit seeding) on one advisory lock.
    await tx.execute(sql`select pg_advisory_xact_lock(712004)`);
    const stale = await tx
      .delete(clinics)
      .where(
        and(
          eq(clinics.isDemo, true),
          lt(clinics.createdAt, new Date(Date.now() - 24 * 60 * 60_000)),
        ),
      )
      .returning({ id: clinics.id });

    const [shared] = await tx
      .select({ id: clinics.id, timezone: clinics.timezone })
      .from(clinics)
      .where(eq(clinics.slug, SHARED_CLINIC_SLUG));
    if (!shared) {
      await createSeededClinic(tx, {
        slug: SHARED_CLINIC_SLUG,
        name: SHARED_CLINIC_NAME,
        isDemo: false,
      });
      return { removedDemoClinics: stale.length };
    }
    const docs = await tx
      .select({ id: doctors.id, sort: doctors.sort })
      .from(doctors)
      .where(eq(doctors.clinicId, shared.id));
    if (docs.length) {
      await tx.delete(sessions).where(
        inArray(
          sessions.doctorId,
          docs.map((d) => d.id),
        ),
      );
    }
    const date = todayIn(shared.timezone);
    for (const d of docs) {
      const [session] = await tx
        .insert(sessions)
        .values({ doctorId: d.id, date, seq: 1 })
        .returning({ id: sessions.id });
      if (session) await seedSessionQueue(tx, session.id, seedShapeFor(d.sort), d.sort * 9);
    }
    await tx
      .update(clinics)
      .set({ version: sql`${clinics.version} + 1` })
      .where(eq(clinics.id, shared.id));
    return { removedDemoClinics: stale.length };
  });
}

/** Creates the shared sample clinic the first time anyone asks for it. */
export async function ensureSharedClinic(db: Db): Promise<void> {
  const [existing] = await db
    .select({ id: clinics.id })
    .from(clinics)
    .where(eq(clinics.slug, SHARED_CLINIC_SLUG));
  if (existing) return;
  await transact(db, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(712004)`);
    const [again] = await tx
      .select({ id: clinics.id })
      .from(clinics)
      .where(eq(clinics.slug, SHARED_CLINIC_SLUG));
    if (again) return;
    await createSeededClinic(tx, {
      slug: SHARED_CLINIC_SLUG,
      name: SHARED_CLINIC_NAME,
      isDemo: false,
    });
  });
}
