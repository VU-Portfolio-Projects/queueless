import { describe, expect, it } from "vitest";
import { applyOptimistic } from "@/lib/optimistic";
import {
  estimateWait,
  formatWait,
  rollingConsultMinutes,
  summarize,
  toPatientState,
  toPublicState,
  requeuePosition,
  waitingQueue,
  type StaffState,
  type StaffToken,
} from "@/lib/queue-view";

const T0 = Date.parse("2026-12-10T04:00:00Z");
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();

function token(number: number, status: StaffToken["status"], extra: Partial<StaffToken> = {}): StaffToken {
  return {
    publicId: `public-id-number-${String(number).padStart(4, "0")}`,
    number,
    status,
    name: `Patient ${number}`,
    phone: "9000000000",
    issuedAt: at(number),
    calledAt: null,
    doneAt: null,
    backRequested: false,
    requeuedAt: null,
    queuePos: number,
    ...extra,
  };
}

function clinic(tokens: StaffToken[], status: "open" | "break" | "closed" = "open"): StaffState {
  return {
    version: 7,
    date: "2026-12-10",
    clinic: { name: "Sri Sai Clinic", slug: "sri-sai" },
    doctors: [
      {
        id: "doc-1",
        name: "Dr. Lakshmi Rao",
        room: "1",
        session: { id: "session-1", seq: 1, status, breakStartedAt: null, tokens },
      },
    ],
  };
}

const done = (n: number, minutes: number) =>
  token(n, "done", { calledAt: at(n * 40), doneAt: at(n * 40 + minutes) });

describe("wait estimate", () => {
  it("is a range in 5-minute steps, never a single minute", () => {
    const w = estimateWait(4, 7, true);
    expect(w).toEqual({ min: 20, max: 45 });
    expect(w.min % 5).toBe(0);
    expect(w.max).toBeGreaterThan(w.min);
  });

  it("says 'under' when the low end is zero", () => {
    expect(formatWait(estimateWait(0, 6, true))).toBe("under 10 min");
  });

  it("averages only the last 10 consults", () => {
    const old = Array.from({ length: 5 }, (_, i) => done(i + 1, 30));
    const recent = Array.from({ length: 10 }, (_, i) => done(i + 6, 6));
    expect(rollingConsultMinutes([...old, ...recent])).toBeCloseTo(6);
  });

  it("leans on a default until there is some history", () => {
    expect(rollingConsultMinutes([])).toBe(7);
    expect(rollingConsultMinutes([done(1, 4)])).toBeCloseTo((4 + 7 + 7) / 3);
  });
});

describe("queue order", () => {
  it("calls by place in line, then number", () => {
    const q = waitingQueue([
      token(5, "waiting"),
      token(3, "waiting", { queuePos: 5.5 }),
      token(4, "waiting"),
      token(9, "skipped"),
    ]);
    expect(q.map((t) => t.number)).toEqual([4, 5, 3]);
  });
});

describe("putting a returned patient back in line", () => {
  const line = [token(10, "waiting"), token(11, "waiting"), token(12, "waiting"), token(13, "waiting"), token(14, "waiting")];
  const order = (pos: number, rest = line) =>
    waitingQueue([...rest, token(7, "waiting", { queuePos: pos })]).map((t) => t.number);

  it("front goes before everyone", () => {
    expect(order(requeuePosition(line, "front", 7))).toEqual([7, 10, 11, 12, 13, 14]);
  });
  it("soon goes after the next 3 waiting", () => {
    expect(order(requeuePosition(line, "soon", 7))).toEqual([10, 11, 12, 7, 13, 14]);
  });
  it("soon goes to the end when 3 or fewer are waiting", () => {
    const short = line.slice(0, 3);
    expect(order(requeuePosition(short, "soon", 7), short)).toEqual([10, 11, 12, 7]);
  });
  it("back goes after everyone, and before tokens issued later", () => {
    const pos = requeuePosition(line, "back", 7);
    expect(order(pos)).toEqual([10, 11, 12, 13, 14, 7]);
    expect(order(pos, [...line, token(15, "waiting")])).toEqual([10, 11, 12, 13, 14, 7, 15]);
  });
  it("with nobody waiting, any choice keeps the patient's own number", () => {
    for (const place of ["front", "soon", "back"] as const) expect(requeuePosition([], place, 7)).toBe(7);
  });
  it("the optimistic desk draws the same order", () => {
    const base = clinic([token(7, "skipped"), ...line]);
    const after = applyOptimistic(base, { type: "requeue", sessionId: "session-1", publicId: token(7, "waiting").publicId, place: "soon" });
    expect(waitingQueue(after.doctors[0]!.session.tokens).map((t) => t.number)).toEqual([10, 11, 12, 7, 13, 14]);
  });
});

