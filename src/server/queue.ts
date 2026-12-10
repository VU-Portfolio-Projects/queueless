import { and, asc, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { clinics, doctors, sessions, tokens, type Token } from "../../db/schema";
import type {
  PatientState,
  StaffDoctor,
  StaffState,
  StaffToken,
} from "../lib/queue-view";
import { requeuePosition, toPatientState, type RequeuePlace } from "../lib/queue-view";
import { transact, type Db, type Tx } from "./db";
import { newPublicId } from "./ids";
import {
  SHARED_CLINIC_SLUG,
  ensureSharedClinic,
  seedSessionQueue,
  seedShapeFor,
  todayIn,
} from "./seed";

/** An error whose message is safe and useful to show to staff. */
export class QueueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QueueError";
  }
}

function toStaffToken(t: Token): StaffToken {
  return {
    publicId: t.publicId,
    number: t.number,
    status: t.status,
    name: t.patientName,
    phone: t.phone,
    issuedAt: t.issuedAt.toISOString(),
    calledAt: t.calledAt?.toISOString() ?? null,
    doneAt: t.doneAt?.toISOString() ?? null,
    backRequested: t.backRequestedAt !== null,
    requeuedAt: t.requeuedAt?.toISOString() ?? null,
    queuePos: t.queuePos ?? t.number,
  };
}

async function findClinic(db: Db, slug: string) {
  const [clinic] = await db.select().from(clinics).where(eq(clinics.slug, slug));
  if (clinic || slug !== SHARED_CLINIC_SLUG) return clinic ?? null;
  await ensureSharedClinic(db);
  const [seeded] = await db.select().from(clinics).where(eq(clinics.slug, slug));
  return seeded ?? null;
}

/** The cheap question every poll asks first: has anything changed? */
export async function peekVersion(
  db: Db,
  slug: string,
): Promise<{ version: number; date: string } | null> {
  const [row] = await db
    .select({ version: clinics.version, timezone: clinics.timezone })
    .from(clinics)
    .where(eq(clinics.slug, slug));
  if (!row) return null;
  return { version: row.version, date: todayIn(row.timezone) };
}

/**
 * Midnight rollover. If a doctor has no session for today (clinic time), close
 * whatever was left open and start a fresh one numbered from 1.
 */
async function ensureTodaySessions(
  db: Db,
  clinic: { id: string; slug: string; isDemo: boolean },
  doctorIds: { id: string; sort: number }[],
  date: string,
): Promise<void> {
  await transact(db, async (tx) => {
    // Lock the clinic row so two requests at 00:00 don't both roll over.
    await tx.select({ id: clinics.id }).from(clinics).where(eq(clinics.id, clinic.id)).for("update");
    const ids = doctorIds.map((d) => d.id);
    const todays = await tx
      .select({ doctorId: sessions.doctorId })
      .from(sessions)
      .where(and(inArray(sessions.doctorId, ids), eq(sessions.date, date)));
    const have = new Set(todays.map((s) => s.doctorId));
    const missing = doctorIds.filter((d) => !have.has(d.id));
    if (missing.length === 0) return;
    await tx
      .update(sessions)
      .set({ status: "closed", closedAt: new Date() })
      .where(
        and(inArray(sessions.doctorId, ids), lt(sessions.date, date), ne(sessions.status, "closed")),
      );
    const seeded = clinic.isDemo || clinic.slug === SHARED_CLINIC_SLUG;
    for (const d of missing) {
      const [session] = await tx
        .insert(sessions)
        .values({ doctorId: d.id, date, seq: 1 })
        .returning({ id: sessions.id });
      // Sample clinics never open on an empty room.
      if (session && seeded) await seedSessionQueue(tx, session.id, seedShapeFor(d.sort), d.sort * 9);
    }
    await bumpVersion(tx, clinic.id);
  });
}

async function bumpVersion(tx: Tx, clinicId: string): Promise<void> {
  await tx
    .update(clinics)
    .set({ version: sql`${clinics.version} + 1` })
    .where(eq(clinics.id, clinicId));
}

