"use client";

import { useState } from "react";
import { clockTime } from "@/lib/format";
import {
  currentToken,
  FEW_PLACES,
  rollingConsultMinutes,
  summarize,
  waitingQueue,
  type StaffDoctor,
  type StaffToken,
} from "@/lib/queue-view";
import type { QueueActions } from "./use-queue-actions";

export type Caps = {
  /** Doctor-only: mark the patient as in the room, take a break. */
  doctor: boolean;
  /** Desk-only: close the day and start a new session. */
  desk: boolean;
};

function StatusPill({ status }: { status: StaffDoctor["session"]["status"] }) {
  if (status === "open") return <span className="pill pill-go">Open</span>;
  if (status === "break") return <span className="pill pill-hold">On a break</span>;
  return <span className="pill pill-mute">Closed</span>;
}

function TokenName({ token }: { token: StaffToken }) {
  return token.name ? (
    <span className="truncate font-semibold">{token.name}</span>
  ) : (
    <span className="truncate text-mute">No name given</span>
  );
}

function Summary({ doctor }: { doctor: StaffDoctor }) {
  const s = summarize(doctor.session.tokens);
  const rows: [string, string][] = [
    ["Tokens issued", String(s.issued)],
    ["Patients seen", String(s.seen)],
    ["No-shows", String(s.noShow)],
    ["Skipped, never returned", String(s.skipped)],
    ["Left waiting at close", String(s.stillWaiting)],
    ["Average wait", s.avgWaitMin === null ? "No data" : `${s.avgWaitMin} min`],
    ["Longest wait", s.longestWaitMin === null ? "No data" : `${s.longestWaitMin} min`],
    ["Average consult", s.avgConsultMin === null ? "No data" : `${s.avgConsultMin} min`],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4" data-testid="day-summary">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-mute">{label}</dt>
          <dd className="num text-2xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function QueuePanel({
  doctor,
  actions,
  caps,
  big = false,
}: {
  doctor: StaffDoctor;
  actions: QueueActions;
  caps: Caps;
  big?: boolean;
}) {
  const [confirmClose, setConfirmClose] = useState(false);
  const { session } = doctor;
  const sid = session.id;
  const current = currentToken(session.tokens);
  const waiting = waitingQueue(session.tokens);
  const skipped = session.tokens.filter((t) => t.status === "skipped");
  const doneCount = session.tokens.filter((t) => t.status === "done").length;
  const avg = Math.round(rollingConsultMinutes(session.tokens));

  if (session.status === "closed") {
    return (
      <section aria-label={`${doctor.name}, day summary`} className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl">Day closed for {doctor.name}</h2>
          <StatusPill status="closed" />
        </div>
        <Summary doctor={doctor} />
        {caps.desk ? (
          <div>
            <button type="button" className="btn btn-ink" onClick={() => actions.startNew(sid)}>
              Start a new session
            </button>
            <p className="mt-2 text-sm text-mute">Numbering starts again from 1.</p>
          </div>
        ) : (
          <p className="text-sm text-mute">The front desk can start a new session.</p>
        )}
      </section>
    );
  }

  return (
    <section aria-label={`Queue for ${doctor.name}`} className="grid gap-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusPill status={session.status} />
        <span className="text-sm text-mute">
          {waiting.length} waiting, {doneCount} seen, consults averaging {avg} min
        </span>
      </div>

      {/* With the doctor now */}
      <div className="rounded-2xl border border-line bg-wash p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-mute">
              {current?.status === "in_consult" ? "With the doctor" : "Called to room " + doctor.room}
            </p>
            {current ? (
              <div className="flex items-baseline gap-3">
                <span
                  className={`num text-red-text ${big ? "text-8xl sm:text-9xl" : "text-6xl"}`}
                  data-testid="current-number"
                >
                  {current.number}
                </span>
                <TokenName token={current} />
              </div>
            ) : (
              <p className={`font-bold ${big ? "py-6 text-3xl" : "py-3 text-xl"}`} data-testid="current-number">
                {waiting.length ? "Nobody called yet" : "Queue is empty"}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {caps.doctor && current?.status === "called" && (
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => actions.startConsult(sid, current.publicId)}
              >
                Patient is in
              </button>
            )}
            {current?.status === "called" && (
              <>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => actions.skip(sid, current.publicId)}
                >
                  Skip
                </button>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() => actions.noShow(sid, current.publicId)}
                >
                  No-show
                </button>
              </>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={`btn btn-red ${big ? "btn-big" : ""} grow sm:grow-0`}
            disabled={session.status === "break" || (!current && waiting.length === 0)}
            onClick={() => actions.callNext(sid)}
            data-testid="call-next"
          >
            {waiting.length === 0 && current ? "Finish this consult" : "Call next"}
            <kbd className="max-sm:hidden">Space</kbd>
          </button>
          {caps.doctor && (
            <button
              type="button"
              className={`btn btn-soft ${big ? "btn-big" : ""}`}
              aria-pressed={session.status === "break"}
              onClick={() => actions.setBreak(sid, session.status !== "break")}
            >
              {session.status === "break" ? "End break" : "Take a break"}
            </button>
          )}
          {session.status === "break" && (
            <p className="text-sm text-hold" role="status">
              On a break since {session.breakStartedAt ? clockTime(session.breakStartedAt) : "now"}.
              Patients see their wait as paused.
            </p>
          )}
        </div>
      </div>

      {/* Waiting */}
      <div>
        <h3 className="mb-2 text-base">Waiting</h3>
        {waiting.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-4 text-mute">
            Nobody is waiting.{caps.desk ? " Issue a token and it will show here." : ""}
          </p>
        ) : (
          <ol className="divide-y divide-line rounded-xl border border-line" data-testid="waiting-list">
            {waiting.map((t, i) => (
              <li
                key={t.publicId}
                className={`flex items-center gap-3 px-3 py-2 ${t.pending ? "opacity-60" : ""}`}
              >
                <span className="num w-12 shrink-0 text-2xl">{t.number}</span>
                <span className="flex grow flex-col overflow-hidden leading-tight">
                  <TokenName token={t} />
                  <span className="text-sm text-mute">
                    {t.pending
                      ? "Issuing"
                      : `${i === 0 ? "Next. " : ""}Issued ${clockTime(t.issuedAt)}${t.requeuedAt ? ", back in line" : ""}`}
                  </span>
                </span>
                {!t.pending && (
                  <button
                    type="button"
                    className="btn btn-soft btn-small"
                    onClick={() => actions.noShow(sid, t.publicId)}
                    aria-label={`Mark token ${t.number} as no-show`}
                  >
                    No-show
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      {skipped.length > 0 && (
        <div>
          <h3 className="mb-2 text-base">Skipped</h3>
          <ul className="divide-y divide-line rounded-xl border border-line" data-testid="skipped-list">
            {skipped.map((t) => (
              <li key={t.publicId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                <span className="num w-12 shrink-0 text-2xl">{t.number}</span>
                <span className="flex grow flex-col overflow-hidden leading-tight">
                  <TokenName token={t} />
                  {t.backRequested ? (
                    <span className="pill pill-go self-start">Says they&apos;re back</span>
                  ) : (
                    <span className="text-sm text-mute">Missed their call</span>
                  )}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span
                    role="group"
                    aria-label={`Put token ${t.number} back in line`}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="text-sm text-mute">Put back:</span>
                    <button
                      type="button"
                      className="btn btn-ink btn-small"
                      onClick={() => actions.requeue(sid, t.publicId, "front")}
                      aria-label={`Put token ${t.number} at the front of the line`}
                    >
                      Front
                    </button>
                    <button
                      type="button"
                      className="btn btn-ink btn-small"
                      onClick={() => actions.requeue(sid, t.publicId, "soon")}
                      aria-label={`Put token ${t.number} after the next ${FEW_PLACES} waiting`}
                    >
                      After {FEW_PLACES}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ink btn-small"
                      onClick={() => actions.requeue(sid, t.publicId, "back")}
                      aria-label={`Put token ${t.number} at the end of the line`}
                    >
                      End
                    </button>
                  </span>
                  <button
                    type="button"
                    className="btn btn-soft btn-small"
                    onClick={() => actions.noShow(sid, t.publicId)}
                    aria-label={`Mark token ${t.number} as no-show`}
                  >
                    No-show
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {caps.desk && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {confirmClose ? (
            <>
              <span className="text-sm">
                Close {doctor.name}&apos;s day? {waiting.length} still waiting.
              </span>
              <button
                type="button"
                className="btn btn-red btn-small"
                onClick={() => {
                  setConfirmClose(false);
                  actions.close(sid);
                }}
              >
                Yes, close the day
              </button>
              <button type="button" className="btn btn-soft btn-small" onClick={() => setConfirmClose(false)}>
                Keep it open
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-soft btn-small" onClick={() => setConfirmClose(true)}>
              Close the day
            </button>
          )}
        </div>
      )}
    </section>
  );
}
