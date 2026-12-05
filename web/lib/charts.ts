// Canvas strip charts, drawn imperatively from the animation loop.
// Each chart is a spec (series + range); it can be drawn small (600 s window) or expanded (any window, with a hover readout).
import { MODEL, type FredSim, type Row, type WinFeat } from "./sim";
import type { Dict } from "./i18n/core";

/** Text the charts draw (series names, the fault marker), from the current language. */
export type ChartText = Dict["charts"];

export const SPAN = 600;

function color(el: HTMLElement, v: string) {
  return getComputedStyle(el).getPropertyValue(v).trim() || "#888";
}

type Series<T> = { v: (r: T) => number | null; c: string; label: string; w?: number; a?: number; dash?: number[]; dots?: boolean; full?: boolean; digits?: number };
type Opt<T> = { tf: (r: T) => number; rows: T[]; ticks: number[]; log?: boolean; band?: [number, number]; unit?: string;
  after?: (g: CanvasRenderingContext2D, X: (t: number) => number, Y: (v: number) => number, W: number, H: number, L: number, R: number) => void };
type Draw = { span: number; hover?: number | null; big?: boolean };

/** index of the first row with time ≥ t */
function lowerBound<T>(rows: T[], tf: (r: T) => number, t: number) {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (tf(rows[m]) < t) lo = m + 1; else hi = m; }
  return lo;
}

function chart<T>(cv: HTMLCanvasElement | null, now: number, series: Series<T>[], lo: number, hi: number, opt: Opt<T>, d: Draw) {
  if (!cv || !cv.isConnected) return;
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!W) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const C = (v: string) => color(cv, v);
  const span = d.span, fs = d.big ? 13 : 12;
  const L = d.big ? 52 : 38, R = d.big ? 12 : 6, T = 6, B = d.big ? 22 : 16, t1 = Math.max(now, span), t0 = t1 - span, X = (t: number) => L + ((t - t0) / span) * (W - L - R);
  const f = (v: number) => (opt.log ? Math.log10(Math.max(v, 1e-1)) : v), Y = (v: number) => T + (1 - (f(v) - f(lo)) / (f(hi) - f(lo))) * (H - T - B);
  g.font = `${fs}px var(--font-plex-condensed), 'IBM Plex Sans Condensed', sans-serif`;
  g.fillStyle = C("--sig-mute"); g.strokeStyle = C("--sig-line"); g.lineWidth = 1;
  opt.ticks.forEach((v) => { const y = Math.round(Y(v)) + 0.5; g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.fillText(String(v), 2, y + 4); });
  const step = span <= 180 ? 30 : span <= 900 ? 120 : span <= 2400 ? 300 : 600;
  for (let s = Math.ceil(t0 / step) * step; s <= t1; s += step) g.fillText(s + " s", X(s) - 12, H - 4);
  if (opt.band) { const [a, b] = opt.band; g.fillStyle = C("--sig-line"); g.globalAlpha = 0.6; g.fillRect(L, Y(b), W - L - R, Y(a) - Y(b)); g.globalAlpha = 1; }
  const rows = opt.rows, i0 = lowerBound(rows, opt.tf, t0);
  for (const s of series) {
    g.strokeStyle = g.fillStyle = C(s.c); g.lineWidth = (s.w ?? 1.5) * (d.big ? 1.15 : 1); g.globalAlpha = s.a ?? 1; g.setLineDash(s.dash ?? []);
    if (s.dots) {
      const r = d.big ? 2 : 1.6;
      for (let i = i0; i < rows.length; i++) { const v = s.v(rows[i]); if (v != null && v > 0) g.fillRect(X(opt.tf(rows[i])), Y(Math.min(hi, v)) - 1, r, r); }
    } else {
      g.beginPath(); let pen = false, lastX = -1;
      for (let i = i0; i < rows.length; i++) {
        const v = s.v(rows[i]); if (v == null || isNaN(v)) { pen = false; continue; }
        const x = X(opt.tf(rows[i])); if (pen && x - lastX < 0.5 && !s.full) continue;
        const y = Y(Math.max(lo, Math.min(hi, v))); if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; lastX = x;
      }
      g.stroke();
    }
    g.globalAlpha = 1; g.setLineDash([]);
  }
  opt.after?.(g, X, Y, W, H, L, R);

  // hover readout: vertical cursor + the value of every series at that instant
  const hx = d.hover;
  if (hx == null || hx < L || hx > W - R || !rows.length) return;
  const th = t0 + ((hx - L) / (W - L - R)) * span;
  let k = lowerBound(rows, opt.tf, th);
  if (k >= rows.length) k = rows.length - 1;
  if (k > 0 && Math.abs(opt.tf(rows[k - 1]) - th) < Math.abs(opt.tf(rows[k]) - th)) k--;
  const tr = opt.tf(rows[k]);
  if (tr < t0 || tr > t1) return;
  const x = Math.round(X(tr)) + 0.5;
  g.strokeStyle = C("--sig-ink"); g.globalAlpha = 0.5; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, T); g.lineTo(x, H - B); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  const lines: [string, string, string][] = [["", `t = ${tr.toFixed(1)} s`, ""]];
  for (const s of series) {
    const v = s.v(rows[k]);
    if (v == null || isNaN(v) || (s.dots && v <= 0)) { lines.push([s.c, s.label, "—"]); continue; }
    g.fillStyle = C(s.c); g.beginPath(); g.arc(x, Y(Math.max(lo, Math.min(hi, v))), 3.5, 0, 7); g.fill();
    lines.push([s.c, s.label, v.toFixed(s.digits ?? 2) + (opt.unit ? " " + opt.unit : "")]);
  }
  const lh = fs + 6, pad = 8, wLab = Math.max(...lines.map((l) => g.measureText(l[1]).width)), wVal = Math.max(...lines.map((l) => g.measureText(l[2]).width));
  const bw = pad * 2 + 14 + wLab + 14 + wVal, bh = pad * 2 + lines.length * lh - 4;
  let bx = x + 12; if (bx + bw > W - R) bx = x - 12 - bw;
  const by = T + 4;
  g.fillStyle = C("--popover"); g.strokeStyle = C("--sig-line"); g.globalAlpha = 0.96;
  g.beginPath(); g.roundRect(bx, by, bw, bh, 8); g.fill(); g.stroke(); g.globalAlpha = 1;
  lines.forEach(([c, lab, val], i) => {
    const y = by + pad + i * lh + fs - 2;
    if (c) { g.fillStyle = C(c); g.fillRect(bx + pad, y - fs / 2 - 1, 9, 3); }
    g.fillStyle = C(i ? "--sig-mute" : "--sig-ink"); g.fillText(lab, bx + pad + (c ? 14 : 0), y);
    g.fillStyle = C("--sig-ink"); g.fillText(val, bx + bw - pad - g.measureText(val).width, y);
  });
}

