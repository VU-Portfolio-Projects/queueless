// Pure view logic shared by the server (to build the public JSON) and the
// browser (the /demo page derives the TV and patient panes from desk state).
// Nothing in this file touches the database or the DOM.

export type SessionStatus = "open" | "break" | "closed";
export type TokenStatus =
  | "waiting"
  | "called"
  | "in_consult"
  | "done"
  | "skipped"
  | "no_show";

export type StaffToken = {
  publicId: string;
  number: number;
  status: TokenStatus;
  name: string | null;
  phone: string | null;
  issuedAt: string;
  calledAt: string | null;
  doneAt: string | null;
  backRequested: boolean;
  requeuedAt: string | null;
  /** Sort key for the line: the token number unless the desk placed it elsewhere. */
  queuePos: number;
  /** True only for rows drawn optimistically before the server answers. */
  pending?: boolean;
};

export type StaffDoctor = {
  id: string;
  name: string;
  room: string;
  session: {
    id: string;
    seq: number;
    status: SessionStatus;
    breakStartedAt: string | null;
    tokens: StaffToken[];
  };
};

/** Everything the desk and doctor screens need. Never sent to public pages. */
export type StaffState = {
  version: number;
  date: string;
  clinic: { name: string; slug: string };
  doctors: StaffDoctor[];
};

export type PublicDoctor = {
  id: string;
  name: string;
  room: string;
  status: SessionStatus;
  nowServing: number | null;
  upNext: number[];
  waiting: number;
};

/** What the waiting-room TV gets: numbers only, no names, phones or links. */
export type PublicState = {
  version: number;
  date: string;
  clinic: { name: string; slug: string };
  doctors: PublicDoctor[];
};

export type WaitRange = { min: number; max: number };

/** What one patient's page gets: their own token plus counts. */
export type PatientState = {
  version: number;
  date: string;
  clinic: { name: string };
  doctor: { name: string; room: string };
  sessionStatus: SessionStatus;
  /** The token belongs to an earlier day or an earlier session. */
  expired: boolean;
  token: {
    publicId: string;
    number: number;
    status: TokenStatus;
    name: string | null;
    backRequested: boolean;
  };
  ahead: number;
  nowServing: number | null;
  wait: WaitRange | null;
};

export type DaySummary = {
  issued: number;
  seen: number;
  noShow: number;
  skipped: number;
  stillWaiting: number;
  avgWaitMin: number | null;
  avgConsultMin: number | null;
  longestWaitMin: number | null;
};

const DEFAULT_CONSULT_MIN = 7;
const ROLLING_WINDOW = 10;

/** Waiting tokens in the order they will be called: by place in line, then number. */
export function waitingQueue(tokens: StaffToken[]): StaffToken[] {
  return tokens
    .filter((t) => t.status === "waiting")
    .sort((a, b) => a.queuePos - b.queuePos || a.number - b.number);
}

/** Where the desk can put a skipped patient who has come back. */
export const REQUEUE_PLACES = ["front", "soon", "back"] as const;
export type RequeuePlace = (typeof REQUEUE_PLACES)[number];

/** "A few places down" means after this many waiting patients (or the end, if fewer). */
export const FEW_PLACES = 3;

/**
 * The place-in-line value for a patient put back in line.
 * `waiting` is the current line in call order, without the returning patient.
 * front: before everyone; soon: after the next FEW_PLACES (end if fewer);
 * back: after everyone. `ownNumber` is used when nobody is waiting.
 */
export function requeuePosition(
  waiting: readonly { queuePos: number }[],
  place: RequeuePlace,
  ownNumber: number,
): number {
  const first = waiting[0];
  const last = waiting[waiting.length - 1];
  if (!first || !last) return ownNumber;
  if (place === "front") return first.queuePos - 1;
  const before = waiting[FEW_PLACES - 1];
  const after = waiting[FEW_PLACES];
  if (place === "soon" && before && after) return (before.queuePos + after.queuePos) / 2;
  return last.queuePos + 1;
}

export function currentToken(tokens: StaffToken[]): StaffToken | null {
  return (
    tokens.find((t) => t.status === "called" || t.status === "in_consult") ??
    null
  );
}

function minutesBetween(from: string, to: string): number {
  return (new Date(to).getTime() - new Date(from).getTime()) / 60000;
}

