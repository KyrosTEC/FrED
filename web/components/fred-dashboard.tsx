"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FredFigure, type FigureHandle } from "@/components/fred-figure";
import { ThemeToggle } from "@/components/theme-toggle";
import { drawCharts, type ChartCanvases } from "@/lib/charts";
import {
  DEFAULT_SETTINGS, FAULTS, FNAME, FredSim, MODEL, P, ZONE_NAME,
  type Diagnosis, type FaultType, type LogEntry, type Mode, type Settings,
} from "@/lib/sim";

const PHASE = { heatup: "calentando", extruding: "extruyendo", preform_empty: "sin preforma" } as const;
const MODES: { value: Mode; label: string }[] = [
  { value: "diameter_cascade", label: "Cascada de diámetro" },
  { value: "rpm_pid", label: "PID de rpm (firmware)" },
  { value: "open_loop", label: "Lazo abierto (duty fijo)" },
];
const FAULT_ITEMS = Object.entries(FAULTS).map(([value, label]) => ({ value: value as FaultType, label }));
const SPEEDS = ["1", "10", "30", "100"];

type View = {
  t: number; phase: keyof typeof PHASE; yieldPct: number | null; dMass: number | null; monitor: "espera" | "normal" | "alarma";
  temp: number; pre: number; dCam: number; rpm: number; cur: number; zone: string;
  faults: ReturnType<FredSim["activeFaults"]>; log: LogEntry[]; diagnosis: Diagnosis | null;
};

function viewOf(sim: FredSim): View {
  const last = sim.wfeat.at(-1), row = sim.rows.at(-1);
  return {
    t: sim.t, phase: sim.phase, yieldPct: sim.len > 0 ? (100 * sim.lenOk) / sim.len : null,
    dMass: sim.mbLast > 0 && sim.phase === "extruding" ? sim.mbLast : null,
    monitor: sim.alarm ? "alarma" : last && last.t2 != null ? "normal" : "espera",
    temp: sim.tf, pre: sim.pre, dCam: row ? (row[14] as number) : 0, rpm: sim.rpmM, cur: sim.out.cur, zone: sim.zone(),
    faults: sim.activeFaults(), log: sim.log.slice(0, 60), diagnosis: sim.alarm ? sim.diagnosis : null,
  };
}