export type ChartKey = "T" | "U" | "R" | "D" | "H";
export type ChartCanvases = Record<ChartKey, HTMLCanvasElement | null>;

const n = (i: number) => (r: Row) => r[i] as number;
const tf = (r: Row) => r[0] as number;

/** One chart drawn into one canvas. */
export function drawChart(key: ChartKey, el: HTMLCanvasElement | null, sim: FredSim, tx: ChartText, d: Draw = { span: SPAN }) {
  const rows = sim.rows, now = sim.t, S = tx.series;
  switch (key) {
    case "T": return chart(el, now, [
      { v: n(4), c: "--sig-grey", label: S.raw, w: 1, a: 0.6, digits: 1 }, { v: n(17), c: "--sig-red", label: S.real, w: 1.2, dash: [4, 3], digits: 1 },
      { v: n(5), c: "--sig-blue", label: S.filtered, w: 1.8, digits: 1 }, { v: n(2), c: "--sig-ink", label: S.setpoint, w: 1, dash: [2, 3], digits: 0 },
    ], 20, 120, { tf, rows, ticks: [25, 60, 95, 120], unit: "°C" }, d);
    case "U": return chart(el, now, [
      { v: n(6), c: "--sig-red", label: S.heaterDuty, digits: 1 }, { v: n(10), c: "--sig-blue", label: S.spoolDuty, digits: 1 },
    ], 0, 100, { tf, rows, ticks: [0, 50, 100], unit: "%" }, d);
    case "R": return chart(el, now, [
      { v: n(9), c: "--sig-blue", label: S.encoder, w: 1, digits: 1 }, { v: n(8), c: "--sig-ink", label: S.setpoint, dash: [2, 3], digits: 1 },
    ], 0, 65, { tf, rows, ticks: [0, 20, 40, 60], unit: "rpm" }, d);
    case "D": {
      const ds = sim.settings.dset;
      return chart(el, now, [
        { v: n(14), c: "--sig-blue", label: S.camera, dots: true, digits: 3 }, { v: (r) => (r[22] as number) || null, c: "--sig-red", label: S.real, w: 1.6, digits: 3 },
        { v: n(13), c: "--sig-ink", label: S.target, dash: [2, 3], w: 1, digits: 2 },
      ], 0, 0.8, { tf, rows, ticks: [0, 0.2, 0.4, 0.6, 0.8], band: [ds - 0.05, ds + 0.05], unit: "mm" }, d);
    }
    case "H": return chart<WinFeat>(el, now, [{ v: (x) => x.t2, c: "--sig-blue", label: "T² EWMA", w: 2, full: true, digits: 1 }], 1, 1e4, {
      tf: (x) => x.t, rows: sim.wfeat, log: true, ticks: [1, 10, 100, 1000, 10000],
      after: (g, X, Y, W, H, L, R) => {
        const red = color(el!, "--sig-red"), y = Y(MODEL.ucl);
        g.strokeStyle = red; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.setLineDash([]);
        g.fillStyle = red; sim.faults.forEach((f) => { const x = X(f.start); if (x > L) { g.fillRect(x, 6, 1.5, H - 22); g.fillText(tx.fault, x + 3, 16); } });
      },
    }, d);
  }
}

export function drawCharts(cv: ChartCanvases, sim: FredSim, tx: ChartText) {
  (Object.keys(cv) as ChartKey[]).forEach((k) => drawChart(k, cv[k], sim, tx));
}
