"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, ChevronRight, Expand, CircleAlert, CircleCheck, Copy, Hourglass, Maximize2, Pause, Play, Plus, RotateCcw, ScanSearch, TriangleAlert, Wrench, X, Zap } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FredFigure, type FigureHandle, type Hotspot } from "@/components/fred-figure";
import { ThemeToggle } from "@/components/theme-toggle";
import { KyrosLogo } from "@/components/kyros-logo";
import { drawChart, drawCharts, SPAN, type ChartCanvases, type ChartKey, type ChartText } from "@/lib/charts";
import { LanguageToggle } from "@/components/language-toggle";
import { SolutionDialog } from "@/components/solution-dialog";
import { logText, useT, type Dict } from "@/lib/i18n";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  DEFAULT_SETTINGS, FAULT_TYPES, FredSim, MODEL, P, WHERE,
  type Diagnosis, type FaultType, type LogEntry, type Mode, type Settings, type Zone,
} from "@/lib/sim";

const MODE_KEYS: Mode[] = ["diameter_cascade", "rpm_pid", "open_loop"];
const SPEEDS = ["1", "10", "30", "100"];

type Z = Exclude<Zone, "">;
/** Subsystems from top to bottom of the machine (the order the fiber flows). */
const ZONE_KEYS: Z[] = ["ext", "blk", "fan", "cam", "spool"];

type SeriesKey = keyof Dict["charts"]["series"];
/** Full legend of each chart when expanded. */
const BIG_LEGEND: Record<ChartKey, [string, SeriesKey][]> = {
  T: [["--sig-grey", "raw"], ["--sig-blue", "filtered"], ["--sig-ink", "setpoint"], ["--sig-red", "real"]],
  U: [["--sig-red", "heaterDuty"], ["--sig-blue", "spoolDuty"]],
  R: [["--sig-blue", "encoder"], ["--sig-ink", "setpoint"]],
  D: [["--sig-blue", "camera"], ["--sig-red", "real"], ["--sig-ink", "targetBand"]],
  H: [["--sig-blue", "t2"], ["--sig-red", "ucl"]],
};
const WINDOWS = [["120", "2 min"], ["600", "10 min"], ["1800", "30 min"], ["0", ""]] as const;

type View = {
  t: number; phase: FredSim["phase"]; yieldPct: number | null; dMass: number | null; monitor: "espera" | "normal" | "alarma";
  temp: number; pre: number; dCam: number; rpm: number; cur: number; zone: Zone; hDuty: number; sDuty: number; camOk: number;
  t2: number | null; faults: ReturnType<FredSim["activeFaults"]>; log: LogEntry[]; diagnosis: Diagnosis | null; diag: FaultType | null;
};

function viewOf(sim: FredSim): View {
  const last = sim.wfeat.at(-1), row = sim.rows.at(-1), recent = sim.rows.slice(-100);
  return {
    t: sim.t, phase: sim.phase, yieldPct: sim.len > 0 ? (100 * sim.lenOk) / sim.len : null,
    dMass: sim.mbLast > 0 && sim.phase === "extruding" ? sim.mbLast : null,
    monitor: sim.alarm ? "alarma" : last && last.t2 != null ? "normal" : "espera",
    temp: sim.tf, pre: sim.pre, dCam: row ? (row[14] as number) : 0, rpm: sim.rpmM, cur: sim.out.cur, zone: sim.zone(),
    hDuty: row ? (row[6] as number) : 0, sDuty: row ? (row[10] as number) : 0,
    camOk: recent.length ? (100 * recent.filter((r) => +r[15] > 0).length) / recent.length : 0,
    t2: last?.t2 ?? null, faults: sim.activeFaults(), log: sim.log.slice(0, 80),
    diagnosis: sim.alarm ? sim.diagnosis : null, diag: sim.alarm ? sim.diag : null,
  };
}

