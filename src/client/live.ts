"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

// Live data without websockets: each screen polls a small JSON endpoint with
// the version it already holds (about every 2 seconds while the tab is
// visible), and a BroadcastChannel ping makes other tabs in the same browser
// refetch immediately instead of waiting for their next poll.
//
// The store below lives in the browser only. On the server every render uses
// the `initial` value it was given, so nothing is shared between requests.

type Versioned = { version: number; date: string };

export type LiveStatus = {
  /** True after a poll has failed and until one succeeds again. */
  failing: boolean;
  /** Clock time of the last successful poll (ms). */
  lastOk: number;
};

type Snapshot<T> = { data: T; status: LiveStatus };

type Entry = {
  snapshot: Snapshot<Versioned>;
  listeners: Set<() => void>;
  users: number;
  timer: ReturnType<typeof setTimeout> | null;
  inFlight: boolean;
  stop: (() => void) | null;
};

const POLL_MS = 2000;
const RETRY_MS = 3000;
const TIMEOUT_MS = 6000;
const CHANNEL = "queueless-live";

const entries = new Map<string, Entry>();

function emit(entry: Entry) {
  for (const l of entry.listeners) l();
}

function isNewer(a: Versioned, b: Versioned): boolean {
  return a.date > b.date || (a.date === b.date && a.version > b.version);
}

function accept(entry: Entry, data: Versioned) {
  const current = entry.snapshot.data;
  // Polls and action results can arrive out of order; never go backwards.
  if (isNewer(current, data)) return;
  entry.snapshot = { data, status: { failing: false, lastOk: Date.now() } };
}

async function poll(url: string, entry: Entry) {
  if (entry.inFlight) return;
  entry.inFlight = true;
  const { version, date } = entry.snapshot.data;
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const sep = url.includes("?") ? "&" : "?";
    const res = await fetch(`${url}${sep}v=${version}&d=${date}`, {
      signal: ctrl.signal,
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as Versioned & { unchanged?: boolean };
    if (body.unchanged) {
      const was = entry.snapshot;
      if (was.status.failing) {
        entry.snapshot = { data: was.data, status: { failing: false, lastOk: Date.now() } };
        emit(entry);
      } else {
        // A quiet success changes nothing on screen, so don't re-render.
        was.status.lastOk = Date.now();
      }
    } else {
      accept(entry, body);
      emit(entry);
    }
  } catch {
    if (!entry.snapshot.status.failing) {
      entry.snapshot = {
        data: entry.snapshot.data,
        status: { failing: true, lastOk: entry.snapshot.status.lastOk },
      };
      emit(entry);
    }
  } finally {
    clearTimeout(timeout);
    entry.inFlight = false;
  }
}

function start(url: string, entry: Entry) {
  let stopped = false;
  const loop = async () => {
    if (stopped) return;
    if (!document.hidden) await poll(url, entry);
    if (stopped) return;
    entry.timer = setTimeout(loop, entry.snapshot.status.failing ? RETRY_MS : POLL_MS);
  };
  const now = () => {
    if (stopped || document.hidden) return;
    void poll(url, entry);
  };
  const channel =
    typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
  channel?.addEventListener("message", now);
  document.addEventListener("visibilitychange", now);
  window.addEventListener("online", now);
  entry.timer = setTimeout(loop, POLL_MS);
  entry.stop = () => {
    stopped = true;
    if (entry.timer) clearTimeout(entry.timer);
    channel?.close();
    document.removeEventListener("visibilitychange", now);
    window.removeEventListener("online", now);
  };
}

/** Browser only. Creates the entry on first use, seeded from the server render. */
function entryFor(url: string, seed: Snapshot<Versioned>): Entry {
  let entry = entries.get(url);
  if (!entry) {
    entry = {
      snapshot: { data: seed.data, status: { failing: false, lastOk: Date.now() } },
      listeners: new Set(),
      users: 0,
      timer: null,
      inFlight: false,
      stop: null,
    };
    entries.set(url, entry);
  } else if (isNewer(seed.data, entry.snapshot.data)) {
    // A fresh server render knows more than a store left over from earlier.
    entry.snapshot = { data: seed.data, status: { failing: false, lastOk: Date.now() } };
  }
  return entry;
}

function retain(url: string, seed: Snapshot<Versioned>): () => void {
  const entry = entryFor(url, seed);
  entry.users += 1;
  if (entry.users === 1) start(url, entry);
  return () => {
    entry.users -= 1;
    if (entry.users === 0) {
      entry.stop?.();
      entry.stop = null;
    }
  };
}

/** Tell every other tab in this browser that a queue changed. Carries no data. */
export function announceChange() {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage("changed");
  channel.close();
}

/** Poll one endpoint right now instead of waiting for its next turn. */
export function refreshNow(url: string) {
  const entry = entries.get(url);
  if (entry) void poll(url, entry);
}

export function useLive<T extends Versioned>(url: string, initial: T) {
  // What the server rendered with; also what hydration must match.
  const [seed] = useState<Snapshot<Versioned>>(() => ({
    data: initial,
    status: { failing: false, lastOk: 0 },
  }));

  useEffect(() => retain(url, seed), [url, seed]);

  const subscribe = useCallback(
    (listener: () => void) => {
      const entry = entryFor(url, seed);
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
      };
    },
    [url, seed],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    () => entryFor(url, seed).snapshot,
    () => seed,
  ) as Snapshot<T>;

  /** Put a fresher copy in the store (an action's result) and ping other tabs. */
  const publish = useCallback(
    (data: T) => {
      const entry = entryFor(url, seed);
      accept(entry, data);
      emit(entry);
      announceChange();
    },
    [url, seed],
  );

  return { data: snapshot.data, status: snapshot.status, publish };
}