export async function loadStaffState(db: Db, slug: string): Promise<StaffState | null> {
  const clinic = await findClinic(db, slug);
  if (!clinic) return null;
  const date = todayIn(clinic.timezone);
  const docs = await db
    .select()
    .from(doctors)
    .where(eq(doctors.clinicId, clinic.id))
    .orderBy(asc(doctors.sort));
  const docIds = docs.map((d) => d.id);
  if (docIds.length === 0) {
    return { version: clinic.version, date, clinic: { name: clinic.name, slug }, doctors: [] };
  }

  const readSessions = () =>
    db
      .select()
      .from(sessions)
      .where(and(inArray(sessions.doctorId, docIds), eq(sessions.date, date)))
      .orderBy(desc(sessions.seq));

  let todays = await readSessions();
  let version = clinic.version;
  if (new Set(todays.map((s) => s.doctorId)).size < docs.length) {
    await ensureTodaySessions(db, clinic, docs, date);
    todays = await readSessions();
    version = (await peekVersion(db, slug))?.version ?? version;
  }

  // Latest session per doctor (rows are ordered by seq, newest first).
  const current = new Map<string, (typeof todays)[number]>();
  for (const s of todays) if (!current.has(s.doctorId)) current.set(s.doctorId, s);
  const sessionIds = [...current.values()].map((s) => s.id);
  const rows = sessionIds.length
    ? await db
        .select()
        .from(tokens)
        .where(inArray(tokens.sessionId, sessionIds))
        .orderBy(asc(tokens.number))
    : [];

  const staffDoctors: StaffDoctor[] = [];
  for (const d of docs) {
    const s = current.get(d.id);
    if (!s) continue;
    staffDoctors.push({
      id: d.id,
      name: d.name,
      room: d.room,
      session: {
        id: s.id,
        seq: s.seq,
        status: s.status,
        breakStartedAt: s.breakStartedAt?.toISOString() ?? null,
        tokens: rows.filter((t) => t.sessionId === s.id).map(toStaffToken),
      },
    });
  }
  return { version, date, clinic: { name: clinic.name, slug }, doctors: staffDoctors };
}

/** Finds which clinic a patient link belongs to, without loading any queue. */
export async function findTokenClinic(db: Db, publicId: string) {
  const [row] = await db
    .select({
      slug: clinics.slug,
      clinicName: clinics.name,
      version: clinics.version,
      timezone: clinics.timezone,
      doctorName: doctors.name,
      room: doctors.room,
      sessionDate: sessions.date,
      sessionStatus: sessions.status,
      number: tokens.number,
      status: tokens.status,
      name: tokens.patientName,
      backRequestedAt: tokens.backRequestedAt,
    })
    .from(tokens)
    .innerJoin(sessions, eq(tokens.sessionId, sessions.id))
    .innerJoin(doctors, eq(sessions.doctorId, doctors.id))
    .innerJoin(clinics, eq(doctors.clinicId, clinics.id))
    .where(eq(tokens.publicId, publicId));
  return row ?? null;
}

export async function loadPatientState(db: Db, publicId: string): Promise<PatientState | null> {
  const found = await findTokenClinic(db, publicId);
  if (!found) return null;
  const staff = await loadStaffState(db, found.slug);
  const live = staff ? toPatientState(staff, publicId) : null;
  if (live) return live;
  // The token is from an earlier day or an earlier session: show it as history.
  return {
    version: staff?.version ?? found.version,
    date: staff?.date ?? todayIn(found.timezone),
    clinic: { name: found.clinicName },
    doctor: { name: found.doctorName, room: found.room },
    sessionStatus: "closed",
    expired: true,
    token: {
      publicId,
      number: found.number,
      status: found.status,
      name: found.name,
      backRequested: found.backRequestedAt !== null,
    },
    ahead: 0,
    nowServing: null,
    wait: null,
  };
}

/**
 * Runs `work` with the session row locked. Every write to a queue goes through
 * here, so token numbers and "who is next" are decided one request at a time.
 */
