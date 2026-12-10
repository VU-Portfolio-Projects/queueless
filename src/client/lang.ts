"use client";

import { useSyncExternalStore } from "react";
import { en, type Strings } from "@/i18n/en";
import { te } from "@/i18n/te";

// The patient page and the TV are in English unless this device chose Telugu.
// The choice lives in localStorage; if storage is blocked it lasts for the tab.

export type Lang = "en" | "te";
const KEY = "ql_lang";
const listeners = new Set<() => void>();
let memory: Lang | null = null;

function read(): Lang {
  if (memory) return memory;
  try {
    return window.localStorage.getItem(KEY) === "te" ? "te" : "en";
  } catch {
    return "en";
  }
}

export function setLang(lang: Lang): void {
  memory = lang;
  try {
    window.localStorage.setItem(KEY, lang);
  } catch {
    // Private mode or storage disabled: keep the choice in memory.
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab on this device changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    memory = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The chosen language. Always English on the server and in the first paint. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, read, () => "en");
}

export function stringsFor(lang: Lang): Strings {
  return lang === "te" ? te : en;
}

export function useStrings(): { lang: Lang; t: Strings } {
  const lang = useLang();
  return { lang, t: stringsFor(lang) };
}
