// Canvas strip charts (600 s window), drawn imperatively from the animation loop.
import { MODEL, type FredSim, type Row, type WinFeat } from "./sim";

const SPAN = 600;

function color(el: HTMLElement, v: string) {
  return getComputedStyle(el).getPropertyValue(v).trim() || "#888";
}

type Series<T> = { v: (r: T) => number | null; c: string; w?: number; a?: number; dash?: number[]; dots?: boolean; full?: boolean };
type Opt<T> = { tf: (r: T) => number; rows: T[]; ticks: number[]; log?: boolean; band?: [number, number];
  after?: (g: CanvasRenderingContext2D, X: (t: number) => number, Y: (v: number) => number, W: number, H: number, L: number, R: number) => void };

function chart<T>(cv: HTMLCanvasElement | null, now: number, series: Series<T>[], lo: number, hi: number, opt: Opt<T>) {
  if (!cv || !cv.isConnected) return;
  const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!W) return;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const C = (v: string) => color(cv, v);
  const L = 38, R = 6, T = 6, B = 16, t1 = Math.max(now, SPAN), t0 = t1 - SPAN, X = (t: number) => L + ((t - t0) / SPAN) * (W - L - R);
  const f = (v: number) => (opt.log ? Math.log10(Math.max(v, 1e-1)) : v), Y = (v: number) => T + (1 - (f(v) - f(lo)) / (f(hi) - f(lo))) * (H - T - B);
  g.font = "12px var(--font-plex-condensed), 'IBM Plex Sans Condensed', sans-serif";
  g.fillStyle = C("--sig-mute"); g.strokeStyle = C("--sig-line"); g.lineWidth = 1;
  opt.ticks.forEach((v) => { const y = Math.round(Y(v)) + 0.5; g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.fillText(String(v), 2, y + 4); });
  for (let s = Math.ceil(t0 / 120) * 120; s <= t1; s += 120) g.fillText(s + " s", X(s) - 12, H - 3);
  if (opt.band) { const [a, b] = opt.band; g.fillStyle = C("--sig-line"); g.globalAlpha = 0.6; g.fillRect(L, Y(b), W - L - R, Y(a) - Y(b)); g.globalAlpha = 1; }
  const rows = opt.rows;
  let i0 = 0; { let lo2 = 0, hi2 = rows.length; while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (opt.tf(rows[m]) < t0) lo2 = m + 1; else hi2 = m; } i0 = lo2; }
  for (const s of series) {
    g.strokeStyle = g.fillStyle = C(s.c); g.lineWidth = s.w ?? 1.5; g.globalAlpha = s.a ?? 1; g.setLineDash(s.dash ?? []);
    if (s.dots) {
      for (let i = i0; i < rows.length; i++) { const v = s.v(rows[i]); if (v != null && v > 0) g.fillRect(X(opt.tf(rows[i])), Y(Math.min(hi, v)) - 1, 1.6, 1.6); }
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
}

export type ChartCanvases = { T: HTMLCanvasElement | null; U: HTMLCanvasElement | null; R: HTMLCanvasElement | null; D: HTMLCanvasElement | null; H: HTMLCanvasElement | null };

export function drawCharts(cv: ChartCanvases, sim: FredSim) {
  const n = (i: number) => (r: Row) => r[i] as number;
  const tf = (r: Row) => r[0] as number, rows = sim.rows, now = sim.t;
  chart(cv.T, now, [{ v: n(4), c: "--sig-grey", w: 1, a: 0.6 }, { v: n(17), c: "--sig-red", w: 1.2, dash: [4, 3] }, { v: n(5), c: "--sig-blue", w: 1.8 }, { v: n(2), c: "--sig-ink", w: 1, dash: [2, 3] }], 20, 120, { tf, rows, ticks: [25, 60, 95, 120] });
  chart(cv.U, now, [{ v: n(6), c: "--sig-red" }, { v: n(10), c: "--sig-blue" }], 0, 100, { tf, rows, ticks: [0, 50, 100] });
  chart(cv.R, now, [{ v: n(9), c: "--sig-blue", w: 1 }, { v: n(8), c: "--sig-ink", dash: [2, 3] }], 0, 65, { tf, rows, ticks: [0, 20, 40, 60] });
  const ds = sim.settings.dset;
  chart(cv.D, now, [{ v: n(14), c: "--sig-blue", dots: true }, { v: (r) => (r[22] as number) || null, c: "--sig-red", w: 1.6 }, { v: n(13), c: "--sig-ink", dash: [2, 3], w: 1 }], 0, 0.8, { tf, rows, ticks: [0, 0.2, 0.4, 0.6, 0.8], band: [ds - 0.05, ds + 0.05] });
  chart<WinFeat>(cv.H, now, [{ v: (x) => x.t2, c: "--sig-blue", w: 2, full: true }], 1, 1e4, {
    tf: (x) => x.t, rows: sim.wfeat, log: true, ticks: [1, 10, 100, 1000, 10000],
    after: (g, X, Y, W, H, L, R) => {
      const red = color(cv.H!, "--sig-red"), y = Y(MODEL.ucl);
      g.strokeStyle = red; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.setLineDash([]);
      g.fillStyle = red; sim.faults.forEach((f) => { const x = X(f.start); if (x > L) { g.fillRect(x, 6, 1.5, H - 22); g.fillText("falla", x + 3, 16); } });
    },
  });
}