describe("public views", () => {
  const state = clinic([
    done(1, 6),
    token(2, "called", { calledAt: at(90) }),
    token(3, "waiting"),
    token(4, "waiting"),
    token(5, "skipped"),
  ]);

  it("TV view has numbers only: no names, phones or patient links", () => {
    const json = JSON.stringify(toPublicState(state));
    expect(json).not.toContain("Patient");
    expect(json).not.toContain("9000000000");
    expect(json).not.toContain("public-id");
    expect(toPublicState(state).doctors[0]).toMatchObject({
      nowServing: 2,
      upNext: [3, 4],
      waiting: 2,
    });
  });

  it("patient view counts people ahead and carries only that patient's name", () => {
    const view = toPatientState(state, token(4, "waiting").publicId);
    expect(view?.ahead).toBe(1);
    expect(view?.nowServing).toBe(2);
    expect(view?.wait).not.toBeNull();
    const json = JSON.stringify(view);
    expect(json).toContain("Patient 4");
    expect(json).not.toContain("Patient 3");
    expect(json).not.toContain("9000000000");
  });

  it("returns null for a token that is not in a current session", () => {
    expect(toPatientState(state, "someone-elses-token-id")).toBeNull();
  });
});

describe("optimistic updates mirror the server rules", () => {
  const base = clinic([
    token(1, "called", { calledAt: at(1) }),
    token(2, "waiting"),
    token(3, "waiting"),
  ]);
  const statuses = (s: StaffState) => s.doctors[0]?.session.tokens.map((t) => t.status);

  it("call next finishes the current consult and calls the next number", () => {
    expect(statuses(applyOptimistic(base, { type: "callNext", sessionId: "session-1" }))).toEqual([
      "done",
      "called",
      "waiting",
    ]);
  });

  it("does not call anyone while the doctor is on a break", () => {
    const onBreak = applyOptimistic(base, { type: "break", sessionId: "session-1", onBreak: true });
    expect(statuses(applyOptimistic(onBreak, { type: "callNext", sessionId: "session-1" }))).toEqual(
      statuses(base),
    );
  });

  it("a repeated issue with the same key draws one row", () => {
    const action = { type: "issue", sessionId: "session-1", key: "k1", name: null, phone: null } as const;
    const twice = applyOptimistic(applyOptimistic(base, action), action);
    expect(twice.doctors[0]?.session.tokens.map((t) => t.number)).toEqual([1, 2, 3, 4]);
  });

  it("skip moves the called patient aside and calls the next", () => {
    const id = token(1, "called").publicId;
    expect(
      statuses(applyOptimistic(base, { type: "skip", sessionId: "session-1", publicId: id })),
    ).toEqual(["skipped", "called", "waiting"]);
  });
});

describe("day summary", () => {
  it("counts outcomes and averages waits", () => {
    const s = summarize([
      token(1, "done", { issuedAt: at(0), calledAt: at(10), doneAt: at(16) }),
      token(2, "done", { issuedAt: at(0), calledAt: at(20), doneAt: at(28) }),
      token(3, "no_show"),
      token(4, "waiting"),
    ]);
    expect(s).toMatchObject({
      issued: 4,
      seen: 2,
      noShow: 1,
      stillWaiting: 1,
      avgWaitMin: 15,
      avgConsultMin: 7,
      longestWaitMin: 20,
    });
  });
});
