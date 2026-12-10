"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { tellDeskBackAction } from "@/app/actions";
import { useLive, type LiveStatus } from "@/client/live";
import { audioUnlocked, playChime, unlockAudio } from "@/client/sound";
import { en } from "@/i18n/en";
import { te } from "@/i18n/te";
import type { PatientState } from "@/lib/queue-view";
import { ConnectionNote } from "./connection-note";

type Tone = "wait" | "go" | "hold" | "mute";
type Message = { tone: Tone; te: string; en: string; key: string };

function messageFor(s: PatientState): Message {
  const room = s.doctor.room;
  if (s.expired) return { tone: "mute", te: te.expired, en: en.expired, key: "expired" };
  switch (s.token.status) {
    case "called":
      return { tone: "go", te: te.yourTurn(room), en: en.yourTurn(room), key: "turn" };
    case "in_consult":
      return { tone: "go", te: te.inConsult, en: en.inConsult, key: "consult" };
    case "done":
      return { tone: "mute", te: te.done, en: en.done, key: "done" };
    case "no_show":
      return { tone: "mute", te: te.noShow, en: en.noShow, key: "noshow" };
    case "skipped":
      return s.token.backRequested
        ? { tone: "hold", te: te.deskTold, en: en.deskTold, key: "told" }
        : { tone: "hold", te: te.skipped, en: en.skipped, key: "skipped" };
    case "waiting":
      if (s.sessionStatus === "closed") {
        return { tone: "mute", te: te.closed, en: en.closed, key: "closed" };
      }
      if (s.ahead === 0) {
        return { tone: "go", te: te.youAreNext, en: en.youAreNext, key: "next" };
      }
      return {
        tone: "wait",
        te: te.peopleAhead(s.ahead),
        en: en.peopleAhead(s.ahead),
        key: "ahead",
      };
  }
}

const TONE_CLASS: Record<Tone, string> = {
  wait: "text-[#1b1f27]",
  go: "text-[#1d7a46]",
  hold: "text-[#7a5400]",
  mute: "text-[#5c626e]",
};

/**
 * One patient's page, in Telugu with English underneath. Shows only this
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
  const message = messageFor(state);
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
    <div className="mx-auto grid w-full max-w-sm gap-4">
      <div className="slip-shadow">
        <div className="slip">
          <p className="muted text-sm font-semibold">{state.clinic.name}</p>
          <p className="muted mt-3 text-sm">
            <span className="te">{te.yourToken}</span> / {en.yourToken}
          </p>
          <p className="num text-[5.5rem] text-[#d4372b]" data-testid="patient-number">
            {state.token.number}
          </p>
          <p className="muted text-sm">
            {state.doctor.name}, <span className="te">{te.room(state.doctor.room)}</span> /{" "}
            {en.room(state.doctor.room)}
            {state.token.name ? `, ${state.token.name}` : ""}
          </p>
          <div className="slip-tear" />
          <div aria-live="polite" data-testid="patient-status" data-state={message.key}>
            <p className={`te text-xl font-bold ${TONE_CLASS[message.tone]}`}>{message.te}</p>
            <p className={`font-bold ${TONE_CLASS[message.tone]}`}>{message.en}</p>
            {waiting && state.wait && !onBreak && state.ahead > 0 && (
              <p className="muted mt-2" data-testid="patient-wait">
                <span className="te block">{te.waitRange(state.wait.min, state.wait.max)}</span>
                {en.waitRange(state.wait.min, state.wait.max)}
              </p>
            )}
            {onBreak && (
              <p className="mt-2 rounded-lg bg-[#fff1cf] p-2 text-sm font-semibold text-[#7a5400]">
                <span className="te block">{te.onBreak}</span>
                {en.onBreak}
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
              <span className="te">{te.tellDesk}</span>
              <span className="text-sm font-semibold">{en.tellDesk}</span>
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
            <span className="te block text-sm">{te.nowServing}</span>
            <span className="text-sm text-mute">{en.nowServing}</span>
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
          <span className="te">{soundOn ? te.soundIsOn : te.soundOn}</span>
          <span className="text-sm font-semibold text-mute">{soundOn ? en.soundIsOn : en.soundOn}</span>
        </button>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-mute">
        <p>
          <span className="te block">{te.updatesItself}</span>
          {en.updatesItself}
        </p>
        {status && <ConnectionNote status={status} telugu />}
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
