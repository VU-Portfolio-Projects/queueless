"use client";

import { useEffect, useRef, useState } from "react";
import { useLive } from "@/client/live";
import { waitingQueue, type StaffState } from "@/lib/queue-view";
import { ConnectionNote } from "./connection-note";
import { QueuePanel } from "./queue-panel";
import { SlipCard } from "./slip-card";
import { useQueueActions, type IssuedSlip } from "./use-queue-actions";

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

export function staffUrl(slug: string): string {
  return `/api/clinics/${slug}/state?view=staff`;
}

export function DeskConsole({
  initial,
  onIssued,
}: {
  initial: StaffState;
  /** The /demo page uses this to point its patient pane at the new token. */
  onIssued?: (slip: IssuedSlip) => void;
}) {
  const slug = initial.clinic.slug;
  const live = useLive(staffUrl(slug), initial);
  const actions = useQueueActions(slug, live.data, live.publish);
  const state = actions.state;

  const [doctorId, setDoctorId] = useState(initial.doctors[0]?.id ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [slip, setSlip] = useState<IssuedSlip | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const doctor = state.doctors.find((d) => d.id === doctorId) ?? state.doctors[0];
  const sessionId = doctor?.session.id;
  const sessionStatus = doctor?.session.status;
  const callNext = actions.callNext;

  // Desk keys: N starts a new token, Space calls the next patient.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        nameRef.current?.focus();
      } else if (e.key === " ") {
        // Let Space press a focused button or link as usual.
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === "BUTTON" || el.tagName === "A")) return;
        e.preventDefault();
        if (sessionId && sessionStatus === "open") callNext(sessionId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [callNext, sessionId, sessionStatus]);

  if (!doctor) {
    return (
      <p className="rounded-xl border border-dashed border-line p-6 text-mute">
        This clinic has no doctors set up yet, so there is no queue to run.
      </p>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    actions.issue(
      { sessionId: doctor.session.id, name: doctor.name, room: doctor.room },
      { name, phone },
      (issued) => {
        setSlip(issued);
        setName("");
        setPhone("");
        onIssued?.(issued);
      },
    );
  };

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Doctor" className="flex flex-wrap gap-2">
          {state.doctors.map((d) => {
            const selected = d.id === doctor.id;
            return (
              <button
                key={d.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`btn btn-small ${selected ? "btn-ink" : "btn-soft"}`}
                onClick={() => setDoctorId(d.id)}
              >
                {d.name}, room {d.room}
                <span className="num text-sm opacity-80">
                  {d.session.status === "closed" ? "closed" : waitingQueue(d.session.tokens).length}
                </span>
              </button>
            );
          })}
        </div>
        <ConnectionNote status={live.status} />
      </div>

      {actions.error && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-xl bg-red-wash p-3 text-red-text">
          <p className="font-semibold">{actions.error}</p>
          <button type="button" className="btn btn-soft btn-small" onClick={actions.clearError}>
            Dismiss
          </button>
        </div>
      )}

      {doctor.session.status !== "closed" && (
        <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-line p-4" aria-label="New token">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg">
              New token for {doctor.name} <kbd className="max-sm:hidden">N</kbd>
            </h2>
            <span className="text-sm text-mute">Name and phone are optional</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">
              Patient name
              <input
                ref={nameRef}
                className="field"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                autoComplete="off"
                placeholder="Optional"
                name="name"
              />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Phone
              <input
                className="field"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                maxLength={15}
                inputMode="tel"
                autoComplete="off"
                placeholder="Optional"
                pattern="[0-9+ \-]{6,15}"
                title="6 to 15 digits"
                name="phone"
              />
            </label>
          </div>
          <button type="submit" className="btn btn-red btn-big" data-testid="issue-token">
            Issue token
          </button>
        </form>
      )}

      {slip && <SlipCard slip={slip} clinicName={state.clinic.name} onDismiss={() => setSlip(null)} />}

      <QueuePanel doctor={doctor} actions={actions} caps={{ desk: true, doctor: false }} />
    </div>
  );
}
