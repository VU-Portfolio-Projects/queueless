"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { tellDeskBackAction } from "@/app/actions";
import { useLive, type LiveStatus } from "@/client/live";
import { audioUnlocked, playChime, unlockAudio } from "@/client/sound";
import { useStrings } from "@/client/lang";
import type { Strings } from "@/i18n/en";
import type { PatientState } from "@/lib/queue-view";
import { ConnectionNote } from "./connection-note";
import { LanguageToggle } from "./language-toggle";

type Tone = "wait" | "go" | "hold" | "mute";
type Message = { tone: Tone; text: string; key: string };

function messageFor(s: PatientState, t: Strings): Message {
  const room = s.doctor.room;
  if (s.expired) return { tone: "mute", text: t.expired, key: "expired" };
  switch (s.token.status) {
    case "called":
      return { tone: "go", text: t.yourTurn(room), key: "turn" };
    case "in_consult":
      return { tone: "go", text: t.inConsult, key: "consult" };
    case "done":
      return { tone: "mute", text: t.done, key: "done" };
    case "no_show":
      return { tone: "mute", text: t.noShow, key: "noshow" };
    case "skipped":
      return s.token.backRequested
        ? { tone: "hold", text: t.deskTold, key: "told" }
        : { tone: "hold", text: t.skipped, key: "skipped" };
    case "waiting":
      if (s.sessionStatus === "closed") return { tone: "mute", text: t.closed, key: "closed" };
      if (s.ahead === 0) return { tone: "go", text: t.youAreNext, key: "next" };
      return { tone: "wait", text: t.peopleAhead(s.ahead), key: "ahead" };
  }
}

const TONE_CLASS: Record<Tone, string> = {
  wait: "text-[#1b1f27]",
  go: "text-[#1d7a46]",
  hold: "text-[#7a5400]",
  mute: "text-[#5c626e]",
};

/**
 * One patient's page, in English unless this device chose Telugu. Shows only this
 * token: the server never sends another patient's name or phone here.
 */
export function PatientView({
  state,
  status,
  onTellDesk,
  telling = false,
  error = null,
}: {
  state: PatientState;
  status?: LiveStatus;
  onTellDesk: () => void;
  telling?: boolean;
  error?: string | null;
}) {
  const { lang, t } = useStrings();
  const message = messageFor(state, t);
  const [soundOn, setSoundOn] = useState(false);
  const lastKey = useRef<string | null>(null);

  // "You're next" and "your turn": buzz, and chime if sound was switched on.
  useEffect(() => {
    const was = lastKey.current;
    lastKey.current = message.key;
    if (was === null || was === message.key) return;
    if (message.key === "next" || message.key === "turn") {
      try {
        navigator.vibrate?.([220, 120, 220]);
      } catch {
        // Not allowed without a tap on some phones.
      }
      if (audioUnlocked()) playChime();
    }
  }, [message.key]);

  const waiting = state.token.status === "waiting" && !state.expired && state.sessionStatus !== "closed";
  const onBreak = waiting && state.sessionStatus === "break";

  return (
    <div lang={lang} className={`mx-auto grid w-full max-w-sm gap-4 ${lang === "te" ? "te" : ""}`} data-lang={lang}>
      <LanguageToggle className="justify-self-end" />
      <div className="slip-shadow">
        <div className="slip">
          <p className="muted text-sm font-semibold">{state.clinic.name}</p>
          <p className="muted mt-3 text-sm">
            {t.yourToken}
          </p>
          <p className="num text-[5.5rem] text-[#d4372b]" data-testid="patient-number">
            {state.token.number}
          </p>
          <p className="muted text-sm">
            {state.doctor.name}, {t.room(state.doctor.room)}
            {state.token.name ? `, ${state.token.name}` : ""}
          </p>
          <div className="slip-tear" />
          <div aria-live="polite" data-testid="patient-status" data-state={message.key}>
            <p className={`text-xl font-bold ${TONE_CLASS[message.tone]}`}>{message.text}</p>
            {waiting && state.wait && !onBreak && state.ahead > 0 && (
              <p className="muted mt-2" data-testid="patient-wait">
                {t.waitRange(state.wait.min, state.wait.max)}
              </p>
            )}
            {onBreak && (
              <p className="mt-2 rounded-lg bg-[#fff1cf] p-2 text-sm font-semibold text-[#7a5400]">
                {t.onBreak}
              </p>
            )}
          </div>
          {message.key === "skipped" && (
            <button
              type="button"
              className="btn btn-red btn-big mt-4 w-full flex-col gap-0"
              onClick={onTellDesk}
              disabled={telling}
              data-testid="tell-desk"
            >
              {t.tellDesk}
            </button>
          )}
          {error && (
            <p role="alert" className="mt-2 text-sm font-semibold text-[#c22f24]">
              {error}
            </p>
          )}
        </div>
      </div>

      {waiting && state.nowServing !== null && (
        <p className="flex items-baseline justify-between gap-3 rounded-xl border border-line px-4 py-3">
          <span>
            <span className="text-sm">{t.nowServing}</span>
          </span>
          <span className="num text-4xl" data-testid="patient-now">
            {state.nowServing}
          </span>
        </p>
      )}

      {waiting && (
        <button
          type="button"
          className="btn btn-soft flex-col gap-0"
          aria-pressed={soundOn}
          onClick={() => {
            const ok = unlockAudio();
            setSoundOn(ok);
            if (ok) window.setTimeout(playChime, 60);
          }}
        >
          {soundOn ? t.soundIsOn : t.soundOn}
        </button>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-mute">
        <p>
          {t.updatesItself}
        </p>
        {status && <ConnectionNote status={status} lang={lang} />}
      </div>
    </div>
  );
}

export function LivePatient({ initial }: { initial: PatientState }) {
  const live = useLive(`/api/tokens/${initial.token.publicId}`, initial);
  const [telling, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { publish } = live;

  const tellDesk = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await tellDeskBackAction(initial.token.publicId);
        if (res.ok) publish(res.data);
        else setError(res.error);
      } catch {
        setError("Could not reach the clinic. Check your connection and try again.");
      }
    });
  };

  return (
    <PatientView
      state={live.data}
      status={live.status}
      onTellDesk={tellDesk}
      telling={telling}
      error={error}
    />
  );
}