export function FredDashboard() {
  const t = useT();
  const modeItems = MODE_KEYS.map((m) => ({ value: m, label: t.modes[m] }));
  const faultItems = FAULT_TYPES.map((f) => ({ value: f, label: t.faults[f] }));
  const zl = (z: Z) => t.zones[z].label;
  // the animation loop draws chart text in the current language
  const tx = useRef<ChartText>(t.charts);
  useEffect(() => { tx.current = t.charts; }, [t]);
  const simRef = useRef<FredSim | null>(null);
  const figRef = useRef<FigureHandle | null>(null);
  // chart canvases + their ref callbacks, made once (one key per chart, at most once in the DOM at a time)
  const [charts] = useState(() => {
    const cv: ChartCanvases = { T: null, U: null, R: null, D: null, H: null };
    const refs = Object.fromEntries((Object.keys(cv) as (keyof ChartCanvases)[]).map((k) => [k, (el: HTMLCanvasElement | null) => { if (el) cv[k] = el; }]));
    // the expanded (modal) chart: which one, its time window and where the cursor is
    const x = { el: null as HTMLCanvasElement | null, key: null as ChartKey | null, span: SPAN, hover: null as number | null };
    return {
      cv, x, ref: (k: keyof ChartCanvases) => refs[k],
      bigRef: (el: HTMLCanvasElement | null) => { x.el = el; },
      show: (key: ChartKey | null, span: number) => { x.key = key; x.span = span; x.hover = null; },
      hover: (h: number | null) => { x.hover = h; },
    };
  });
  const [view, setView] = useState<View | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(30);
  const [selected, setSelected] = useState<"" | Z>("");
  const [tab, setTab] = useState("detalle");
  const [fType, setFType] = useState<FaultType>("heater_degradation");
  const [fSev, setFSev] = useState("0.8");
  const [fRamp, setFRamp] = useState("0");
  const [demoWear, setDemoWear] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; title: string; text: string } | null>(null);
  const noticeTimer = useRef(0);
  const notify = (n: { ok: boolean; title: string; text: string }) => {
    setNotice(n); clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4500);
  };
  const live = useRef({ running, speed });
  useEffect(() => { live.current = { running, speed }; }, [running, speed]);
  useEffect(() => { if (simRef.current) simRef.current.settings = { ...settings }; }, [settings]);

  // preRun: on first load the twin opens mid-use (720 s, already extruding); "Reiniciar" starts cold at t = 0
  const newSim = useCallback((st: Settings, preRun: boolean) => {
    const sim = new FredSim();
    sim.settings = { ...st };
    if (preRun) for (let i = 0; i < Math.round(720 / P.dt); i++) sim.tick();
    else sim.addLog(0, { k: "reset" }, "f");
    simRef.current = sim;
  }, []);

  useEffect(() => {
    newSim(DEFAULT_SETTINGS, true);
    let raf = 0, lastF = performance.now(), acc = 0, uiT = 0;
    const frame = (now: number) => {
      const sim = simRef.current!;
      const real = Math.min(0.1, (now - lastF) / 1000); lastF = now;
      if (live.current.running) {
        acc += real * live.current.speed; let n = 0;
        while (acc >= P.dt && n < 4000) { sim.tick(); acc -= P.dt; n++; }
        if (n >= 4000) acc = 0;
      }
      if (now - uiT > 66) {
        uiT = now;
        drawCharts(charts.cv, sim, tx.current);
        const x = charts.x;
        if (x.key && x.el) drawChart(x.key, x.el, sim, tx.current, { span: x.span || Math.max(sim.t, SPAN), hover: x.hover, big: true });
        figRef.current?.update({
          stepRpm: sim.phase === "extruding" ? sim.settings.xset : 0, preFrac: sim.pre / P.plen, temp: sim.Tb, fan: sim.settings.fan * sim.fanHealth(),
          spoolAng: sim.ang, packFrac: ((sim.out.de || P.ds) - P.ds) / 3, fiberSpeed: sim.out.v2 || 0, drawing: !!sim.out.drawing, dia: sim.out.dn || 0,
          zone: sim.zone(), alarm: sim.alarm,
        });
        setView(viewOf(sim));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [newSim, charts]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v }));
  const sim = () => simRef.current;
  const v = view;
  const select = useCallback((z: string) => { setSelected(z as "" | Z); setTab("detalle"); }, []);

  const reading: Record<Z, string> = {
    ext: v ? `${v.pre.toFixed(0)} mm` : "–",
    blk: v ? `${v.temp.toFixed(1)} °C` : "–",
    fan: `${settings.fan} %`,
    cam: v ? (v.dCam > 0 ? `${v.dCam.toFixed(3)} mm` : t.subsys.noReading) : "–",
    spool: v ? `${v.rpm.toFixed(1)} rpm` : "–",
  };
  const hotspots: Hotspot[] = ZONE_KEYS.map((z) => ({ zone: z, label: zl(z), value: reading[z], alert: v?.zone === z }));
  const alarm = v?.monitor === "alarma";

  const canvas = charts.ref;
  const [big, setBig] = useState<ChartKey | null>(null);
  const [bigSpan, setBigSpan] = useState("600");
  useEffect(() => { charts.show(big, +bigSpan); }, [big, bigSpan, charts]);

  return (
    <div className="flex min-h-dvh flex-col shell-bg xl:h-dvh">
      {/* ── top bar: team identity on the left, the solution, language and theme on the right */}
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-[max(2vw,16px)] pt-4 pb-3">
        <div className="flex items-center gap-3">
          <KyrosLogo className="h-8 w-auto shrink-0" />
          <span className="h-8 w-px bg-foreground/15" aria-hidden />
          <div>
            <h1 className="text-lg font-bold leading-none tracking-tight">FrED 2027 <span className="text-[var(--kyros)]">Kyros</span></h1>
            <p className="mt-1 text-xs text-muted-foreground">{t.brand.subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <SolutionDialog />
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>

      <main className="grid min-h-0 flex-1 gap-4 px-[max(2vw,16px)] pb-4 md:grid-cols-2 xl:grid-cols-[minmax(290px,340px)_minmax(0,1fr)_minmax(330px,390px)]">
        {/* ── center: the machine, with clickable subsystems and the run controls */}
        <section aria-label={t.center.region} className="relative flex min-h-[560px] flex-col md:min-h-[640px] overflow-hidden rounded-2xl kyros-card shadow-sm md:col-span-2 xl:order-2 xl:col-span-1 xl:min-h-0">
          <div className="flex items-start justify-between gap-3 p-5 pb-0">
            <div>
              <p className="text-xs uppercase tracking-[.12em] text-muted-foreground">{t.center.eyebrow}</p>
              <nav aria-label={t.center.breadcrumb} className="mt-2 flex w-fit items-center gap-1.5 rounded-full bg-background/80 px-3 py-1 text-sm shadow-sm ring-1 ring-foreground/5">
                <button type="button" onClick={() => select("")} className={cn("hover:underline", !selected && "font-semibold")} aria-current={selected ? undefined : "page"}>FrED 2027</button>
                {selected && <><ChevronRight className="size-3.5 text-muted-foreground" aria-hidden /><span className="font-semibold" aria-current="page">{zl(selected)}</span></>}
              </nav>
              <h2 className="mt-2 text-2xl font-semibold leading-tight">{selected ? zl(selected) : "FrED 2027"}</h2>
              <p className="mt-0.5 max-w-[34ch] text-sm text-muted-foreground">
                {selected ? t.zones[selected].part : t.center.hint}
              </p>
            </div>
            {selected && <Button variant="outline" size="sm" onClick={() => select("")}><Maximize2 />{t.center.showAll}</Button>}
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-4 pt-2 pb-3 md:pb-24">
            <FredFigure ref={figRef} label={t.figure.label} hotspots={hotspots} selected={selected} onSelect={select}
              className="aspect-[300/540] h-full max-h-[600px] w-auto xl:max-h-none" />
          </div>
          <Toolbar
            running={running} onRun={() => setRunning((r) => !r)} speed={speed} onSpeed={setSpeed}
            onReset={() => { newSim(settings, false); setDemoWear(false); setNotice(null); }}
            onRefill={() => sim()?.refill()}
            onCopy={async () => {
              const s = sim(); if (!s) return;
              try {
                await navigator.clipboard.writeText(s.csv());
                notify({ ok: true, title: t.copy.okTitle, text: t.copy.okText(s.rows.length) });
              } catch {
                notify({ ok: false, title: t.copy.failTitle, text: t.copy.failText });
              }
            }}
          />
          <div aria-live="polite" className="pointer-events-none absolute inset-x-3 top-3 z-20 flex justify-center md:top-auto md:bottom-20">
            {notice && (
              <Alert variant={notice.ok ? "default" : "destructive"} className="pointer-events-auto w-auto max-w-sm pr-10 shadow-lg animate-in fade-in slide-in-from-bottom-2">
                {notice.ok ? <CircleCheck className="text-[var(--sig-ok)]" /> : <CircleAlert />}
                <AlertTitle>{notice.title}</AlertTitle>
                <AlertDescription>{notice.text}</AlertDescription>
                <AlertAction>
                  <Button variant="ghost" size="icon-xs" aria-label={t.copy.close} onClick={() => setNotice(null)}><X /></Button>
                </AlertAction>
              </Alert>
            )}
          </div>
        </section>

        {/* ── left: the general picture — health, what to do, every subsystem at a glance */}
        <aside aria-label={t.overview} className="flex min-h-0 flex-col gap-3 xl:order-1 xl:overflow-y-auto">
          <Panel>
            <div className="flex items-baseline justify-between">
              <PanelTitle>{t.health.title}</PanelTitle>
              <span className="font-cond text-xs text-muted-foreground">{t.health.t2(v?.t2 != null ? v.t2.toFixed(0) : "–", MODEL.ucl.toFixed(0))}</span>
            </div>
            <p className={cn("mt-2 text-2xl font-semibold leading-tight", alarm && "text-[var(--sig-red)]")}>
              {alarm ? t.health.alarmTitle : v?.monitor === "normal" ? t.health.normalTitle : t.health.waitTitle}
            </p>
            <p className="text-sm text-muted-foreground">
              {alarm ? t.health.alarmText : v?.monitor === "normal" ? t.health.normalText : t.health.waitText}
            </p>
            <div className="group relative mt-2 h-[92px]">
              <canvas ref={canvas("H")} className="absolute inset-0 h-full w-full" />
              <ExpandButton onClick={() => setBig("H")} label={t.health.expand} />
            </div>
          </Panel>

          {alarm && v?.diagnosis && v.diag && (
            <Panel className="ring-2 ring-[var(--sig-red)]/60">
              <PanelTitle className="text-[var(--sig-red)]">{t.rec.title}</PanelTitle>
              <p className="mt-1.5 text-lg font-semibold leading-snug">{t.faults[v.diag]}</p>
              <p className="text-sm text-muted-foreground">{t.rec.where(zl(WHERE[v.diag] as Z), v.diagnosis.sims[0][1].toFixed(2))}</p>
              {v.diagnosis.sims[1] && v.diagnosis.sims[0][1] - v.diagnosis.sims[1][1] < 0.05 && (
                <p className="mt-1.5 rounded-lg bg-muted px-2.5 py-1.5 text-[13px]">
                  {t.rec.closeA} <b>{t.faults[v.diagnosis.sims[1][0]].toLowerCase()}</b> {t.rec.closeB(v.diagnosis.sims[1][1].toFixed(2))}
                </p>
              )}
              <ol className="mt-2 grid list-decimal gap-1 pl-5 text-sm">{t.actions[v.diag].map((a) => <li key={a}>{a}</li>)}</ol>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => select(WHERE[v.diag!])}><ScanSearch />{t.rec.see(zl(WHERE[v.diag] as Z).toLowerCase())}</Button>
                <Button size="sm" variant="outline" onClick={() => {
                  const z = WHERE[v.diag!], s = sim(); if (!s) return;
                  const hit = s.activeFaults().filter((f) => WHERE[f.type] === z);
                  hit.forEach((f) => s.repair(f.i));
                  if (!hit.length) s.addLog(s.t, { k: "checkedNoFault", zone: z as Z }, "a");
                  if (hit.some((f) => f.demo)) setDemoWear(false);
                }}><Wrench />{t.rec.attend}</Button>
              </div>
            </Panel>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Tile label={t.kpi.yield} value={v?.yieldPct != null ? v.yieldPct.toFixed(1) : "–"} unit="%" />
            <Tile label={t.kpi.dMass} value={v?.dMass != null ? v.dMass.toFixed(3) : "–"} unit="mm" sub={t.kpi.target(settings.dset.toFixed(2))} />
          </div>

          <Panel className="p-2">
            <PanelTitle className="px-2 pt-1 pb-1.5">{t.subsys.title}</PanelTitle>
            <ul className="grid gap-0.5">
              {ZONE_KEYS.map((z) => {
                const al = v?.zone === z, on = selected === z;
                return (
                  <li key={z}>
                    <button type="button" onClick={() => select(on ? "" : z)} aria-pressed={on}
                      className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted", on && "bg-muted")}>
                      <span className={cn("size-2.5 shrink-0 rounded-full", al ? "animate-pulse bg-[var(--sig-red)]" : "bg-[var(--sig-ok)]")} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{zl(z)}</span>
                        <span className={cn("block text-xs", al ? "text-[var(--sig-red)]" : "text-muted-foreground")}>{al ? t.subsys.check : t.subsys.ok}</span>
                      </span>
                      <span className="font-cond text-sm">{reading[z]}</span>
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </aside>

        {/* ── right: the particular — one subsystem's signals and the knobs that act on it */}
        <aside aria-label={t.detailRegion} className="flex min-h-0 flex-col xl:order-3">
          <Panel className="flex min-h-0 flex-1 flex-col gap-3 p-3">
            {/* live status, always in view above the tabs */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2" aria-live="polite">
              <div className={cn("flex min-w-0 items-center gap-2 rounded-lg px-3 py-2", alarm ? "bg-[var(--sig-red)] text-white" : "bg-muted/70")}>
                {alarm ? <TriangleAlert className="size-5 shrink-0 animate-pulse" aria-hidden /> : v?.monitor === "normal" ? <Activity className="size-5 shrink-0 text-[var(--sig-ok)]" aria-hidden /> : <Hourglass className="size-5 shrink-0 text-muted-foreground" aria-hidden />}
                <div className="min-w-0">
                  <p className={cn("text-[11px] leading-tight", alarm ? "text-white/80" : "text-muted-foreground")}>{t.monitor.label}</p>
                  <p className="truncate text-sm font-semibold leading-tight">{alarm ? t.monitor.alarm : v?.monitor === "normal" ? t.monitor.normal : t.monitor.waiting}</p>
                </div>
              </div>
              <Stat label={t.status.time} value={v ? `${Math.round(v.t)} s` : "–"} />
              <Stat label={t.status.phase} value={v ? t.phase[v.phase] : "–"} />
            </div>
            <Tabs value={tab} onValueChange={(t) => setTab(String(t))} className="min-h-0 flex-1">
              <TabsList className="w-full">
                <TabsTrigger value="detalle">{t.tabs.detail}</TabsTrigger>
                <TabsTrigger value="fallas">{t.tabs.faults}{v && v.faults.length > 0 ? ` (${v.faults.length})` : ""}</TabsTrigger>
                <TabsTrigger value="bitacora">{t.tabs.log}</TabsTrigger>
              </TabsList>

              <TabsContent value="detalle" className="min-h-0 overflow-y-auto px-1 pt-2">
                <Detail zone={selected} modeItems={modeItems} v={v} settings={settings} set={set} canvas={canvas} onExpand={setBig} onRefill={() => sim()?.refill()} alarmHere={!!selected && v?.zone === selected} diagnosis={v?.diagnosis ?? null} />
              </TabsContent>

              <TabsContent value="fallas" className="grid min-h-0 content-start gap-3 overflow-y-auto px-1 pt-2">
                <p className="text-[13px] text-muted-foreground">{t.lab.intro}</p>
                <Field label={t.lab.type} stack>
                  <Select items={faultItems} value={fType} onValueChange={(val) => val && setFType(val as FaultType)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{faultItems.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label={t.lab.severity}><Input type="number" min={0.1} max={1} step={0.1} value={fSev} onChange={(e) => setFSev(e.target.value)} /></Field>
                <Field label={t.lab.ramp}><Input type="number" min={0} max={1200} step={50} value={fRamp} onChange={(e) => setFRamp(e.target.value)} /></Field>
                <Button className="w-full" onClick={() => sim()?.inject(fType, parseFloat(fSev) || 0.8, parseFloat(fRamp) || 0)}><Zap />{t.lab.inject}</Button>
                <Label className="items-start gap-2 text-[13px] font-normal leading-snug">
                  <Checkbox checked={demoWear} onCheckedChange={(c: boolean) => { setDemoWear(c); sim()?.setDemoWear(c); }} className="mt-0.5" />
                  <span>{t.lab.demo}</span>
                </Label>
                {v && v.faults.length > 0 && (
                  <ul className="grid gap-1.5">
                    {v.faults.map((f) => (
                      <li key={f.i} className="flex items-center justify-between gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-sm">
                        <span><b className="font-medium">{t.faults[f.type]}</b> · {f.sev}{f.ramp ? t.lab.over(f.ramp) : ""}
                          <span className="block text-xs text-muted-foreground">{f.det != null ? t.lab.detectedIn(Math.round(f.det)) : t.lab.notDetected}</span></span>
                        <Button size="sm" variant="outline" onClick={() => { sim()?.repair(f.i); if (f.demo) setDemoWear(false); }}><X />{t.lab.remove}</Button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">
                  {t.lab.note}
                </p>
              </TabsContent>

              <TabsContent value="bitacora" className="min-h-0 overflow-y-auto px-1 pt-2">
                <ul className="grid gap-2 text-sm">
                  {v?.log.map((l) => (
                    <li key={l.id} className={cn("flex gap-2.5 border-t pt-1.5", l.kind === "a" ? "text-[var(--sig-red)]" : "text-muted-foreground")}>
                      <b className="font-cond w-12 shrink-0 text-right">{Math.round(l.t)} s</b><span>{logText(l.ev, t)}</span>
                    </li>
                  ))}
                </ul>
              </TabsContent>
            </Tabs>
          </Panel>
        </aside>
      </main>
      <BigChart chart={big} onClose={() => setBig(null)} span={bigSpan} onSpan={setBigSpan} canvasRef={charts.bigRef} onHover={charts.hover} />
    </div>
  );
}

/* ───────────────────────── detail of one subsystem (or the whole process) */

type SetFn = <K extends keyof Settings>(k: K, v: Settings[K]) => void;

function Detail({ zone, modeItems, v, settings, set, canvas, onExpand, onRefill, alarmHere, diagnosis }: {
  zone: "" | Z; modeItems: { value: Mode; label: string }[]; v: View | null; settings: Settings; set: SetFn; canvas: (k: keyof ChartCanvases) => (el: HTMLCanvasElement | null) => void; onExpand: (k: ChartKey) => void;
  onRefill: () => void; alarmHere: boolean; diagnosis: Diagnosis | null;
}) {
  const t = useT(), S = t.detail.stats, F = t.detail.fields, C = t.charts.titles, L = t.charts.series;
  const n = (x: number | undefined, d: number) => (v && x != null ? x.toFixed(d) : "–");
  const modeSelect = (
    <Field label={F.mode} stack>
      <Select items={modeItems} value={settings.mode} onValueChange={(val) => val && set("mode", val as Mode)}>
        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>{modeItems.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
  );
  const numIn = (k: "tset" | "xset" | "rset" | "fan" | "dset", step: number) => (
    <Input key={`${zone}-${k}`} type="number" step={step} defaultValue={settings[k]} onChange={(e) => set(k, parseFloat(e.target.value) || 0)} />
  );
  const content: Record<"" | Z, { stats: [string, string, string][]; charts: React.ReactNode; controls: React.ReactNode }> = {
    "": {
      stats: [[S.yield, v?.yieldPct != null ? v.yieldPct.toFixed(1) : "–", "%"], [S.camDia, v && v.dCam > 0 ? v.dCam.toFixed(3) : "–", "mm"], [S.preform, n(v?.pre, 0), "mm"]],
      charts: <ChartBox title={C.dia} legend={[["--sig-blue", L.camera], ["--sig-red", L.real], ["--sig-ink", L.targetBand]]} k="D" el={canvas("D")} onExpand={onExpand} tall />,
      controls: (<>
        {modeSelect}
        <Field label={F.dset}>{numIn("dset", 0.01)}</Field>
      </>),
    },
    ext: {
      stats: [[S.extruder, settings.xset.toFixed(2), "rpm"], [S.preformLeft, n(v?.pre, 0), "mm"], [S.phase, v ? t.phase[v.phase] : "–", ""]],
      charts: <ChartBox title={C.diaSlip} legend={[["--sig-blue", L.camera], ["--sig-red", L.real]]} k="D" el={canvas("D")} onExpand={onExpand} tall />,
      controls: (<>
        <Field label={F.xset}>{numIn("xset", 0.05)}</Field>
        <Button variant="outline" onClick={onRefill}><Plus />{t.toolbar.refill}</Button>
      </>),
    },
    blk: {
      stats: [[S.block, n(v?.temp, 1), "°C"], [S.setpoint, settings.tset.toFixed(0), "°C"], [S.heaterDuty, n(v?.hDuty, 0), "%"]],
      charts: (<>
        <ChartBox title={C.temp} legend={[["--sig-grey", L.raw], ["--sig-blue", L.filtered], ["--sig-ink", L.setpoint], ["--sig-red", L.real]]} k="T" el={canvas("T")} onExpand={onExpand} />
        <ChartBox title={C.effort} legend={[["--sig-red", L.heaterDuty], ["--sig-blue", L.spoolDuty]]} k="U" el={canvas("U")} onExpand={onExpand} />
      </>),
      controls: <Field label={F.tset}>{numIn("tset", 1)}</Field>,
    },
    fan: {
      stats: [[S.fans, settings.fan.toFixed(0), "%"], [S.block, n(v?.temp, 1), "°C"], [S.diameter, v && v.dCam > 0 ? v.dCam.toFixed(3) : "–", "mm"]],
      charts: (<>
        <ChartBox title={C.dia} legend={[["--sig-blue", L.camera], ["--sig-red", L.real]]} k="D" el={canvas("D")} onExpand={onExpand} />
        <ChartBox title={C.temp} legend={[["--sig-blue", L.filtered], ["--sig-ink", L.setpoint]]} k="T" el={canvas("T")} onExpand={onExpand} />
      </>),
      controls: <Field label={F.fan}>{numIn("fan", 5)}</Field>,
    },
    cam: {
      stats: [[S.diameter, v && v.dCam > 0 ? v.dCam.toFixed(3) : "–", "mm"], [S.validFrames, n(v?.camOk, 0), "%"], [S.target, settings.dset.toFixed(2), "mm"]],
      charts: <ChartBox title={C.dia} legend={[["--sig-blue", L.camera], ["--sig-red", L.real], ["--sig-ink", L.targetBand]]} k="D" el={canvas("D")} onExpand={onExpand} tall />,
      controls: <Field label={F.dset}>{numIn("dset", 0.01)}</Field>,
    },
    spool: {
      stats: [[S.spool, n(v?.rpm, 1), "rpm"], [S.current, n(v?.cur, 2), "A"], [S.duty, n(v?.sDuty, 0), "%"]],
      charts: (<>
        <ChartBox title={C.spool} legend={[["--sig-blue", L.encoder], ["--sig-ink", L.setpoint]]} k="R" el={canvas("R")} onExpand={onExpand} />
        <ChartBox title={C.effort} legend={[["--sig-red", L.heaterDuty], ["--sig-blue", L.spoolDuty]]} k="U" el={canvas("U")} onExpand={onExpand} />
      </>),
      controls: (<>
        <Field label={F.rset}>{numIn("rset", 1)}</Field>
        {modeSelect}
        <Label className="items-start gap-2 text-[13px] font-normal leading-snug">
          <Checkbox checked={settings.ff} onCheckedChange={(c: boolean) => set("ff", c)} className="mt-0.5" />
          <span>{F.ff}</span>
        </Label>
      </>),
    },
  };
  const c = content[zone];
  return (
    <div className="grid gap-3">
      <div>
        <p className="text-xs uppercase tracking-[.12em] text-muted-foreground">{zone ? t.detail.subsystem : t.detail.process}</p>
        <h3 className="text-xl font-semibold">{zone ? t.zones[zone].label : t.detail.line}</h3>
      </div>
      {alarmHere && (
        <p className="rounded-lg bg-[var(--sig-red)] px-3 py-2 text-sm font-medium text-white">{t.detail.pointsHere}</p>
      )}
      <div className="grid grid-cols-3 gap-2">
        {c.stats.map(([l, val, u]) => (
          <div key={l} className="rounded-lg bg-muted/70 px-2.5 py-2">
            <p className="text-[11px] leading-tight text-muted-foreground">{l}</p>
            <p className="mt-0.5 font-cond text-xl font-semibold leading-none">{val}<span className="ml-0.5 text-xs font-normal text-muted-foreground">{u}</span></p>
          </div>
        ))}
      </div>
      {c.charts}
      {alarmHere && diagnosis && (
        <div className="grid gap-1 text-[13px]">
          <b>{t.detail.topVars}</b>
          {diagnosis.top.map(([k, s]) => <Bar key={k} label={t.features[k] ?? k} value={s} color="var(--sig-blue)" />)}
        </div>
      )}
      <div className="grid gap-2 border-t pt-3">
        <p className="text-sm font-semibold">{t.detail.settings}</p>
        {c.controls}
      </div>
    </div>
  );
}

/* ───────────────────────── small building blocks */

function Toolbar({ running, onRun, speed, onSpeed, onReset, onRefill, onCopy }: {
  running: boolean; onRun: () => void; speed: number; onSpeed: (s: number) => void; onReset: () => void; onRefill: () => void; onCopy: () => void;
}) {
  const t = useT(), T = t.toolbar;
  const btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm text-white/85 hover:bg-white/10 hover:text-white";
  return (
    <div role="toolbar" aria-label={T.label} className="relative mx-auto mb-3 w-fit flex flex-nowrap md:absolute md:inset-x-3 md:bottom-4 md:mx-auto md:mb-0 md:w-fit items-center justify-center gap-0.5 rounded-full bg-[#1d2125] p-1.5 text-white shadow-lg dark:bg-[#2a2f34]">
      <button type="button" onClick={onRun} aria-label={running ? T.pause : T.resume} className={cn(btn, "bg-[var(--kyros)] font-medium text-white hover:bg-[var(--kyros)]/90")}>{running ? <><Pause className="size-4 fill-current" aria-hidden /><span className="hidden sm:inline">{T.pause}</span></> : <><Play className="size-4 fill-current" aria-hidden /><span className="hidden sm:inline">{T.resume}</span></>}</button>
      <ToggleGroup spacing={0} value={[String(speed)]} onValueChange={(val: string[]) => val[0] && onSpeed(+val[0])} aria-label={T.speed} className="rounded-full bg-white/5">
        {SPEEDS.map((s) => (
          <ToggleGroupItem key={s} value={s} className="h-9 rounded-full! px-2.5 font-cond text-white/70 hover:bg-white/10 hover:text-white data-[pressed]:bg-white data-[pressed]:text-[#1d2125]">{s}×</ToggleGroupItem>
        ))}
      </ToggleGroup>
      <span className="mx-1 h-5 w-px bg-white/15" />
      <button type="button" onClick={onReset} className={cn(btn, "px-2.5 2xl:px-3.5")} title={T.reset} aria-label={T.reset}><RotateCcw className="size-4" aria-hidden /><span className="hidden 2xl:inline">{T.reset}</span></button>
      <button type="button" onClick={onRefill} className={cn(btn, "px-2.5 2xl:px-3.5")} title={T.refill} aria-label={T.refill}><Plus className="size-4" aria-hidden /><span className="hidden 2xl:inline">{T.refillShort}</span></button>
      <button type="button" onClick={onCopy} className={cn(btn, "px-2.5 2xl:px-3.5")} title={T.copy} aria-label={T.copy}><Copy className="size-4" aria-hidden /><span className="hidden 2xl:inline">{T.copy}</span></button>
    </div>
  );
}

function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("kyros-card rounded-xl p-4 shadow-sm", className)}>{children}</div>;
}
function PanelTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  return <h2 className={cn("text-xs font-semibold uppercase tracking-[.12em] text-muted-foreground", className)}>{children}</h2>;
}
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/70 px-3 py-2">
      <p className="text-[11px] leading-tight text-muted-foreground">{label}</p>
      <p className="font-cond text-base font-semibold leading-tight whitespace-nowrap">{value}</p>
    </div>
  );
}
function Tile({ label, value, unit, sub }: { label: string; value: string; unit: string; sub?: string }) {
  return (
    <Panel className="p-3.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-cond text-[28px] font-semibold leading-none">{value}<span className="ml-1 text-sm font-normal text-muted-foreground">{unit}</span></p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </Panel>
  );
}

function Field({ label, children, stack }: { label: string; children: React.ReactNode; stack?: boolean }) {
  return (
    <label className={cn("grid items-center gap-2 text-sm", !stack && "grid-cols-[minmax(0,1fr)_96px]")}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="grid grid-cols-[9.5em_minmax(0,1fr)_3em] items-center gap-1.5">
      <span>{label}</span>
      <div className="h-2 overflow-hidden rounded bg-[var(--sig-line)]"><i className="block h-full" style={{ width: `${Math.max(0, value) * 100}%`, background: color }} /></div>
      <span className="font-cond text-right">{value.toFixed(2)}</span>
    </div>
  );
}

function ChartBox({ k, title, legend, el, onExpand, tall }: {
  k: ChartKey; title: string; legend: [string, string][]; el: (e: HTMLCanvasElement | null) => void; onExpand: (k: ChartKey) => void; tall?: boolean;
}) {
  const expandOf = useT().charts.expandOf;
  return (
    <div className="group relative rounded-lg border px-2.5 pt-2 pb-1">
      <ExpandButton onClick={() => onExpand(k)} label={expandOf(title)} className="top-1.5 right-1.5" />
      <h4 className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pr-8 text-[13px] font-semibold">
        {title}
        {legend.map(([c, l]) => (
          <i key={l} className="inline-flex items-center gap-1.5 text-xs font-normal not-italic text-muted-foreground">
            <span className="h-[3px] w-3 rounded-sm" style={{ background: `var(${c})` }} />{l}
          </i>
        ))}
      </h4>
      <div className={cn("relative", tall ? "h-[170px]" : "h-[130px]")}><canvas ref={el} className="absolute inset-0 h-full w-full" /></div>
    </div>
  );
}

function ExpandButton({ onClick, label, className }: { onClick: () => void; label: string; className?: string }) {
  const t = useT();
  return (
    <Button type="button" variant="outline" size="icon-sm" onClick={onClick} aria-label={label} title={t.charts.expand}
      className={cn("absolute top-0 right-0 z-10 rounded-full bg-background/90 opacity-70 shadow-sm backdrop-blur transition-opacity group-hover:opacity-100 focus-visible:opacity-100", className)}>
      <Expand />
    </Button>
  );
}

/** Expanded chart: same live data, bigger, with a selectable time window and a value readout under the cursor. */
function BigChart({ chart, onClose, span, onSpan, canvasRef, onHover }: {
  chart: ChartKey | null; onClose: () => void; span: string; onSpan: (s: string) => void;
  canvasRef: (el: HTMLCanvasElement | null) => void; onHover: (x: number | null) => void;
}) {
  const t = useT(), b = chart ? t.charts.big[chart] : null, legend = chart ? BIG_LEGEND[chart] : [];
  return (
    <Dialog open={!!chart} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="kyros-card gap-3 rounded-xl shadow-xl ring-0 sm:max-w-[min(1100px,calc(100%-2rem))]">
        <DialogHeader>
          <DialogTitle className="text-lg">{b?.title}</DialogTitle>
          <DialogDescription>{b?.about}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {legend.map(([c, k]) => [c, t.charts.series[k]]).map(([c, l]) => (
              <span key={l} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <span className="h-[3px] w-4 rounded-sm" style={{ background: `var(${c})` }} />{l}
              </span>
            ))}
          </div>
          <ToggleGroup spacing={0} value={[span]} onValueChange={(v: string[]) => v[0] && onSpan(v[0])} aria-label={t.charts.window} className="h-9 rounded-full bg-muted p-1">
            {WINDOWS.map(([v, l]) => (
              <ToggleGroupItem key={v} value={v} className="h-7 rounded-full! px-3 text-[13px] data-[pressed]:bg-background data-[pressed]:shadow-sm">{l || t.charts.all}</ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="relative h-[min(60vh,520px)] rounded-lg border">
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
            onPointerMove={(e) => onHover(e.nativeEvent.offsetX)} onPointerDown={(e) => onHover(e.nativeEvent.offsetX)} onPointerLeave={() => onHover(null)} />
        </div>
        <p className="text-xs text-muted-foreground">{t.charts.hint}</p>
      </DialogContent>
    </Dialog>
  );
}
