import Link from "next/link";

/** The mark is a tiny token slip with its torn edge. */
export function Wordmark({ onDark = false }: { onDark?: boolean }) {
  return (
    <Link
      href="/"
      className={`inline-flex items-center gap-2 text-lg font-extrabold tracking-tight no-underline ${onDark ? "text-tv-ink" : "text-ink"}`}
    >
      <svg aria-hidden width="22" height="26" viewBox="0 0 22 26">
        <path
          d="M2 0h18a2 2 0 0 1 2 2v24l-3.67-3-3.66 3L11 23l-3.67 3-3.66-3L0 26V2a2 2 0 0 1 2-2Z"
          fill="#d4372b"
        />
        <rect x="5" y="6" width="12" height="3" rx="1.5" fill="#fff" />
        <rect x="5" y="12" width="8" height="3" rx="1.5" fill="#fff" opacity=".7" />
      </svg>
      QueueLess
    </Link>
  );
}
