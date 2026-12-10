import {
  currentToken,
  requeuePosition,
  waitingQueue,
  type RequeuePlace,
  type StaffDoctor,
  type StaffState,
  type StaffToken,
} from "./queue-view";

// What the screen should look like the instant a button is pressed, before the
// server answers. Mirrors the rules in src/server/queue.ts; the server's reply
// replaces whatever this guessed.

export type OptimisticAction =
  | { type: "issue"; sessionId: string; key: string; name: string | null; phone: string | null }
  | { type: "callNext"; sessionId: string }
  | { type: "skip" | "noShow" | "startConsult"; sessionId: string; publicId: string }
  | { type: "requeue"; sessionId: string; publicId: string; place: RequeuePlace }
  | { type: "break"; sessionId: string; onBreak: boolean }
  | { type: "close"; sessionId: string };

function callNextIn(tokens: StaffToken[], now: string): StaffToken[] {
  const next = waitingQueue(tokens)[0];
  if (!next) return tokens;
  return tokens.map((t) =>
    t.publicId === next.publicId ? { ...t, status: "called", calledAt: now } : t,
  );
}

function applyToDoctor(d: StaffDoctor, a: OptimisticAction, now: string): StaffDoctor {
  const s = d.session;
  let tokens = s.tokens;
  let status = s.status;
  switch (a.type) {
    case "issue": {
      if (status === "closed" || tokens.some((t) => t.publicId === `pending-${a.key}`)) break;
      const number = tokens.reduce((m, t) => Math.max(m, t.number), 0) + 1;
      tokens = [
        ...tokens,
        {
          publicId: `pending-${a.key}`,
          number,
          status: "waiting",
          name: a.name,
          phone: a.phone,
          issuedAt: now,
          calledAt: null,
          doneAt: null,
          backRequested: false,
          requeuedAt: null,
          queuePos: number,
          pending: true,
        },
      ];
      break;
    }
    case "callNext": {
      if (status !== "open") break;
      tokens = tokens.map((t) =>
        t.status === "called" || t.status === "in_consult"
          ? { ...t, status: "done", doneAt: now }
          : t,
      );
      tokens = callNextIn(tokens, now);
      break;
    }
    case "skip":
    case "noShow": {
      const target = tokens.find((t) => t.publicId === a.publicId);
      if (!target) break;
      const wasCalled = target.status === "called";
      if (a.type === "skip" && !wasCalled) break;
      tokens = tokens.map((t) =>
        t.publicId === a.publicId
          ? { ...t, status: a.type === "skip" ? "skipped" : "no_show" }
          : t,
      );
      if (wasCalled && status === "open") tokens = callNextIn(tokens, now);
      break;
    }
    case "requeue": {
      const target = tokens.find((t) => t.publicId === a.publicId && t.status === "skipped");
      if (!target) break;
      const queuePos = requeuePosition(waitingQueue(tokens), a.place, target.number);
      tokens = tokens.map((t) =>
        t.publicId === target.publicId
          ? { ...t, status: "waiting", requeuedAt: now, calledAt: null, queuePos }
          : t,
      );
      break;
    }
    case "startConsult":
      tokens = tokens.map((t) =>
        t.publicId === a.publicId && t.status === "called" ? { ...t, status: "in_consult" } : t,
      );
      break;
    case "break":
      if (status !== "closed") status = a.onBreak ? "break" : "open";
      break;
    case "close": {
      const cur = currentToken(tokens);
      if (cur) {
        tokens = tokens.map((t) =>
          t.publicId === cur.publicId ? { ...t, status: "done", doneAt: now } : t,
        );
      }
      status = "closed";
      break;
    }
  }
  return { ...d, session: { ...s, status, tokens } };
}

export function applyOptimistic(
  state: StaffState,
  action: OptimisticAction,
  now: string = new Date().toISOString(),
): StaffState {
  return {
    ...state,
    doctors: state.doctors.map((d) =>
      d.session.id === action.sessionId ? applyToDoctor(d, action, now) : d,
    ),
  };
}
