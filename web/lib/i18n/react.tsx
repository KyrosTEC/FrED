"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { DICTS, HOME, LANG_KEY, type Dict, type Lang } from "./core";
import { en } from "./en";

type Ctx = { lang: Lang; t: Dict; setLang: (l: Lang) => void };
const I18n = createContext<Ctx>({ lang: "en", t: en, setLang: () => {} });

/**
 * Each language has its own URL ("/" and "/es") so it can be shared and opened directly.
 * Switching inside the app is instant: the dictionary, <html lang>, the title and the URL change
 * without a reload, so a running simulation keeps going (and its log re-renders in the new language).
 */
export function I18nProvider({ lang: initial, children }: { lang: Lang; children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    document.documentElement.lang = l;
    document.title = DICTS[l].meta.title;
    try { localStorage.setItem(LANG_KEY, l); } catch {}
    window.history.replaceState(null, "", HOME[l]);
  }, []);
  return <I18n.Provider value={{ lang, t: DICTS[lang], setLang }}>{children}</I18n.Provider>;
}

/** The current language's dictionary, e.g. `const t = useT(); t.health.title`. */
export function useT() {
  return useContext(I18n).t;
}
export function useLang() {
  return useContext(I18n).lang;
}
export function useSetLang() {
  return useContext(I18n).setLang;
}
