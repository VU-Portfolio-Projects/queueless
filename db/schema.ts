import {
  bigint,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

export const SESSION_STATUSES = ['open', 'break', 'closed'] as const
export const TOKEN_STATUSES = ['waiting', 'called', 'in_consult', 'done', 'skipped', 'no_show'] as const

export const clinics = pgTable('clinics', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  // Bumped inside every write transaction. Clients poll this number and only
  // download the queue again when it changes.
  version: bigint('version', { mode: 'number' }).notNull().default(1),
  // Per-visitor demo clinics are throwaway; the nightly job deletes them.
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const doctors = pgTable(
  'doctors',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinics.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    room: text('room').notNull(),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [index('doctors_clinic_idx').on(t.clinicId)],
)

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    doctorId: uuid('doctor_id')
      .notNull()
      .references(() => doctors.id, { onDelete: 'cascade' }),
    // Calendar day in the clinic's own timezone.
    date: date('date', { mode: 'string' }).notNull(),
    // A doctor can close the day and start again; each restart is a new row.
    seq: integer('seq').notNull().default(1),
    status: text('status', { enum: SESSION_STATUSES }).notNull().default('open'),
    // The next token number to hand out. Read and bumped under a row lock.
    nextNumber: integer('next_number').notNull().default(1),
    breakStartedAt: timestamp('break_started_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('sessions_doctor_date_seq_uq').on(t.doctorId, t.date, t.seq)],
)

export const tokens = pgTable(
  'tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    // Unguessable id used in the patient link and QR code.
    publicId: text('public_id').notNull().unique(),
    status: text('status', { enum: TOKEN_STATUSES }).notNull().default('waiting'),
    patientName: text('patient_name'),
    phone: text('phone'),
    // Sent by the desk with each issue, so a double tap makes one token.
    idempotencyKey: text('idempotency_key').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    calledAt: timestamp('called_at', { withTimezone: true }),
    doneAt: timestamp('done_at', { withTimezone: true }),
    // Set when a skipped patient taps "Tell the desk you're back".
    backRequestedAt: timestamp('back_requested_at', { withTimezone: true }),
    // Set when the desk puts a skipped patient back in line.
    requeuedAt: timestamp('requeued_at', { withTimezone: true }),
    // Place in line. Waiting tokens are called in order of coalesce(queue_pos, number),
    // then number. Null until the desk puts a skipped patient back (front, after the
    // next 3, or at the end), which sets a value between or beyond its neighbours.
    queuePos: doublePrecision('queue_pos'),
  },
  (t) => [
    uniqueIndex('tokens_session_number_uq').on(t.sessionId, t.number),
    uniqueIndex('tokens_session_key_uq').on(t.sessionId, t.idempotencyKey),
  ],
)

export type Clinic = typeof clinics.$inferSelect
export type Doctor = typeof doctors.$inferSelect
export type Session = typeof sessions.$inferSelect
export type Token = typeof tokens.$inferSelect
export type SessionStatus = (typeof SESSION_STATUSES)[number]
export type TokenStatus = (typeof TOKEN_STATUSES)[number]
