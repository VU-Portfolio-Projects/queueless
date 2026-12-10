"use client";

import { setLang, useLang, type Lang } from "@/client/lang";

const OPTIONS: { lang: Lang; label: string }[] = [
  { lang: "en", label: "English" },
  { lang: "te", label: "తెలుగు" },
];

/** "English / తెలుగు". Remembered on this device. */
export function LanguageToggle({ dark = false, className = "" }: { dark?: boolean; className?: string }) {
  const current = useLang();
  return (
    <div
      role="group"
      aria-label="Language"
      className={`inline-flex items-center gap-1 rounded-full border p-0.5 text-sm font-bold ${
        dark ? "border-tv-line" : "border-line"
      } ${className}`}
      data-testid="language-toggle"
    >
      <span className={`px-2 ${dark ? "text-tv-mute" : "text-mute"}`}>Language</span>
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="button"
          lang={o.lang}
          aria-pressed={current === o.lang}
          onClick={() => setLang(o.lang)}
          className={`rounded-full px-3 py-1 ${o.lang === "te" ? "te" : ""} ${
            current === o.lang
              ? dark
                ? "bg-tv-ink text-tv"
                : "bg-ink text-paper"
              : dark
                ? "text-tv-ink"
                : "text-ink"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
