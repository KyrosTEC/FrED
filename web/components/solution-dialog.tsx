"use client";

import { FileText } from "lucide-react";
import { useT } from "@/lib/i18n";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const H = ({ children }: { children: React.ReactNode }) => (
  <h3 className="font-cond text-sm font-semibold tracking-[.1em] text-[var(--kyros)] uppercase">{children}</h3>
);

/** "The solution" button of the top bar: what Kyros Sentinel is, following the proposal. A dialog, so the simulation keeps running. */
export function SolutionDialog() {
  const t = useT().solution;
  return (
    <Dialog>
      <DialogTrigger
        className="flex h-9 items-center gap-2 rounded-full bg-card px-4 text-sm font-semibold shadow-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <FileText className="size-4 text-[var(--kyros)]" aria-hidden />
        {t.button}
      </DialogTrigger>
      <DialogContent className="kyros-card max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-4 rounded-xl p-0 shadow-xl ring-0 sm:max-w-3xl">
        <DialogHeader className="px-6 pt-6 pr-12">
          <DialogTitle className="text-2xl leading-tight font-semibold tracking-tight">Kyros Sentinel</DialogTitle>
          <DialogDescription className="text-base">{t.summary}</DialogDescription>
        </DialogHeader>
        {/* focusable so the keyboard can scroll it */}
        <div tabIndex={0} role="region" aria-label={t.button} className="flex flex-col gap-5 overflow-y-auto px-6 pb-6 text-[15px] leading-relaxed outline-none">
          <p className="rounded-lg bg-muted px-4 py-3 text-sm"><b>{t.statusTitle}</b> {t.status}</p>
          <section className="flex flex-col gap-1.5">
            <H>{t.problemTitle}</H>
            <p>{t.problem}</p>
          </section>
          <section className="flex flex-col gap-2.5">
            <H>{t.buildTitle}</H>
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              {t.build.map(([name, text]) => (
                <div key={name}>
                  <dt className="font-semibold">{name}</dt>
                  <dd className="text-sm text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="flex flex-col gap-1.5">
            <H>{t.metricTitle}</H>
            <p className="font-semibold">{t.metric}</p>
            <p>{t.target}</p>
          </section>
          <section className="flex flex-col gap-1.5">
            <H>{t.measureTitle}</H>
            <p>{t.measure}</p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
