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
import { drawChart, drawCharts, SPAN, type ChartCanvases, type ChartKey } from "@/lib/charts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  DEFAULT_SETTINGS, FAULTS, FNAME, FredSim, MODEL, P, WHERE,
  type Diagnosis, type FaultType, type LogEntry, type Mode, type Settings, type Zone,
} from "@/lib/sim";

const PHASE = { heatup: "calentando", extruding: "extruyendo", preform_empty: "sin preforma" } as const;
const MODES: { value: Mode; label: string }[] = [
  { value: "diameter_cascade", label: "Cascada de diámetro" },
  { value: "rpm_pid", label: "PID de rpm (firmware)" },
  { value: "open_loop", label: "Lazo abierto (duty fijo)" },
];
const FAULT_ITEMS = Object.entries(FAULTS).map(([value, label]) => ({ value: value as FaultType, label }));
const SPEEDS = ["1", "10", "30", "100"];

type Z = Exclude<Zone, "">;
/** Subsystems from top to bottom of the machine (the order the fiber flows). */
const ZONES: { zone: Z; label: string; part: string }[] = [
  { zone: "ext", label: "Extrusor", part: "Motor a pasos, engrane motriz y palanca de presión" },
  { zone: "blk", label: "Calentador", part: "Bloque, cartucho, termistor y boquilla" },
  { zone: "fan", label: "Ventiladores", part: "Dos sopladores radiales que enfrían la fibra" },
  { zone: "cam", label: "Cámara", part: "Microscopio USB y cuatro poleas de medición" },
  { zone: "spool", label: "Carrete", part: "Motor DC, caja de engranes y yugo escocés" },
];
const ZLABEL = Object.fromEntries(ZONES.map((z) => [z.zone, z.label])) as Record<Z, string>;

/** What an operator should do for each diagnosed cause (decision support, not ground truth). */
const ACTIONS: Record<FaultType, string[]> = {
  heater_degradation: ["Revisa el cartucho calefactor y su conector.", "Subir el setpoint no lo corrige: el duty ya va alto."],
  thermistor_drift: ["Recalibra o cambia el termistor.", "El bloque puede estar más caliente de lo que se lee: no subas el setpoint."],
  gearbox_wear: ["Inspecciona el engrane del carrete y la caja.", "Baja las rpm del carrete hasta reemplazarlo."],
  extruder_slip: ["Ajusta el resorte de la palanca de presión.", "Limpia el engrane motriz: la barra resbala."],
  nozzle_clog: ["Purga la boquilla: sube 5 °C y baja el extrusor.", "Si persiste, desmonta y limpia la boquilla."],
  fan_failure: ["Revisa el soplador: conector u obstrucción.", "Sin enfriamiento el diámetro se adelgaza."],
  camera_lighting: ["Limpia el lente y revisa la iluminación.", "El control de diámetro está a ciegas mientras tanto."],
  camera_miscalibration: ["Recalibra la escala de la cámara con un patrón.", "El diámetro leído no es el real."],
};

/** Expanded chart: title, full legend and what it shows. */
const BIG: Record<ChartKey, { title: string; legend: [string, string][]; about: string }> = {
  T: { title: "Temperatura del bloque (°C)", legend: [["--sig-grey", "cruda"], ["--sig-blue", "filtrada"], ["--sig-ink", "setpoint"], ["--sig-red", "real (sim)"]], about: "Lo que lee el termistor (crudo y filtrado) contra el setpoint; la línea roja es la temperatura real del gemelo." },
  U: { title: "Esfuerzo de actuadores (%)", legend: [["--sig-red", "duty calentador"], ["--sig-blue", "duty carrete"]], about: "Cuánto trabajan el calentador y el motor del carrete. Un duty que sube sin razón suele ser la primera pista de una falla." },
  R: { title: "Velocidad del carrete (rpm)", legend: [["--sig-blue", "encoder"], ["--sig-ink", "setpoint"]], about: "La velocidad medida por el encoder contra la que pide el control de diámetro." },
  D: { title: "Diámetro de la fibra (mm)", legend: [["--sig-blue", "cámara"], ["--sig-red", "real (sim)"], ["--sig-ink", "objetivo ±0.05"]], about: "Cada punto es una medición de la cámara; la banda gris es la tolerancia de ±0.05 mm." },
  H: { title: "Salud del proceso: T² EWMA (escala log)", legend: [["--sig-blue", "estadístico T²"], ["--sig-red", "límite de control"]], about: "Distancia estadística de las señales a las corridas sanas. Arriba de la línea roja de forma sostenida, el monitor declara alarma." },
};
const WINDOWS = [["120", "2 min"], ["600", "10 min"], ["1800", "30 min"], ["0", "Todo"]] as const;

