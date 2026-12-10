"use client";

import { useEffect, useRef, useState } from "react";
import { useLive } from "@/client/live";
import { announce, teluguVoice, unlockAudio } from "@/client/sound";
import { useStrings } from "@/client/lang";
import type { Strings } from "@/i18n/en";
import type { PublicDoctor, PublicState } from "@/lib/queue-view";
import { ConnectionNote } from "./connection-note";
import { LanguageToggle } from "./language-toggle";

function DoctorColumn({ doctor, compact, t }: { doctor: PublicDoctor; compact: boolean; t: Strings }) {
  const closed = doctor.status === "closed";
  return (
    <section
      aria-label={`${doctor.name}, room ${doctor.room}`}
      className="@container flex flex-col rounded-2xl border border-tv-line bg-tv-panel p-[clamp(0.75rem,2.5vw,2rem)]"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-[clamp(1rem,5cqw,2.25rem)] text-tv-ink">{doctor.name}</h2>
        <p className="text-[clamp(1rem,5cqw,2.25rem)] font-bold text-tv-mute">
          {t.room(doctor.room)}
        </p>
      </header>

      <p className="mt-[3cqw] text-[clamp(0.875rem,3.6cqw,1.75rem)] font-semibold text-tv-mute">
        {t.tvNowServing}
      </p>
      <div className="overflow-hidden" aria-live="polite" aria-atomic>
        {closed ? (
          <p className="py-[6cqw] text-[clamp(1.5rem,9cqw,4.5rem)] font-extrabold text-tv-mute">
            {t.tvClosed}
          </p>
        ) : (
          <p
            key={doctor.nowServing ?? "none"}
            className={`num roll text-led ${compact ? "text-[clamp(4rem,38cqw,9rem)]" : "text-[clamp(5rem,44cqw,22rem)]"}`}
            data-testid="tv-now"
          >
            {doctor.nowServing ?? <span className="text-tv-mute">&ndash;&ndash;</span>}
          </p>
        )}
      </div>

      {doctor.status === "break" && (
        <p
          role="status"
          className="mt-[2cqw] rounded-xl bg-[#3a2f0f] px-[3cqw] py-[2cqw] text-[clamp(1rem,4.4cqw,2rem)] font-bold text-[#ffd76a]"
        >
          {t.tvOnBreak}
        </p>
      )}

      {!closed && (
        <div className="mt-auto pt-[4cqw]">
          <p className="text-[clamp(0.875rem,3.6cqw,1.75rem)] font-semibold text-tv-mute">
            {t.tvUpNext}
          </p>
          {doctor.upNext.length ? (
            <ol className="flex flex-wrap gap-x-[5cqw] gap-y-1" data-testid="tv-next">
              {doctor.upNext.map((n) => (
                <li key={n} className="num text-[clamp(1.5rem,10cqw,5rem)] text-tv-ink">
                  {n}
                </li>
              ))}
              {doctor.waiting > doctor.upNext.length && (
                <li className="self-end pb-[1cqw] text-[clamp(0.875rem,3.6cqw,1.75rem)] font-bold text-tv-mute">
                  +{doctor.waiting - doctor.upNext.length}
                </li>
              )}
            </ol>
          ) : (
            <p className="text-[clamp(1rem,5cqw,2.25rem)] font-bold text-tv-mute" data-testid="tv-next">
              {t.tvNobody}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * The waiting-room board, in English unless this device chose Telugu. Plays
 * the chime and a spoken call-out in that language when a doctor's "now
 * serving" number changes, once sound has been switched on by a tap.
 */
export function DisplayBoard({
  state,
  soundOn,
  compact = false,
}: {
  state: PublicState;
  soundOn: boolean;
  compact?: boolean;
}) {
  const { lang, t } = useStrings();
  const previous = useRef<Map<string, number | null> | null>(null);
  useEffect(() => {
    const seen = previous.current;
    const next = new Map(state.doctors.map((d) => [d.id, d.nowServing]));
    previous.current = next;
    if (!seen || !soundOn) return;
    for (const d of state.doctors) {
      if (d.nowServing !== null && seen.has(d.id) && seen.get(d.id) !== d.nowServing) {
        announce(t.callOut(d.nowServing, d.room), lang);
        break; // One announcement at a time.
      }
    }
  }, [state, soundOn, t, lang]);

  if (state.doctors.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-tv-line p-8 text-center text-xl text-tv-mute">
        No doctors are set up for this clinic yet.
      </p>
    );
  }
  return (
    <div
      lang={lang}
      data-lang={lang}
      className={`grid flex-1 gap-[clamp(0.5rem,1.5vw,1.5rem)] ${
        compact || state.doctors.length === 1 ? "" : "landscape:md:grid-cols-2"
      } ${lang === "te" ? "te" : ""}`}
    >
      {state.doctors.map((d) => (
        <DoctorColumn key={d.id} doctor={d} compact={compact} t={t} />
      ))}
    </div>
  );
}

function Clock() {
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => {
    const tick = () =>
      setTime(
        new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(new Date()),
      );
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, []);
  return <span className="num text-[clamp(1rem,2.4vw,2rem)] text-tv-mute">{time ?? ""}</span>;
}

/** The full-screen TV page: live data, "Start display" tap, wake lock. */
export function LiveDisplay({ initial }: { initial: PublicState }) {
  const live = useLive(`/api/clinics/${initial.clinic.slug}/state`, initial);
  const { lang, t } = useStrings();
  const [started, setStarted] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [hasVoice, setHasVoice] = useState<boolean | null>(null);

  // Keep the screen awake once started; browsers drop the lock when the tab hides.
  useEffect(() => {
    if (!started || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (document.visibilityState !== "visible") return;
        lock = await navigator.wakeLock.request("screen");
        if (cancelled) void lock.release();
      } catch {
        // Battery saver or an unsupported browser: the display still works.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [started]);

  const start = (withSound: boolean) => {
    if (withSound) {
      setSoundOn(unlockAudio());
      setHasVoice(teluguVoice() !== null);
      // Voices load late in some browsers; check again when they arrive.
      window.speechSynthesis?.addEventListener?.(
        "voiceschanged",
        () => setHasVoice(teluguVoice() !== null),
        { once: true },
      );
    }
    setStarted(true);
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <div className="tv flex min-h-dvh flex-col gap-[clamp(0.5rem,1.5vw,1.5rem)] bg-tv p-[clamp(0.75rem,2vw,2rem)] text-tv-ink">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h1 className="text-[clamp(1.25rem,3vw,2.5rem)]">{live.data.clinic.name}</h1>
        <div className="flex items-center gap-4">
          {live.status.failing && <ConnectionNote status={live.status} lang={lang} />}
          <LanguageToggle dark />
          <Clock />
        </div>
      </header>

      <main id="main" className="flex flex-1 flex-col">
        <DisplayBoard state={live.data} soundOn={soundOn} />
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-[clamp(0.8rem,1.5vw,1.25rem)] text-tv-mute">
        <p lang={lang} className={lang === "te" ? "te" : ""}>
          {t.scanSlip}
        </p>
        {started && soundOn && lang === "te" && hasVoice === false && (
          <p>No Telugu voice on this device, so calls play a chime only.</p>
        )}
      </footer>

      {!started && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="start-title"
          className="fixed inset-0 z-10 grid place-items-center bg-black/70 p-4"
        >
          <div className="grid w-full max-w-md gap-4 rounded-2xl border border-tv-line bg-tv-panel p-6 text-center">
            <h2 id="start-title" className="text-2xl">
              Waiting-room display
            </h2>
            <p className="text-tv-mute">
              Starting goes full screen, keeps the screen awake, and plays a chime with a spoken
              call-out each time a token is called. The call-out is in English, or in Telugu when
              the display is set to తెలుగు.
            </p>
            <button type="button" className="btn btn-red btn-big on-red" autoFocus onClick={() => start(true)}>
              Start display
            </button>
            <button
              type="button"
              className="btn btn-small border-tv-line bg-transparent text-tv-ink"
              onClick={() => start(false)}
            >
              Start without sound
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

