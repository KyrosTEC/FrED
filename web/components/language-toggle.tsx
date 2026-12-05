"use client";

import { HOME, LANGS, useLang, useSetLang, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** EN / ES switch. Real links to "/" and "/es" (they work without JS and can be opened in a new tab),
 *  but a plain click switches in place so the running simulation is not restarted. The choice is remembered. */
export function LanguageToggle() {
  const lang = useLang(), t = useT(), setLang = useSetLang();
  return (
    <nav aria-label={t.lang.group} className="flex h-9 items-center rounded-full bg-card p-1 shadow-sm">
      {LANGS.map((l) => (
        <a
          key={l}
          href={HOME[l]}
          hrefLang={l}
          lang={l}
          title={t.lang[l]}
          aria-label={t.lang[l]}
          aria-current={l === lang ? "page" : undefined}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab / window: let the link work
            e.preventDefault();
            if (l !== lang) setLang(l);
          }}
          className={cn(
            "grid h-7 min-w-9 place-items-center rounded-full px-2 text-xs font-semibold tracking-wide uppercase transition-colors",
            l === lang ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {l}
        </a>
      ))}
    </nav>
  );
}