type View = {
  t: number; phase: keyof typeof PHASE; yieldPct: number | null; dMass: number | null; monitor: "espera" | "normal" | "alarma";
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
    else sim.addLog(0, "Simulación reiniciada: calentando desde temperatura ambiente", "f");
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
        drawCharts(charts.cv, sim);
        const x = charts.x;
        if (x.key && x.el) drawChart(x.key, x.el, sim, { span: x.span || Math.max(sim.t, SPAN), hover: x.hover, big: true });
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
    cam: v ? (v.dCam > 0 ? `${v.dCam.toFixed(3)} mm` : "sin lectura") : "–",
    spool: v ? `${v.rpm.toFixed(1)} rpm` : "–",
  };
  const hotspots: Hotspot[] = ZONES.map((z) => ({ zone: z.zone, label: z.label, value: reading[z.zone], alert: v?.zone === z.zone }));
  const alarm = v?.monitor === "alarma";

  const canvas = charts.ref;
  const [big, setBig] = useState<ChartKey | null>(null);
  const [bigSpan, setBigSpan] = useState("600");
  useEffect(() => { charts.show(big, +bigSpan); }, [big, bigSpan, charts]);

  return (
    <div className="flex min-h-dvh flex-col shell-bg xl:h-dvh">
      {/* ── top bar: team identity on the left, theme on the right */}
      <header className="flex items-center justify-between gap-4 px-[max(2vw,16px)] pt-4 pb-3">
        <div className="flex items-center gap-3">
          <KyrosLogo className="h-8 w-auto" />
          <span className="h-8 w-px bg-foreground/15" aria-hidden />
          <div>
            <h1 className="text-lg font-bold leading-none tracking-tight">FrED 2027 <span className="text-[var(--kyros)]">Kyros</span></h1>
            <p className="mt-1 text-xs text-muted-foreground">Health Monitor · Hack-a-FrED 2027</p>
          </div>
        </div>
        <ThemeToggle />
      </header>

      <main className="grid min-h-0 flex-1 gap-4 px-[max(2vw,16px)] pb-4 md:grid-cols-2 xl:grid-cols-[minmax(290px,340px)_minmax(0,1fr)_minmax(330px,390px)]">
        {/* ── center: the machine, with clickable subsystems and the run controls */}
        <section aria-label="FrED en vivo" className="relative flex min-h-[560px] flex-col md:min-h-[640px] overflow-hidden rounded-2xl kyros-card shadow-sm md:col-span-2 xl:order-2 xl:col-span-1 xl:min-h-0">
          <div className="flex items-start justify-between gap-3 p-5 pb-0">
            <div>
              <p className="text-xs uppercase tracking-[.12em] text-muted-foreground">Gemelo en vivo</p>
              <nav aria-label="Ubicación" className="mt-2 flex w-fit items-center gap-1.5 rounded-full bg-background/80 px-3 py-1 text-sm shadow-sm ring-1 ring-foreground/5">
                <button type="button" onClick={() => select("")} className={cn("hover:underline", !selected && "font-semibold")} aria-current={selected ? undefined : "page"}>FrED 2027</button>
                {selected && <><ChevronRight className="size-3.5 text-muted-foreground" aria-hidden /><span className="font-semibold" aria-current="page">{ZLABEL[selected]}</span></>}
              </nav>
              <h2 className="mt-2 text-2xl font-semibold leading-tight">{selected ? ZLABEL[selected] : "FrED 2027"}</h2>
              <p className="mt-0.5 max-w-[34ch] text-sm text-muted-foreground">
                {selected ? ZONES.find((z) => z.zone === selected)!.part : "Toca una parte de la máquina para ver su detalle."}
              </p>
            </div>
            {selected && <Button variant="outline" size="sm" onClick={() => select("")}><Maximize2 />Ver todo</Button>}
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-4 pt-2 pb-3 md:pb-24">
            <FredFigure ref={figRef} hotspots={hotspots} selected={selected} onSelect={select}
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
                notify({ ok: true, title: "CSV copiado", text: `${s.rows.length.toLocaleString("es-MX")} filas a 10 Hz, mismo esquema que fred_sim. Pégalo en una hoja de cálculo o en Python.` });
              } catch {
                notify({ ok: false, title: "No se pudo copiar", text: "El navegador no dejó escribir en el portapapeles." });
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
                  <Button variant="ghost" size="icon-xs" aria-label="Cerrar aviso" onClick={() => setNotice(null)}><X /></Button>
                </AlertAction>
              </Alert>
            )}
          </div>
        </section>

        {/* ── left: the general picture — health, what to do, every subsystem at a glance */}
        <aside aria-label="Panorama" className="flex min-h-0 flex-col gap-3 xl:order-1 xl:overflow-y-auto">
          <Panel>
            <div className="flex items-baseline justify-between">
              <PanelTitle>Salud del proceso</PanelTitle>
              <span className="font-cond text-xs text-muted-foreground">T² {v?.t2 != null ? v.t2.toFixed(0) : "–"} / límite {MODEL.ucl.toFixed(0)}</span>
            </div>
            <p className={cn("mt-2 text-2xl font-semibold leading-tight", alarm && "text-[var(--sig-red)]")}>
              {alarm ? "Fuera de lo normal" : v?.monitor === "normal" ? "Dentro de lo normal" : "Aprendiendo el arranque"}
            </p>
            <p className="text-sm text-muted-foreground">
              {alarm ? "El monitor detectó un patrón anómalo en las señales." : v?.monitor === "normal" ? "Todas las señales coinciden con las corridas sanas." : "El monitor evalúa 3 min después de que empieza la extrusión."}
            </p>
            <div className="group relative mt-2 h-[92px]">
              <canvas ref={canvas("H")} className="absolute inset-0 h-full w-full" />
              <ExpandButton onClick={() => setBig("H")} label="Ampliar gráfica de salud" />
            </div>
          </Panel>

          {alarm && v?.diagnosis && v.diag && (
            <Panel className="ring-2 ring-[var(--sig-red)]/60">
              <PanelTitle className="text-[var(--sig-red)]">Acción recomendada</PanelTitle>
              <p className="mt-1.5 text-lg font-semibold leading-snug">{FAULTS[v.diag]}</p>
              <p className="text-sm text-muted-foreground">en {ZLABEL[WHERE[v.diag] as Z]} · similitud {v.diagnosis.sims[0][1].toFixed(2)}</p>
              {v.diagnosis.sims[1] && v.diagnosis.sims[0][1] - v.diagnosis.sims[1][1] < 0.05 && (
                <p className="mt-1.5 rounded-lg bg-muted px-2.5 py-1.5 text-[13px]">
                  Diagnóstico ajustado: también podría ser <b>{FAULTS[v.diagnosis.sims[1][0]].toLowerCase()}</b> ({v.diagnosis.sims[1][1].toFixed(2)}). Revisa ambas antes de desarmar.
                </p>
              )}
              <ol className="mt-2 grid list-decimal gap-1 pl-5 text-sm">{ACTIONS[v.diag].map((a) => <li key={a}>{a}</li>)}</ol>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => select(WHERE[v.diag!])}><ScanSearch />Ver {ZLABEL[WHERE[v.diag] as Z].toLowerCase()}</Button>
                <Button size="sm" variant="outline" onClick={() => {
                  const z = WHERE[v.diag!], s = sim(); if (!s) return;
                  const hit = s.activeFaults().filter((f) => WHERE[f.type] === z);
                  hit.forEach((f) => s.repair(f.i));
                  if (!hit.length) s.addLog(s.t, `Se revisó ${ZLABEL[z as Z].toLowerCase()} y no había falla ahí`, "a");
                  if (hit.some((f) => f.demo)) setDemoWear(false);
                }}><Wrench />Atender en la máquina</Button>
              </div>
            </Panel>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Tile label="Fibra en tolerancia" value={v?.yieldPct != null ? v.yieldPct.toFixed(1) : "–"} unit="%" />
            <Tile label="Diámetro (masa)" value={v?.dMass != null ? v.dMass.toFixed(3) : "–"} unit="mm" sub={`objetivo ${settings.dset.toFixed(2)}`} />
          </div>

          <Panel className="p-2">
            <PanelTitle className="px-2 pt-1 pb-1.5">Subsistemas</PanelTitle>
            <ul className="grid gap-0.5">
              {ZONES.map((z) => {
                const al = v?.zone === z.zone, on = selected === z.zone;
                return (
                  <li key={z.zone}>
                    <button type="button" onClick={() => select(on ? "" : z.zone)} aria-pressed={on}
                      className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted", on && "bg-muted")}>
                      <span className={cn("size-2.5 shrink-0 rounded-full", al ? "animate-pulse bg-[var(--sig-red)]" : "bg-[var(--sig-ok)]")} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{z.label}</span>
                        <span className={cn("block text-xs", al ? "text-[var(--sig-red)]" : "text-muted-foreground")}>{al ? "Revisar" : "Sin anomalías"}</span>
                      </span>
                      <span className="font-cond text-sm">{reading[z.zone]}</span>
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </aside>

        {/* ── right: the particular — one subsystem's signals and the knobs that act on it */}
        <aside aria-label="Detalle" className="flex min-h-0 flex-col xl:order-3">
          <Panel className="flex min-h-0 flex-1 flex-col gap-3 p-3">
            {/* live status, always in view above the tabs */}
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2" aria-live="polite">
              <div className={cn("flex min-w-0 items-center gap-2 rounded-lg px-3 py-2", alarm ? "bg-[var(--sig-red)] text-white" : "bg-muted/70")}>
                {alarm ? <TriangleAlert className="size-5 shrink-0 animate-pulse" aria-hidden /> : v?.monitor === "normal" ? <Activity className="size-5 shrink-0 text-[var(--sig-ok)]" aria-hidden /> : <Hourglass className="size-5 shrink-0 text-muted-foreground" aria-hidden />}
                <div className="min-w-0">
                  <p className={cn("text-[11px] leading-tight", alarm ? "text-white/80" : "text-muted-foreground")}>Monitor</p>
                  <p className="truncate text-sm font-semibold leading-tight">{alarm ? "Alarma" : v?.monitor === "normal" ? "Operación normal" : "En espera"}</p>
                </div>
              </div>
              <Stat label="Tiempo" value={v ? `${Math.round(v.t)} s` : "–"} />
              <Stat label="Fase" value={v ? PHASE[v.phase] : "–"} />
            </div>
            <Tabs value={tab} onValueChange={(t) => setTab(String(t))} className="min-h-0 flex-1">
              <TabsList className="w-full">
                <TabsTrigger value="detalle">Detalle</TabsTrigger>
                <TabsTrigger value="fallas">Simular fallas{v && v.faults.length > 0 ? ` (${v.faults.length})` : ""}</TabsTrigger>
                <TabsTrigger value="bitacora">Bitácora</TabsTrigger>
              </TabsList>

              <TabsContent value="detalle" className="min-h-0 overflow-y-auto px-1 pt-2">
                <Detail zone={selected} v={v} settings={settings} set={set} canvas={canvas} onExpand={setBig} onRefill={() => sim()?.refill()} alarmHere={!!selected && v?.zone === selected} diagnosis={v?.diagnosis ?? null} />
              </TabsContent>

              <TabsContent value="fallas" className="grid min-h-0 content-start gap-3 overflow-y-auto px-1 pt-2">
                <p className="text-[13px] text-muted-foreground">Rompe algo a propósito y mide cuánto tarda el monitor en notarlo y si acierta la causa. Lo que inyectas aquí el operador no lo ve.</p>
                <Field label="Tipo" stack>
                  <Select items={FAULT_ITEMS} value={fType} onValueChange={(val) => val && setFType(val as FaultType)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{FAULT_ITEMS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="Severidad (0.1 – 1)"><Input type="number" min={0.1} max={1} step={0.1} value={fSev} onChange={(e) => setFSev(e.target.value)} /></Field>
                <Field label="Rampa (s, 0 = escalón)"><Input type="number" min={0} max={1200} step={50} value={fRamp} onChange={(e) => setFRamp(e.target.value)} /></Field>
                <Button className="w-full" onClick={() => sim()?.inject(fType, parseFloat(fSev) || 0.8, parseFloat(fRamp) || 0)}><Zap />Inyectar falla</Button>
                <Label className="items-start gap-2 text-[13px] font-normal leading-snug">
                  <Checkbox checked={demoWear} onCheckedChange={(c: boolean) => { setDemoWear(c); sim()?.setDemoWear(c); }} className="mt-0.5" />
                  <span>Demo: desgaste gradual del engrane del carrete (rampa 300 s).</span>
                </Label>
                {v && v.faults.length > 0 && (
                  <ul className="grid gap-1.5">
                    {v.faults.map((f) => (
                      <li key={f.i} className="flex items-center justify-between gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-sm">
                        <span><b className="font-medium">{FAULTS[f.type]}</b> · {f.sev}{f.ramp ? ` en ${f.ramp} s` : ""}
                          <span className="block text-xs text-muted-foreground">{f.det != null ? `detectada en ${Math.round(f.det)} s` : "aún sin detectar"}</span></span>
                        <Button size="sm" variant="outline" onClick={() => { sim()?.repair(f.i); if (f.demo) setDemoWear(false); }}><X />Quitar</Button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">
                  Datos simulados con fred_sim v0.1 (parámetros no calibrados contra una FrED real). Monitor ajustado con 8 corridas normales; en validación: 0 falsas alarmas/h, 85 % de fallas detectadas, mediana de detección ≈ 100 s, diagnóstico ≈ 83 % (8 clases, leave-one-out). El monitor se entrenó en modo cascada a 95 °C, 0.40 mm y fan 30 %.
                </p>
              </TabsContent>

              <TabsContent value="bitacora" className="min-h-0 overflow-y-auto px-1 pt-2">
                <ul className="grid gap-2 text-sm">
                  {v?.log.map((l) => (
                    <li key={l.id} className={cn("flex gap-2.5 border-t pt-1.5", l.kind === "a" ? "text-[var(--sig-red)]" : "text-muted-foreground")}>
                      <b className="font-cond w-12 shrink-0 text-right">{Math.round(l.t)} s</b><span>{l.msg}</span>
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

function Detail({ zone, v, settings, set, canvas, onExpand, onRefill, alarmHere, diagnosis }: {
  zone: "" | Z; v: View | null; settings: Settings; set: SetFn; canvas: (k: keyof ChartCanvases) => (el: HTMLCanvasElement | null) => void; onExpand: (k: ChartKey) => void;
  onRefill: () => void; alarmHere: boolean; diagnosis: Diagnosis | null;
}) {
  const n = (x: number | undefined, d: number) => (v && x != null ? x.toFixed(d) : "–");
  const numIn = (k: "tset" | "xset" | "rset" | "fan" | "dset", step: number) => (
    <Input key={`${zone}-${k}`} type="number" step={step} defaultValue={settings[k]} onChange={(e) => set(k, parseFloat(e.target.value) || 0)} />
  );
  const content: Record<"" | Z, { stats: [string, string, string][]; charts: React.ReactNode; controls: React.ReactNode }> = {
    "": {
      stats: [["Fibra en tolerancia", v?.yieldPct != null ? v.yieldPct.toFixed(1) : "–", "%"], ["Diámetro cámara", v && v.dCam > 0 ? v.dCam.toFixed(3) : "–", "mm"], ["Preforma", n(v?.pre, 0), "mm"]],
      charts: <ChartBox title="Diámetro (mm)" legend={[["--sig-blue", "cámara"], ["--sig-red", "real (sim)"], ["--sig-ink", "objetivo ±0.05"]]} k="D" el={canvas("D")} onExpand={onExpand} tall />,
      controls: (<>
        <Field label="Modo de control" stack>
          <Select items={MODES} value={settings.mode} onValueChange={(val) => val && set("mode", val as Mode)}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{MODES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field label="Diámetro objetivo (mm)">{numIn("dset", 0.01)}</Field>
      </>),
    },
    ext: {
      stats: [["Extrusor", settings.xset.toFixed(2), "rpm"], ["Preforma restante", n(v?.pre, 0), "mm"], ["Fase", v ? PHASE[v.phase] : "–", ""]],
      charts: <ChartBox title="Diámetro (mm): un patinaje adelgaza la fibra" legend={[["--sig-blue", "cámara"], ["--sig-red", "real (sim)"]]} k="D" el={canvas("D")} onExpand={onExpand} tall />,
      controls: (<>
        <Field label="Velocidad del extrusor (rpm)">{numIn("xset", 0.05)}</Field>
        <Button variant="outline" onClick={onRefill}><Plus />Cargar preforma nueva</Button>
      </>),
    },
    blk: {
      stats: [["Bloque", n(v?.temp, 1), "°C"], ["Setpoint", settings.tset.toFixed(0), "°C"], ["Duty calentador", n(v?.hDuty, 0), "%"]],
      charts: (<>
        <ChartBox title="Temperatura (°C)" legend={[["--sig-grey", "cruda"], ["--sig-blue", "filtrada"], ["--sig-ink", "setpoint"], ["--sig-red", "real (sim)"]]} k="T" el={canvas("T")} onExpand={onExpand} />
        <ChartBox title="Esfuerzo (%)" legend={[["--sig-red", "duty calentador"], ["--sig-blue", "duty carrete"]]} k="U" el={canvas("U")} onExpand={onExpand} />
      </>),
      controls: <Field label="Setpoint de temperatura (°C)">{numIn("tset", 1)}</Field>,
    },
    fan: {
      stats: [["Ventiladores", settings.fan.toFixed(0), "%"], ["Bloque", n(v?.temp, 1), "°C"], ["Diámetro", v && v.dCam > 0 ? v.dCam.toFixed(3) : "–", "mm"]],
      charts: (<>
        <ChartBox title="Diámetro (mm)" legend={[["--sig-blue", "cámara"], ["--sig-red", "real (sim)"]]} k="D" el={canvas("D")} onExpand={onExpand} />
        <ChartBox title="Temperatura (°C)" legend={[["--sig-blue", "filtrada"], ["--sig-ink", "setpoint"]]} k="T" el={canvas("T")} onExpand={onExpand} />
      </>),
      controls: <Field label="Ventiladores (%)">{numIn("fan", 5)}</Field>,
    },
    cam: {
      stats: [["Diámetro", v && v.dCam > 0 ? v.dCam.toFixed(3) : "–", "mm"], ["Frames válidos", n(v?.camOk, 0), "%"], ["Objetivo", settings.dset.toFixed(2), "mm"]],
      charts: <ChartBox title="Diámetro (mm)" legend={[["--sig-blue", "cámara"], ["--sig-red", "real (sim)"], ["--sig-ink", "objetivo ±0.05"]]} k="D" el={canvas("D")} onExpand={onExpand} tall />,
      controls: <Field label="Diámetro objetivo (mm)">{numIn("dset", 0.01)}</Field>,
    },
    spool: {
      stats: [["Carrete", n(v?.rpm, 1), "rpm"], ["Corriente", n(v?.cur, 2), "A"], ["Duty", n(v?.sDuty, 0), "%"]],
      charts: (<>
        <ChartBox title="Carrete (rpm)" legend={[["--sig-blue", "encoder"], ["--sig-ink", "setpoint"]]} k="R" el={canvas("R")} onExpand={onExpand} />
        <ChartBox title="Esfuerzo (%)" legend={[["--sig-red", "duty calentador"], ["--sig-blue", "duty carrete"]]} k="U" el={canvas("U")} onExpand={onExpand} />
      </>),
      controls: (<>
        <Field label="Setpoint del carrete (rpm)">{numIn("rset", 1)}</Field>
        <Field label="Modo de control" stack>
          <Select items={MODES} value={settings.mode} onValueChange={(val) => val && set("mode", val as Mode)}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{MODES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Label className="items-start gap-2 text-[13px] font-normal leading-snug">
          <Checkbox checked={settings.ff} onCheckedChange={(c: boolean) => set("ff", c)} className="mt-0.5" />
          <span>Feed-forward en el PID del carrete (mejora propuesta)</span>
        </Label>
      </>),
    },
  };
  const c = content[zone];
  return (
    <div className="grid gap-3">
      <div>
        <p className="text-xs uppercase tracking-[.12em] text-muted-foreground">{zone ? "Subsistema" : "Proceso completo"}</p>
        <h3 className="text-xl font-semibold">{zone ? ZLABEL[zone] : "Toda la línea"}</h3>
      </div>
      {alarmHere && (
        <p className="rounded-lg bg-[var(--sig-red)] px-3 py-2 text-sm font-medium text-white">El monitor apunta a este subsistema.</p>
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
          <b>Variables que más se salieron</b>
          {diagnosis.top.map(([k, s]) => <Bar key={k} label={FNAME[k]} value={s} color="var(--sig-blue)" />)}
        </div>
      )}
      <div className="grid gap-2 border-t pt-3">
        <p className="text-sm font-semibold">Ajustes</p>
        {c.controls}
      </div>
    </div>
  );
}

/* ───────────────────────── small building blocks */

function Toolbar({ running, onRun, speed, onSpeed, onReset, onRefill, onCopy }: {
  running: boolean; onRun: () => void; speed: number; onSpeed: (s: number) => void; onReset: () => void; onRefill: () => void; onCopy: () => void;
}) {
  const btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm text-white/85 hover:bg-white/10 hover:text-white";
  return (
    <div role="toolbar" aria-label="Simulación" className="relative mx-auto mb-3 w-fit flex flex-nowrap md:absolute md:inset-x-3 md:bottom-4 md:mx-auto md:mb-0 md:w-fit items-center justify-center gap-0.5 rounded-full bg-[#1d2125] p-1.5 text-white shadow-lg dark:bg-[#2a2f34]">
      <button type="button" onClick={onRun} aria-label={running ? "Pausa" : "Continuar"} className={cn(btn, "bg-[var(--kyros)] font-medium text-white hover:bg-[var(--kyros)]/90")}>{running ? <><Pause className="size-4 fill-current" aria-hidden /><span className="hidden sm:inline">Pausa</span></> : <><Play className="size-4 fill-current" aria-hidden /><span className="hidden sm:inline">Continuar</span></>}</button>
      <ToggleGroup spacing={0} value={[String(speed)]} onValueChange={(val: string[]) => val[0] && onSpeed(+val[0])} aria-label="Velocidad" className="rounded-full bg-white/5">
        {SPEEDS.map((s) => (
          <ToggleGroupItem key={s} value={s} className="h-9 rounded-full! px-2.5 font-cond text-white/70 hover:bg-white/10 hover:text-white data-[pressed]:bg-white data-[pressed]:text-[#1d2125]">{s}×</ToggleGroupItem>
        ))}
      </ToggleGroup>
      <span className="mx-1 h-5 w-px bg-white/15" />
      <button type="button" onClick={onReset} className={cn(btn, "px-2.5 2xl:px-3.5")} title="Reiniciar" aria-label="Reiniciar"><RotateCcw className="size-4" aria-hidden /><span className="hidden 2xl:inline">Reiniciar</span></button>
      <button type="button" onClick={onRefill} className={cn(btn, "px-2.5 2xl:px-3.5")} title="Cargar preforma nueva" aria-label="Cargar preforma nueva"><Plus className="size-4" aria-hidden /><span className="hidden 2xl:inline">Preforma</span></button>
      <button type="button" onClick={onCopy} className={cn(btn, "px-2.5 2xl:px-3.5")} title="Copiar CSV" aria-label="Copiar CSV"><Copy className="size-4" aria-hidden /><span className="hidden 2xl:inline">Copiar CSV</span></button>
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
  return (
    <div className="group relative rounded-lg border px-2.5 pt-2 pb-1">
      <ExpandButton onClick={() => onExpand(k)} label={`Ampliar ${title}`} className="top-1.5 right-1.5" />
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
  return (
    <Button type="button" variant="outline" size="icon-sm" onClick={onClick} aria-label={label} title="Ampliar"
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
  const b = chart ? BIG[chart] : null;
  return (
    <Dialog open={!!chart} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="kyros-card gap-3 rounded-xl shadow-xl ring-0 sm:max-w-[min(1100px,calc(100%-2rem))]">
        <DialogHeader>
          <DialogTitle className="text-lg">{b?.title}</DialogTitle>
          <DialogDescription>{b?.about}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {b?.legend.map(([c, l]) => (
              <span key={l} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                <span className="h-[3px] w-4 rounded-sm" style={{ background: `var(${c})` }} />{l}
              </span>
            ))}
          </div>
          <ToggleGroup spacing={0} value={[span]} onValueChange={(v: string[]) => v[0] && onSpan(v[0])} aria-label="Ventana de tiempo" className="h-9 rounded-full bg-muted p-1">
            {WINDOWS.map(([v, l]) => (
              <ToggleGroupItem key={v} value={v} className="h-7 rounded-full! px-3 text-[13px] data-[pressed]:bg-background data-[pressed]:shadow-sm">{l}</ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="relative h-[min(60vh,520px)] rounded-lg border">
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
            onPointerMove={(e) => onHover(e.nativeEvent.offsetX)} onPointerDown={(e) => onHover(e.nativeEvent.offsetX)} onPointerLeave={() => onHover(null)} />
        </div>
        <p className="text-xs text-muted-foreground">Pasa el cursor (o el dedo) sobre la gráfica para leer los valores exactos en ese instante. Sigue en vivo mientras corre la simulación; pausa para inspeccionar con calma.</p>
      </DialogContent>
    </Dialog>
  );
}