export function FredDashboard() {
  const simRef = useRef<FredSim | null>(null);
  const figRef = useRef<FigureHandle | null>(null);
  const cv = useRef<ChartCanvases>({ T: null, U: null, R: null, D: null, H: null });
  const [view, setView] = useState<View | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(30);
  const [fType, setFType] = useState<FaultType>("heater_degradation");
  const [fSev, setFSev] = useState("0.8");
  const [fRamp, setFRamp] = useState("0");
  const [demoWear, setDemoWear] = useState(false);
  const [copyMsg, setCopyMsg] = useState<string | null>(null);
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
        drawCharts(cv.current, sim);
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
  }, [newSim]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v }));
  const num = (k: "tset" | "xset" | "rset" | "fan" | "dset") => (e: React.ChangeEvent<HTMLInputElement>) => set(k, parseFloat(e.target.value) || 0);

  const sim = () => simRef.current;
  const v = view;
  const kpi = (label: string, value: React.ReactNode, tone?: "al" | "ok") => (
    <div className="grid">
      <span className="text-[13px] text-[#aab2b8]">{label}</span>
      <b className={`font-cond whitespace-nowrap text-[clamp(20px,2.2vw,28px)] font-semibold leading-tight ${tone === "al" ? "text-[#ff7a62]" : tone === "ok" ? "text-[#8fd6ad]" : ""}`}>{value}</b>
    </div>
  );

  return (
    <>
      <header className="grid items-end gap-x-7 gap-y-3 bg-[var(--band)] px-[max(3vw,16px)] py-[18px] text-[var(--band-ink)] lg:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <h1 className="text-[clamp(26px,3.2vw,38px)] font-bold leading-none tracking-tight">FrED Health Monitor</h1>
          <p className="mt-1 max-w-[62ch] text-sm text-[#b9c0c5]">Gemelo de la FrED con su firmware y monitor estadístico (Hotelling T² + EWMA). Inyecta una falla y mira cuánto tarda en detectarla.</p>
          <ThemeToggle />
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(7.5em,1fr))] gap-x-[22px] gap-y-1 lg:grid-cols-[repeat(5,auto)]" aria-live="polite">
          {kpi("Tiempo sim", v ? `${Math.round(v.t)} s` : "–")}
          {kpi("Fase", v ? PHASE[v.phase] : "–")}
          {kpi("Fibra en tolerancia", v?.yieldPct != null ? `${v.yieldPct.toFixed(1)} %` : "–")}
          {kpi("Diámetro cámara", v?.dMass != null ? `${v.dMass.toFixed(3)} mm` : "–")}
          {kpi("Monitor", v ? (v.monitor === "alarma" ? "ALARMA" : v.monitor === "normal" ? "normal" : "en espera") : "–", v?.monitor === "alarma" ? "al" : v?.monitor === "normal" ? "ok" : undefined)}
        </div>
      </header>

      <main className="grid gap-4 px-[max(3vw,16px)] pt-4 pb-7 md:grid-cols-[270px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_320px]">
        <Card size="sm" className="self-start gap-2 xl:sticky xl:top-3" aria-label="Esquema de la FrED en vivo">
          <CardContent>
            <FredFigure ref={figRef} className="mx-auto max-w-[300px]" />
            <dl className="mt-1 grid grid-cols-2 gap-x-2.5 gap-y-0.5 text-[13px]">
              {[
                ["bloque", v ? `${v.temp.toFixed(1)} °C` : "–"], ["preforma", v ? `${v.pre.toFixed(0)} mm` : "–"],
                ["ventiladores", `${settings.fan} %`], ["diámetro", v ? (v.dCam > 0 ? `${v.dCam.toFixed(3)} mm` : "sin lectura") : "–"],
                ["carrete", v ? `${v.rpm.toFixed(1)} rpm` : "–"], ["corriente", v ? `${v.cur.toFixed(2)} A` : "–"],
              ].map(([k, val]) => (
                <div key={k} className="flex justify-between gap-1.5 border-t pt-0.5">
                  <dt className="text-muted-foreground">{k}</dt><dd className="font-cond font-semibold">{val}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1.5 min-h-[1.2em] text-[13px] font-semibold text-[var(--sig-red)]" aria-live="polite">
              {v?.zone ? `Revisar: ${ZONE_NAME[v.zone as keyof typeof ZONE_NAME]}` : ""}
            </p>
          </CardContent>
        </Card>

        <section className="grid content-start gap-2" aria-label="Señales">
          <ChartCard title="Temperatura (°C)" legend={[["--sig-grey", "cruda"], ["--sig-blue", "filtrada"], ["--sig-ink", "setpoint"], ["--sig-red", "bloque real (sim)"]]} canvas={(el) => (cv.current.T = el)} />
          <ChartCard title="Esfuerzo de actuadores (%)" legend={[["--sig-red", "duty calentador"], ["--sig-blue", "duty carrete"]]} canvas={(el) => (cv.current.U = el)} />
          <ChartCard title="Carrete (rpm)" legend={[["--sig-blue", "encoder"], ["--sig-ink", "setpoint"]]} canvas={(el) => (cv.current.R = el)} />
          <ChartCard title="Diámetro (mm)" legend={[["--sig-blue", "cámara"], ["--sig-red", "real (sim)"], ["--sig-ink", "objetivo ±0.05"]]} canvas={(el) => (cv.current.D = el)} tall />
          <ChartCard title="Salud: T² EWMA (escala log)" legend={[["--sig-blue", "estadístico"], ["--sig-red", "límite de control (de datos normales)"]]} canvas={(el) => (cv.current.H = el)} />
        </section>

        <aside className="grid content-start gap-3 md:col-span-2 md:grid-cols-[repeat(auto-fit,minmax(280px,1fr))] xl:col-span-1 xl:grid-cols-1">
          <Card size="sm">
            <CardHeader><CardTitle>Simulación</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => setRunning((r) => !r)}>{running ? "Pausa" : "Continuar"}</Button>
                <ToggleGroup variant="outline" spacing={0} value={[String(speed)]} onValueChange={(val: string[]) => val[0] && setSpeed(+val[0])} aria-label="Velocidad">
                  {SPEEDS.map((s) => <ToggleGroupItem key={s} value={s} className="font-cond">{s}×</ToggleGroupItem>)}
                </ToggleGroup>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => { newSim(settings, false); setDemoWear(false); setCopyMsg(null); }}>Reiniciar</Button>
                <Button variant="outline" onClick={() => sim()?.refill()}>Nueva preforma</Button>
                <Button variant="outline" onClick={async () => {
                  const s = sim(); if (!s) return;
                  try { await navigator.clipboard.writeText(s.csv()); setCopyMsg(`${s.rows.length} filas copiadas (10 Hz, mismo esquema que fred_sim).`); }
                  catch { setCopyMsg("El navegador no dejó copiar al portapapeles."); }
                }}>Copiar CSV</Button>
              </div>
              <p className="text-[13px] text-muted-foreground">{copyMsg ?? "El monitor se entrenó en modo cascada a 95 °C, 0.40 mm y fan 30 %. Si cambias eso, saldrá de su distribución normal."}</p>
            </CardContent>
          </Card>

          <Card size="sm">
            <CardHeader><CardTitle>Inyectar falla</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              <Field label="Tipo" stack>
                <Select items={FAULT_ITEMS} value={fType} onValueChange={(val) => val && setFType(val as FaultType)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{FAULT_ITEMS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Severidad"><Input type="number" min={0.1} max={1} step={0.1} value={fSev} onChange={(e) => setFSev(e.target.value)} /></Field>
              <Field label="Rampa (s, 0 = escalón)"><Input type="number" min={0} max={1200} step={50} value={fRamp} onChange={(e) => setFRamp(e.target.value)} /></Field>
              <Button className="w-full" onClick={() => sim()?.inject(fType, parseFloat(fSev) || 0.8, parseFloat(fRamp) || 0)}>Inyectar ahora</Button>
              <Label className="items-start gap-2 text-[13px] font-normal leading-snug">
                <Checkbox checked={demoWear} onCheckedChange={(c: boolean) => { setDemoWear(c); sim()?.setDemoWear(c); }} className="mt-0.5" />
                <span>Demo: desgaste gradual del engrane del carrete (rampa 300 s). Apágalo para que las fallas que inyectes se diagnostiquen solas.</span>
              </Label>
              {v && v.faults.length > 0 && (
                <ul className="grid gap-1.5">
                  {v.faults.map((f) => (
                    <li key={f.i} className="flex items-center justify-between gap-2 border-l-[3px] border-[var(--sig-red)] pl-2 text-sm">
                      <span>{FAULTS[f.type]} · {f.sev}{f.ramp ? ` en ${f.ramp} s` : ""}{f.det != null ? ` · detectada en ${Math.round(f.det)} s` : ""}</span>
                      <Button size="sm" variant="outline" onClick={() => { sim()?.repair(f.i); if (f.demo) setDemoWear(false); }}>Reparar</Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card size="sm">
            <CardHeader><CardTitle>Bitácora y diagnóstico</CardTitle></CardHeader>
            <CardContent>
              <ul className="grid max-h-[300px] gap-2 overflow-auto text-sm">
                {v?.log.map((l) => (
                  <li key={l.id} className={`border-t pt-1.5 ${l.kind === "a" ? "text-[var(--sig-red)]" : "text-muted-foreground"}`}>
                    <b className="font-cond">{Math.round(l.t)} s </b>{l.msg}
                  </li>
                ))}
              </ul>
              {v?.diagnosis && (
                <div className="mt-2 grid gap-1 text-[13px]">
                  <b>Diagnóstico probable</b>
                  {v.diagnosis.sims.map(([k, s]) => <Bar key={k} label={FAULTS[k]} value={s} color="var(--sig-red)" />)}
                  <b className="mt-1.5">Variables que más contribuyen</b>
                  {v.diagnosis.top.map(([c, s]) => <Bar key={c} label={FNAME[c]} value={s} color="var(--sig-blue)" />)}
                </div>
              )}
            </CardContent>
          </Card>

          <Card size="sm">
            <CardHeader><CardTitle>Proceso</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              <Field label="Modo de control" stack>
                <Select items={MODES} value={settings.mode} onValueChange={(val) => val && set("mode", val as Mode)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{MODES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Setpoint temperatura (°C)"><Input type="number" step={1} defaultValue={settings.tset} onChange={num("tset")} /></Field>
              <Field label="Diámetro objetivo (mm)"><Input type="number" step={0.01} defaultValue={settings.dset} onChange={num("dset")} /></Field>
              <Field label="Setpoint carrete (rpm)"><Input type="number" step={1} defaultValue={settings.rset} onChange={num("rset")} /></Field>
              <Field label="Extrusor (rpm)"><Input type="number" step={0.05} defaultValue={settings.xset} onChange={num("xset")} /></Field>
              <Field label="Ventilador (%)"><Input type="number" step={5} defaultValue={settings.fan} onChange={num("fan")} /></Field>
              <Label className="items-start gap-2 text-[13px] font-normal leading-snug">
                <Checkbox checked={settings.ff} onCheckedChange={(c: boolean) => set("ff", c)} className="mt-0.5" />
                <span>Feed-forward en el PID del carrete (mejora propuesta)</span>
              </Label>
            </CardContent>
          </Card>
        </aside>
      </main>

      <footer className="px-[max(3vw,16px)] pb-7 text-[13px] text-muted-foreground">
        Datos simulados con fred_sim v0.1 (parámetros no calibrados contra una FrED real). Monitor ajustado con 8 corridas normales; en validación: 0 falsas alarmas/h, 85 % de fallas detectadas, mediana de detección ≈ 100 s, diagnóstico ≈ 83 % (8 clases, leave-one-out). Límite de control T² = {MODEL.ucl.toFixed(1)}.
        <details className="mt-1.5">
          <summary className="cursor-pointer">Qué significa cada falla</summary>
          <ul className="mt-1 list-disc pl-5">{FAULT_ITEMS.map((f) => <li key={f.value}><b>{f.label}</b> ({f.value})</li>)}</ul>
        </details>
      </footer>
    </>
  );
}

function Field({ label, children, stack }: { label: string; children: React.ReactNode; stack?: boolean }) {
  return (
    <label className={`grid items-center gap-2 text-sm ${stack ? "" : "grid-cols-[minmax(0,1fr)_92px]"}`}>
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

function ChartCard({ title, legend, canvas, tall }: { title: string; legend: [string, string][]; canvas: (el: HTMLCanvasElement | null) => void; tall?: boolean }) {
  return (
    <Card size="sm" className="gap-1 py-2">
      <CardContent className="px-2.5">
        <h3 className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 text-[13px] font-semibold">
          {title}
          {legend.map(([c, l]) => (
            <i key={l} className="inline-flex items-center gap-1.5 font-normal not-italic text-muted-foreground">
              <span className="h-[3px] w-3.5 rounded-sm" style={{ background: `var(${c})` }} />{l}
            </i>
          ))}
        </h3>
        <div className={`relative ${tall ? "h-[150px]" : "h-[118px]"}`}><canvas ref={canvas} className="absolute inset-0 h-full w-full" /></div>
      </CardContent>
    </Card>
  );
}
