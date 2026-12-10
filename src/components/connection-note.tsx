"use client";

import { useEffect, useState } from "react";
import type { LiveStatus } from "@/client/live";
import { stringsFor, type Lang } from "@/client/lang";

/**
 * Says so when the numbers on screen may be stale. Quiet while polling works.
 */
export function ConnectionNote({
  status,
  lang = "en",
  className = "",
}: {
  status: LiveStatus;
  /** The patient page and the TV pass the device's chosen language. */
  lang?: Lang;
  className?: string;
}) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!status.failing) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [status.failing]);

  if (!status.failing) {
    return (
      <span className={`pill pill-go ${className}`} data-testid="live-ok">
        <span aria-hidden className="size-2 rounded-full bg-current" />
        Live
      </span>
    );
  }
  const seconds = Math.max(1, Math.round(((now ?? status.lastOk) - status.lastOk) / 1000));
  return (
    <span
      role="status"
      className={`pill pill-hold whitespace-normal! text-left ${className}`}
      data-testid="reconnecting"
    >
      <span aria-hidden className="pulse size-2 shrink-0 rounded-full bg-current" />
      <span lang={lang} className={lang === "te" ? "te" : ""}>
        {stringsFor(lang).reconnecting(seconds)}
      </span>
    </span>
  );
}
