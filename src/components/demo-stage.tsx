"use client";

import { useState, useTransition } from "react";
import { tellDeskBackAction } from "@/app/actions";
import { refreshNow, useLive } from "@/client/live";
import { unlockAudio } from "@/client/sound";
import {
  toPatientState,
  toPublicState,
  waitingQueue,
  type StaffState,
} from "@/lib/queue-view";
import { DeskConsole, staffUrl } from "./desk-console";
import { DisplayBoard } from "./display-board";
import { LanguageToggle } from "./language-toggle";
import { PatientView } from "./patient-view";

function Pane({
  title,
  note,
  href,
  linkLabel,
  dark = false,
  children,
}: {
  title: string;
  note: string;
  href: string;
  linkLabel: string;
  dark?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={`flex flex-col rounded-2xl border ${
        dark ? "tv border-tv-line bg-tv text-tv-ink" : "border-line bg-paper"
      }`}
    >
      <header
        className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-3 ${
          dark ? "border-tv-line" : "border-line"
        }`}
      >
        <div>
          <h2 className="text-lg">{title}</h2>
          <p className={`text-sm ${dark ? "text-tv-mute" : "text-mute"}`}>{note}</p>
        </div>
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className={`text-sm font-bold underline underline-offset-4 ${dark ? "text-tv-ink" : "text-ink"}`}
        >
          {linkLabel}
        </a>
      </header>
      <div className="flex flex-1 flex-col p-4">{children}</div>
    </section>
  );
}

/**
 * Desk, TV and patient phone side by side. All three read one copy of the
 * clinic's queue, so a press on the desk shows on the other two at once. The
 * same components run the real /c/.../desk, /c/.../display and /t/... pages.
 */
export function DemoStage({ initial }: { initial: StaffState }) {
  const slug = initial.clinic.slug;
  const url = staffUrl(slug);
  const live = useLive(url, initial);
  const [followId, setFollowId] = useState<string | null>(() => {
    const first = initial.doctors[0];
    return first ? (waitingQueue(first.session.tokens).at(-1)?.publicId ?? null) : null;
  });
  const [soundOn, setSoundOn] = useState(false);
  const [telling, startTransition] = useTransition();
  const [tellError, setTellError] = useState<string | null>(null);

  const patient = followId ? toPatientState(live.data, followId) : null;

  const tellDesk = () => {
    if (!followId) return;
    setTellError(null);
    startTransition(async () => {
      try {
        const res = await tellDeskBackAction(followId);
        if (!res.ok) setTellError(res.error);
        refreshNow(url);
      } catch {
        setTellError("Could not reach the clinic. Try again.");
      }
    });
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.2fr)_minmax(0,0.9fr)]">
      <Pane
        title="Front desk"
        note="The receptionist's screen"
        href={`/c/${slug}/desk`}
        linkLabel="Open desk"
      >
        <DeskConsole initial={initial} onIssued={(slip) => setFollowId(slip.publicId)} />
      </Pane>

      <Pane
        title="Waiting-room TV"
        note="What the room sees"
        href={`/c/${slug}/display`}
        linkLabel="Open TV"
        dark
      >
        <DisplayBoard state={toPublicState(live.data)} soundOn={soundOn} compact />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-small border-tv-line bg-tv-panel text-tv-ink"
            aria-pressed={soundOn}
            onClick={() => setSoundOn(soundOn ? false : unlockAudio())}
          >
            {soundOn ? "Call-out sound is on" : "Turn on call-out sound"}
          </button>
          <LanguageToggle dark />
        </div>
      </Pane>

      <Pane
        title="Patient's phone"
        note={patient ? `Following token ${patient.token.number}` : "Issue a token to follow it"}
        href={followId ? `/t/${followId}` : "/demo"}
        linkLabel="Open page"
      >
        <div className="rounded-[1.75rem] border-[6px] border-ink bg-wash p-3" data-testid="demo-phone">
          {patient ? (
            <PatientView
              state={patient}
              status={live.status}
              onTellDesk={tellDesk}
              telling={telling}
              error={tellError}
            />
          ) : (
            <p className="p-6 text-center text-mute">
              No token to follow yet. Press Issue token on the desk and its live page shows here.
            </p>
          )}
        </div>
      </Pane>
    </div>
  );
}
