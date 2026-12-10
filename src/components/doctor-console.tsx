"use client";

import { useEffect, useState } from "react";
import { useLive } from "@/client/live";
import type { StaffState } from "@/lib/queue-view";
import { ConnectionNote } from "./connection-note";
import { staffUrl } from "./desk-console";
import { QueuePanel } from "./queue-panel";
import { useQueueActions } from "./use-queue-actions";

export function DoctorConsole({ initial }: { initial: StaffState }) {
  const slug = initial.clinic.slug;
  const live = useLive(staffUrl(slug), initial);
  const actions = useQueueActions(slug, live.data, live.publish);
  const state = actions.state;
  const [doctorId, setDoctorId] = useState(initial.doctors[0]?.id ?? "");
  const doctor = state.doctors.find((d) => d.id === doctorId) ?? state.doctors[0];
  const sessionId = doctor?.session.id;
  const sessionStatus = doctor?.session.status;
  const callNext = actions.callNext;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== " " || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && ["BUTTON", "A", "INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      e.preventDefault();
      if (sessionId && sessionStatus === "open") callNext(sessionId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [callNext, sessionId, sessionStatus]);

  if (!doctor) {
    return (
      <p className="rounded-xl border border-dashed border-line p-6 text-mute">
        This clinic has no doctors set up yet.
      </p>
    );
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Which doctor are you?" className="flex flex-wrap gap-2">
          {state.doctors.map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={d.id === doctor.id}
              className={`btn btn-small ${d.id === doctor.id ? "btn-ink" : "btn-soft"}`}
              onClick={() => setDoctorId(d.id)}
            >
              {d.name}, room {d.room}
            </button>
          ))}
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
      <QueuePanel doctor={doctor} actions={actions} caps={{ desk: false, doctor: true }} big />
    </div>
  );
}