/** Mean length of the last 10 finished consults, in minutes. */
export function rollingConsultMinutes(tokens: StaffToken[]): number {
  const recent = tokens
    .filter(
      (t): t is StaffToken & { calledAt: string; doneAt: string } =>
        t.status === "done" && t.calledAt !== null && t.doneAt !== null,
    )
    .sort((a, b) => b.doneAt.localeCompare(a.doneAt))
    .slice(0, ROLLING_WINDOW)
    .map((t) => minutesBetween(t.calledAt, t.doneAt))
    .filter((m) => m > 0.2 && m < 120);
  if (recent.length < 3) {
    // Too little history to trust: lean on a sensible default.
    const sum = recent.reduce((a, b) => a + b, 0);
    return (sum + DEFAULT_CONSULT_MIN * (3 - recent.length)) / 3;
  }
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
  return Math.min(30, Math.max(2, mean));
}

/**
 * A wait shown as a range, never a single made-up minute. The range widens
 * with the number of people ahead and snaps to 5-minute steps.
 */
export function estimateWait(
  ahead: number,
  avgConsultMin: number,
  someoneWithDoctor: boolean,
): WaitRange {
  const low = ahead * avgConsultMin * 0.8 + (someoneWithDoctor ? avgConsultMin * 0.25 : 0);
  const high = ahead * avgConsultMin * 1.3 + (someoneWithDoctor ? avgConsultMin : 0);
  const min = Math.floor(low / 5) * 5;
  let max = Math.ceil(high / 5) * 5;
  if (max <= min) max = min + 5;
  return { min, max };
}

export function toPublicDoctor(d: StaffDoctor): PublicDoctor {
  const queue = waitingQueue(d.session.tokens);
  return {
    id: d.id,
    name: d.name,
    room: d.room,
    status: d.session.status,
    nowServing: currentToken(d.session.tokens)?.number ?? null,
    upNext: queue.slice(0, 5).map((t) => t.number),
    waiting: queue.length,
  };
}

export function toPublicState(s: StaffState): PublicState {
  return {
    version: s.version,
    date: s.date,
    clinic: s.clinic,
    doctors: s.doctors.map(toPublicDoctor),
  };
}

/** Builds one patient's view. Returns null if the token is not in a current session. */
export function toPatientState(
  s: StaffState,
  publicId: string,
): PatientState | null {
  for (const d of s.doctors) {
    const token = d.session.tokens.find((t) => t.publicId === publicId);
    if (!token) continue;
    const queue = waitingQueue(d.session.tokens);
    const position = queue.findIndex((t) => t.publicId === publicId);
    const ahead = position === -1 ? 0 : position;
    const current = currentToken(d.session.tokens);
    const wait =
      token.status === "waiting" && d.session.status !== "closed"
        ? estimateWait(ahead, rollingConsultMinutes(d.session.tokens), current !== null)
        : null;
    return {
      version: s.version,
      date: s.date,
      clinic: { name: s.clinic.name },
      doctor: { name: d.name, room: d.room },
      sessionStatus: d.session.status,
      expired: false,
      token: {
        publicId: token.publicId,
        number: token.number,
        status: token.status,
        name: token.name,
        backRequested: token.backRequested,
      },
      ahead,
      nowServing: current?.number ?? null,
      wait,
    };
  }
  return null;
}

export function summarize(tokens: StaffToken[]): DaySummary {
  const real = tokens.filter((t) => !t.pending);
  const waits = real
    .filter((t) => t.calledAt)
    .map((t) => minutesBetween(t.issuedAt, t.calledAt as string))
    .filter((m) => m >= 0);
  const consults = real
    .filter((t) => t.status === "done" && t.calledAt && t.doneAt)
    .map((t) => minutesBetween(t.calledAt as string, t.doneAt as string))
    .filter((m) => m >= 0);
  const mean = (xs: number[]) =>
    xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  return {
    issued: real.length,
    seen: real.filter((t) => t.status === "done" || t.status === "in_consult").length,
    noShow: real.filter((t) => t.status === "no_show").length,
    skipped: real.filter((t) => t.status === "skipped").length,
    stillWaiting: real.filter((t) => t.status === "waiting" || t.status === "called").length,
    avgWaitMin: mean(waits),
    avgConsultMin: mean(consults),
    longestWaitMin: waits.length ? Math.round(Math.max(...waits)) : null,
  };
}

/** "25 to 35 min", or "under 5 min" when the low end is zero. */
export function formatWait(w: WaitRange): string {
  return w.min === 0 ? `under ${w.max} min` : `${w.min} to ${w.max} min`;
}
