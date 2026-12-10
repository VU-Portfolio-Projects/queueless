"use client";

// Sounds are generated with WebAudio, so there are no audio files to load.
// Browsers only allow audio after a tap, so screens call unlockAudio() from a
// button ("Start display", "Alert me with sound").

let ctx: AudioContext | null = null;

export function unlockAudio(): boolean {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    ctx ??= new Ctor();
    void ctx.resume();
    return true;
  } catch {
    return false;
  }
}

export function audioUnlocked(): boolean {
  return ctx !== null && ctx.state === "running";
}

/** A two-note "ding-dong", about a second long. */
export function playChime(): void {
  if (!ctx || ctx.state !== "running") return;
  const now = ctx.currentTime;
  for (const [i, freq] of [880, 659.25].entries()) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = now + i * 0.32;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.8);
  }
}

export function teluguVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  return (
    window.speechSynthesis
      .getVoices()
      .find((v) => v.lang.toLowerCase().startsWith("te")) ?? null
  );
}

/**
 * Chime first, then the Telugu call-out if this device has a Telugu voice.
 * Without one the chime is the whole announcement; reading Telugu text with
 * another language's voice produces noise, so we don't.
 */
export function announce(text: string): void {
  playChime();
  const voice = teluguVoice();
  if (!voice) return;
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.9;
    window.setTimeout(() => {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    }, 900);
  } catch {
    // Speech is a bonus; the chime already played.
  }
}