async function withLockedSession<T>(
  db: Db,
  slug: string,
  sessionId: string,
  work: (tx: Tx, session: typeof sessions.$inferSelect) => Promise<T>,
): Promise<T> {
  return transact(db, async (tx) => {
    const [session] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .for("update");
    if (!session) throw new QueueError("That session no longer exists. Reload the page.");
    const [owner] = await tx
      .select({ clinicId: clinics.id, slug: clinics.slug })
      .from(doctors)
      .innerJoin(clinics, eq(doctors.clinicId, clinics.id))
      .where(eq(doctors.id, session.doctorId));
    if (!owner || owner.slug !== slug) throw new QueueError("That session belongs to another clinic.");
    const result = await work(tx, session);
    await bumpVersion(tx, owner.clinicId);
    return result;
  });
}

async function callNextWaiting(tx: Tx, sessionId: string): Promise<void> {
  const [next] = await tx
    .select({ id: tokens.id })
    .from(tokens)
    .where(and(eq(tokens.sessionId, sessionId), eq(tokens.status, "waiting")))
    // Same order as waitingQueue() in src/lib/queue-view.ts.
    .orderBy(sql`coalesce(${tokens.queuePos}, ${tokens.number}) asc`, asc(tokens.number))
    .limit(1);
  if (next) {
    await tx
      .update(tokens)
      .set({ status: "called", calledAt: new Date() })
      .where(eq(tokens.id, next.id));
  }
}

export async function issueToken(
  db: Db,
  input: { clinic: string; sessionId: string; key: string; name: string | null; phone: string | null },
): Promise<{ publicId: string; number: number }> {
  return withLockedSession(db, input.clinic, input.sessionId, async (tx, session) => {
    if (session.status === "closed") {
      throw new QueueError("This session is closed. Start a new session to issue tokens.");
    }
    // Same key as an earlier request (double tap, retry): hand back that token.
    const [existing] = await tx
      .select({ publicId: tokens.publicId, number: tokens.number })
      .from(tokens)
      .where(and(eq(tokens.sessionId, session.id), eq(tokens.idempotencyKey, input.key)));
    if (existing) return existing;
    const number = session.nextNumber;
    const publicId = newPublicId();
    await tx.insert(tokens).values({
      sessionId: session.id,
      number,
      publicId,
      idempotencyKey: input.key,
      patientName: input.name,
      phone: input.phone,
    });
    await tx
      .update(sessions)
      .set({ nextNumber: number + 1 })
      .where(eq(sessions.id, session.id));
    return { publicId, number };
  });
}

export async function callNext(db: Db, clinic: string, sessionId: string): Promise<void> {
  await withLockedSession(db, clinic, sessionId, async (tx, session) => {
    if (session.status === "closed") throw new QueueError("This session is closed.");
    if (session.status === "break") throw new QueueError("The doctor is on a break. End the break to call the next patient.");
    await tx
      .update(tokens)
      .set({ status: "done", doneAt: new Date() })
      .where(and(eq(tokens.sessionId, session.id), inArray(tokens.status, ["called", "in_consult"])));
    await callNextWaiting(tx, session.id);
  });
}

export async function startConsult(db: Db, clinic: string, sessionId: string, publicId: string): Promise<void> {
  await withLockedSession(db, clinic, sessionId, async (tx, session) => {
    await tx
      .update(tokens)
      .set({ status: "in_consult" })
      .where(and(eq(tokens.sessionId, session.id), eq(tokens.publicId, publicId), eq(tokens.status, "called")));
  });
}

/** Skip: the patient didn't come when called but may return. No-show: final. */
export async function setAside(
  db: Db,
  clinic: string,
  sessionId: string,
  publicId: string,
  outcome: "skipped" | "no_show",
): Promise<void> {
  await withLockedSession(db, clinic, sessionId, async (tx, session) => {
    const [token] = await tx
      .select({ id: tokens.id, status: tokens.status })
      .from(tokens)
      .where(and(eq(tokens.sessionId, session.id), eq(tokens.publicId, publicId)));
    if (!token) throw new QueueError("That token is not in this session.");
    const allowed =
      outcome === "skipped"
        ? token.status === "called"
        : token.status === "called" || token.status === "skipped" || token.status === "waiting";
    if (!allowed) return; // Someone else already moved it on; nothing to do.
    await tx
      .update(tokens)
      .set({ status: outcome, doneAt: outcome === "no_show" ? new Date() : null })
      .where(eq(tokens.id, token.id));
    if (token.status === "called" && session.status === "open") {
      await callNextWaiting(tx, session.id);
    }
  });
}

