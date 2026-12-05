// Language data shared by server and client code: dictionaries, routes and the log translator.
import type { LogEvent } from "@/lib/sim";
import { en } from "./en";
import { es } from "./es";

/** Every language has exactly the shape of the English dictionary. */
export type Dict = typeof en;
export type Lang = "en" | "es";

export const LANGS: Lang[] = ["en", "es"];
export const DICTS: Record<Lang, Dict> = { en, es };
/** Route of each language: English is the default at "/". */
export const HOME: Record<Lang, string> = { en: "/", es: "/es" };
export const LANG_KEY = "fred-lang";
/** A simulator log event as text in the current language. */
export function logText(ev: LogEvent, t: Dict): string {
  const L = t.log;
  switch (ev.k) {
    case "stable": return L.stable;
    case "preformEmpty": return L.preformEmpty;
    case "cleared": return L.cleared;
    case "refill": return L.refill;
    case "reset": return L.reset;
    case "alarm": return L.alarm(ev.t2.toFixed(0), ev.ucl.toFixed(0), ev.after != null ? Math.round(ev.after) : null);
    case "injected": return L.injected(t.faults[ev.fault], ev.early);
    case "repaired": return L.repaired(t.faults[ev.fault]);
    case "demoScheduled": return L.demoScheduled(t.faults[ev.fault], ev.ramp);
    case "demoOff": return L.demoOff(t.faults[ev.fault]);
    case "checkedNoFault": return L.checkedNoFault(t.zones[ev.zone].label);
  }
}
