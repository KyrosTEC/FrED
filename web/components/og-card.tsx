"use client";

import { useEffect, useRef, useState } from "react";
import { FredFigure, type FigureHandle, type Hotspot } from "@/components/fred-figure";
import { KyrosLogo } from "@/components/kyros-logo";
import { DICTS, type Lang } from "@/lib/i18n";
import { FredSim, P } from "@/lib/sim";

const ZONES = ["ext", "blk", "fan", "cam", "spool"] as const;
/** Simulated seconds before the snapshot: well past heat-up, extruding steadily. */
const T_SNAP = 900;

/**
 * The 1200×630 link-preview card (og:image). It runs the real simulator to a steady state and draws the same
 * figure and chips as the dashboard. Rendered only in development at /og and captured by scripts/og.mjs.
 */
export function OgCard({ lang }: { lang: Lang }) {
  const t = DICTS[lang];
  const fig = useRef<FigureHandle>(null);
  const [sim] = useState(() => {
    const s = new FredSim(2027);
    while (s.t < T_SNAP) s.tick();
    return s;
  });

  useEffect(() => {
    fig.current?.update({
      stepRpm: sim.settings.xset, preFrac: sim.pre / P.plen, temp: sim.Tb, fan: sim.settings.fan,
      spoolAng: sim.ang, packFrac: ((sim.out.de || P.ds) - P.ds) / 3, fiberSpeed: sim.out.v2 || 0, drawing: !!sim.out.drawing,
      dia: sim.out.dn || 0, zone: "", alarm: false,
    });
    document.documentElement.dataset.ogReady = "1";
  }, [sim]);

  const row = sim.rows.at(-1);
  const value: Record<(typeof ZONES)[number], string> = {
    ext: `${sim.pre.toFixed(0)} mm`,
    blk: `${sim.tf.toFixed(1)} °C`,
    fan: `${sim.settings.fan} %`,
    cam: `${(row ? (row[14] as number) || sim.settings.dset : sim.settings.dset).toFixed(3)} mm`,
    spool: `${sim.rpmM.toFixed(1)} rpm`,
  };
  const hotspots: Hotspot[] = ZONES.map((z) => ({ zone: z, label: t.zones[z].label, value: value[z], alert: false }));

  return (
    <div className="og-card shell-bg relative flex h-[630px] w-[1200px] overflow-hidden text-foreground">
      {/* the dev-tools badge must not end up in the capture */}
      <style>{"nextjs-portal{display:none!important}"}</style>
      {/* Kyros orange glow, like the cards of the dashboard */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_90%_at_0%_0%,color-mix(in_oklab,var(--kyros)_16%,transparent),transparent_70%)]" />
      <div className="absolute inset-y-0 left-0 w-2 bg-[var(--kyros)]" />

      <div className="relative z-10 flex w-[560px] flex-col justify-between py-16 pr-6 pl-20">
        <KyrosLogo className="h-14 w-auto self-start" />
        <div>
          <p className="font-cond text-lg font-semibold tracking-[0.18em] text-[var(--kyros)] uppercase">Data-FrED · Team Kyros</p>
          <h1 className="mt-3 text-[68px] leading-[1.02] font-semibold tracking-tight">FrED 2027 Kyros</h1>
          <p className="mt-3 text-2xl font-medium text-muted-foreground">{t.brand.subtitle}</p>
          <p className="mt-6 max-w-[30ch] text-[22px] leading-snug">{t.og.tagline}</p>
        </div>
        <div className="flex items-center gap-2.5 text-lg text-muted-foreground">
          <span className="size-2.5 rounded-full bg-[var(--sig-ok)]" />
          {t.monitor.normal}
        </div>
      </div>

      <div className="relative flex flex-1 items-center justify-start">
        <FredFigure ref={fig} label={t.figure.label} hotspots={hotspots} selected="" onSelect={() => {}}
          className="aspect-[300/540] [&_button]:gap-2 [&_button]:py-1.5 [&_button]:pr-3.5 [&_button]:pl-3 [&_button]:text-[15px] [&_button>span:first-child]:size-2.5 h-[680px] w-auto -translate-x-10 translate-y-6" />
      </div>
    </div>
  );
}