/** Puts a skipped patient back in line at the front, after the next 3, or at the end. */
export async function requeue(
  db: Db,
  clinic: string,
  sessionId: string,
  publicId: string,
  place: RequeuePlace,
): Promise<void> {
  await withLockedSession(db, clinic, sessionId, async (tx, session) => {
    if (session.status === "closed") throw new QueueError("This session is closed.");
    const [target] = await tx
      .select({ id: tokens.id, number: tokens.number })
      .from(tokens)
      .where(and(eq(tokens.sessionId, session.id), eq(tokens.publicId, publicId), eq(tokens.status, "skipped")));
    if (!target) return; // Already back in line, or marked no-show.
    const line = await tx
      .select({ queuePos: sql<number>`coalesce(${tokens.queuePos}, ${tokens.number})::float8`.mapWith(Number) })
      .from(tokens)
      .where(and(eq(tokens.sessionId, session.id), eq(tokens.status, "waiting")))
      .orderBy(sql`coalesce(${tokens.queuePos}, ${tokens.number}) asc`, asc(tokens.number));
    await tx
      .update(tokens)
      .set({
        status: "waiting",
        requeuedAt: new Date(),
        calledAt: null,
        queuePos: requeuePosition(line, place, target.number),
      })
      .where(eq(tokens.id, target.id));
  });
}

export async function setBreak(db: Db, clinic: string, sessionId: string, onBreak: boolean): Promise<void> {
  await withLockedSession(db, clinic, sessionId, async (tx, session) => {
    if (session.status === "closed") throw new QueueError("This session is closed.");
    await tx
      .update(sessions)
      .set({ status: onBreak ? "break" : "open", breakStartedAt: onBreak ? new Date() : null })
      .where(eq(sessions.id, session.id));
  });
}

export async function closeSession(db: Db, clinic: string, sessionId: string): Promise<void> {
  await withLockedSession(db, clinic, sessionId, async (tx, session) => {
    await tx
      .update(tokens)
      .set({ status: "done", doneAt: new Date() })
      .where(and(eq(tokens.sessionId, session.id), inArray(tokens.status, ["called", "in_consult"])));
    await tx
      .update(sessions)
      .set({ status: "closed", closedAt: new Date(), breakStartedAt: null })
      .where(eq(sessions.id, session.id));
  });
}

/** After a day is closed, numbering starts again from 1 in a new session. */
export async function startNewSession(db: Db, clinic: string, sessionId: string): Promise<void> {
  await withLockedSession(db, clinic, sessionId, async (tx, session) => {
    if (session.status !== "closed") throw new QueueError("Close the current session first.");
    const [latest] = await tx
      .select({ seq: sessions.seq })
      .from(sessions)
      .where(and(eq(sessions.doctorId, session.doctorId), eq(sessions.date, session.date)))
      .orderBy(desc(sessions.seq))
      .limit(1);
    if (latest && latest.seq > session.seq) return; // Already restarted.
    await tx.insert(sessions).values({
      doctorId: session.doctorId,
      date: session.date,
      seq: session.seq + 1,
    });
  });
}

/** Public: a skipped patient tells the desk they are back. Idempotent. */
export async function requestBack(db: Db, publicId: string): Promise<boolean> {
  return transact(db, async (tx) => {
    const [row] = await tx
      .select({ id: tokens.id, status: tokens.status, clinicId: doctors.clinicId })
      .from(tokens)
      .innerJoin(sessions, eq(tokens.sessionId, sessions.id))
      .innerJoin(doctors, eq(sessions.doctorId, doctors.id))
      .where(eq(tokens.publicId, publicId));
    if (!row || row.status !== "skipped") return false;
    await tx
      .update(tokens)
      .set({ backRequestedAt: new Date() })
      .where(and(eq(tokens.id, row.id), eq(tokens.status, "skipped")));
    await bumpVersion(tx, row.clinicId);
    return true;
  });
}
