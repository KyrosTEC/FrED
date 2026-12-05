// FrED digital twin + health monitor, ported from the single-file dashboard.
// Plant mirrors fred_sim/plant.py, controllers mirror the firmware, the monitor mirrors
// fred_sim/features.py + analysis/health_monitor.py and uses the exported monitor_model.json.
import MODEL_JSON from "./monitor_model.json";

export type Model = {
  cols: string[]; med: number[]; scale: number[]; icov: number[][]; ucl: number; lam: number; persist: number;
  warmup_s: number; win_s: number; centroids: Record<string, number[]>;
};
export const MODEL = MODEL_JSON as unknown as Model;

export const FAULTS = {
  heater_degradation: "Calentador pierde potencia",
  thermistor_drift: "Termistor lee bajo",
  gearbox_wear: "Desgaste del engrane del carrete",
  extruder_slip: "Patinaje del engrane del extrusor",
  nozzle_clog: "Obstrucción parcial",
  fan_failure: "Ventilador detenido",
  camera_lighting: "Iluminación / lente sucio",
  camera_miscalibration: "Cámara descalibrada",
} as const;
export type FaultType = keyof typeof FAULTS;

export const FNAME: Record<string, string> = {
  heater_duty_mean: "duty calentador", temp_err_mean: "error temp.", temp_std: "variación temp.", temp_spike_rate: "picos termistor",
  spool_duty_mean: "duty carrete", spool_rpm_err: "error rpm", spool_rpm_std: "ripple rpm", current_mean: "corriente",
  current_std: "ripple corriente", diam_med: "diámetro", diam_iqr: "dispersión diám.", diam_err: "error diámetro",
  cam_valid_ratio: "frames válidos", massbal_ratio: "balance de masa",
};

export type Zone = "" | "blk" | "ext" | "fan" | "cam" | "spool";
export const WHERE: Record<FaultType, Zone> = {
  heater_degradation: "blk", thermistor_drift: "blk", gearbox_wear: "spool", extruder_slip: "ext",
  nozzle_clog: "blk", fan_failure: "fan", camera_lighting: "cam", camera_miscalibration: "cam",
};
export const ZONE_NAME: Record<Exclude<Zone, "">, string> = {
  blk: "bloque calefactor", ext: "extrusor", fan: "ventiladores", cam: "cámara y poleas", spool: "carrete y caja de engranes",
};

// parameters (fred_sim/params.py)
export const P = {
  pmax: 40, C: 24, G: 0.2, Gf: 0.04, amb: 25, stau: 3, cutO: 105, cutC: 95,
  r0: 1e5, beta: 3977, t0: 298.15, rf: 1e5, vs: 3.3, lsb: 3.3 / 1023, nlsb: 1.5, spike: 0.004,
  pd: 11, dpre: 7, plen: 300, soft: 82, softw: 3.5,
  ds: 15.2, gear: 28 / 25, W: 40, pf: 0.7, mtau: 0.12, slope: 2.5377984045767166, icpt: -51.304312538704494, stall: 20, fric: 1.5, rip: 1.2, ppr: 4704,
  eff: 0.93, neck: 1, L: 60, ts: 0.002, cn: 1.5, cnoise: 0.015, skp: 0.08, skm: 0.06, drop: 0.03, ten: 1.5,
  dt: 0.05, cdt: 0.1, hkp: 1.4, hki: 0.2, hkd: 0.8, mkp: 0.5, mki: 0.5, mkd: 0.05, dkp: 0.72, dki: 1.8, dkd: 0.72, drpm: 30,
};
const RPM = (2 * Math.PI) / 60;

export type Mode = "diameter_cascade" | "rpm_pid" | "open_loop";
export type Settings = { tset: number; xset: number; rset: number; fan: number; dset: number; mode: Mode; ff: boolean };
export const DEFAULT_SETTINGS: Settings = { tset: 95, xset: 0.3, rset: 58, fan: 30, dset: 0.4, mode: "diameter_cascade", ff: false };

export type Fault = { type: FaultType; sev: number; ramp: number; start: number; end: number; det: number | null; demo?: boolean };
export type LogEntry = { id: number; t: number; msg: string; kind: "a" | "f" };
export type WinFeat = { t: number; t2: number | null; z?: number[] };
export type Diagnosis = { sims: [FaultType, number][]; top: [string, number][] };
export type Phase = "heatup" | "extruding" | "preform_empty";
// row: [t, phase, tset, therm_v, temp_meas, temp_filt, heater_duty, stepper_rpm, rpm_set, rpm_meas, spool_duty, current,
//       fan, dset, diam_meas, cam_valid, used, gt_Tb, gt_cut, gt_v1, gt_de, gt_v2, gt_dn, gt_in_spec, label]
export type Row = (number | string)[] & { mb?: number };

export const CSV_HEAD = "t_s,phase,temp_set_c,thermistor_v,temp_meas_c,temp_filt_c,heater_duty_pct,stepper_rpm_cmd,spool_rpm_set,spool_rpm_meas,spool_duty_pct,motor_current_a,fan_duty_pct,diam_set_mm,diam_meas_mm,cam_valid,preform_used_mm,gt_temp_block_c,gt_cutout_open,gt_feed_mm_s,gt_spool_eff_diam_mm,gt_fiber_speed_mm_s,gt_diam_mm,gt_in_spec,fault_label";

class PID {
  I = 0; prev: number | null = null;
  constructor(public kp: number, public ki: number, public kd: number, public lo: number | null, public hi: number | null, public clamp: number | null) {}
  update(sp: number, m: number, dt: number) {
    const e = sp - m; this.I += e * dt;
    if (this.clamp != null) this.I = Math.max(-this.clamp, Math.min(this.clamp, this.I));
    const pv = this.prev == null ? m : this.prev;
    let u = this.kp * e + this.ki * this.I + this.kd * (-(m - pv) / dt);
    if (this.lo != null) u = Math.max(this.lo, u);
    if (this.hi != null) u = Math.min(this.hi, u);
    this.prev = m; return u;
  }
}

const thermV = (Tc: number) => { const r = P.r0 * Math.exp(P.beta * (1 / (Tc + 273.15) - 1 / P.t0)); return (P.vs * P.rf) / (r + P.rf); };
const fwTemp = (v: number) => { if (v < 1e-4 || v >= P.vs) return 0; const r = ((P.vs - v) * P.rf) / v; return 1 / (Math.log(r / P.r0) / P.beta + 1 / P.t0) - 273.15; };
const median = (a: number[]) => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const stdev = (a: number[]) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const quant = (a: number[], p: number) => { const s = a.slice().sort((x, y) => x - y), h = (s.length - 1) * p, i = Math.floor(h); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (h - i); };

type Out = { eta: number; v1: number; cur: number; de: number; v2: number; dn: number; dcam: number; drawing: boolean; cool: number };

export class FredSim {
  seed = 1;
  settings: Settings = { ...DEFAULT_SETTINGS };
  // plant + controller state
  t = 0; k = 0; Tb = P.amb; Ts = P.amb; cut = false; pre = P.plen; rpm = 0; cnt = 0; ang = 0; vol = 0; dform = 0; dnoise = 0; was = false;
  hist = new Float32Array(2400); hn = 0; hd = 0; sd = 0; rset = 0; phase: Phase = "heatup"; stable: number | null = null; text: number | null = null;
  prevc = 0; rpmM = 0; tm = P.amb; tf = P.amb; lpf = P.amb; tv = 0; used = 0;
  hpid = new PID(P.hkp, P.hki, P.hkd, 0, 100, null); mI = 0; mPrev = 0; dpid = new PID(P.dkp, P.dki, P.dkd, null, null, 0.5); dbuf: number[] = [];
  out: Out = { eta: 0, v1: 0, cur: 0, de: P.ds, v2: 0, dn: 0, dcam: 0, drawing: false, cool: 0 };
  // data + monitor
  faults: Fault[] = []; rows: Row[] = []; win: Row[] = []; wfeat: WinFeat[] = []; mbVol = 0; mbBuf: number[] = []; mbLast = 0;
  ew: number | null = null; above = 0; alarm = false; alarmIdx: number | null = null; firstW: number | null = null;
  log: LogEntry[] = []; logId = 0; len = 0; lenOk = 0; diag: FaultType | null = null; diagnosis: Diagnosis | null = null;
  version = 0; // bumps whenever faults or log change (cheap change detection for React)

  constructor(seed = Math.floor(Math.random() * 1e9)) { this.seed = seed; }

  private rnd() { let s = this.seed | 0; s = (s + 0x6d2b79f5) | 0; this.seed = s; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  private gauss(m: number, s: number) { let u = 0; while (!u) u = this.rnd(); return m + s * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.rnd()); }
  addLog(t: number, msg: string, kind: "a" | "f") { this.log.unshift({ id: ++this.logId, t, msg, kind }); if (this.log.length > 200) this.log.pop(); this.version++; }

  level(type: FaultType, t: number) {
    return Math.max(0, ...this.faults.filter((f) => f.type === type && t >= f.start && !(f.end <= t)).map((f) => (f.ramp > 0 ? f.sev * Math.min(1, (t - f.start) / f.ramp) : f.sev)));
  }
  effects(t: number) {
    const L = (k: FaultType) => this.level(k, t);
    const slip = L("extruder_slip"), now = slip > 0 && this.rnd() < 0.15 + 0.5 * slip;
    return {
      hp: 1 - 0.55 * L("heater_degradation"), toff: -15 * L("thermistor_drift"), fr: 9 * L("gearbox_wear"), ra: 5 * L("gearbox_wear"),
      feed: (now ? 1 - 0.7 * slip : 1) * (1 - 0.6 * L("nozzle_clog")), fan: 1 - L("fan_failure"),
      cdrop: 0.35 * L("camera_lighting"), cnz: 1 + 2.5 * L("camera_lighting"), ccoef: 1 + 0.15 * L("camera_miscalibration"),
    };
  }
  /** fan health 0..1, without consuming random numbers (used by the figure) */
  fanHealth() { return 1 - this.level("fan_failure", this.t); }

  private plantStep(hd: number, step: number, sd: number, fan: number, fx: ReturnType<FredSim["effects"]>) {
    const dt = P.dt, cool = Math.min(1, Math.max(0, (fan * fx.fan) / 30));
    const eta = 1 / (1 + Math.exp(-(this.Tb - P.soft) / P.softw));
    let v1 = (P.pd / 2) * step * RPM * eta * fx.feed; if (this.pre <= 0) v1 = 0;
    this.pre = Math.max(0, this.pre - v1 * dt); const ar = v1 * P.dpre ** 2;
    if (this.Tb >= P.cutO) this.cut = true; else if (this.Tb <= P.cutC) this.cut = false;
    const on = this.t % 1 < hd / 100 && !this.cut, pw = on ? P.pmax * fx.hp : 0;
    const qm = ar * (Math.PI / 4) * 1e-3 * 0.95 * 2 * (this.Tb - P.amb), loss = (P.G + (P.Gf * fan) / 100 * fx.fan) * (this.Tb - P.amb);
    this.Tb += ((pw - loss - qm) / P.C) * dt; this.Ts += ((this.Tb - this.Ts) * dt) / P.stau;
    const fr = P.fric + fx.fr, rip = (P.rip + fx.ra) * (0.5 + 0.5 * Math.sin(this.ang));
    let rs = sd >= P.stall ? (sd - P.icpt) / P.slope - fr - rip : 0; rs = Math.max(0, rs);
    this.rpm += ((rs - this.rpm) * dt) / P.mtau; this.cnt += (this.rpm / 60) * P.ppr * dt;
    const w = P.gear * this.rpm * RPM; this.ang = (this.ang + w * dt) % (2 * Math.PI);
    const de = Math.sqrt(P.ds ** 2 + (4 * this.vol) / (Math.PI * P.W * P.pf)), v2 = (w * de) / 2;
    const cur = sd >= P.stall ? 0.08 + 0.012 * (fr + rip) * 4 + 0.002 * this.rpm : 0;
    const drawing = v1 > 1e-4 && v2 > 0.5; let dss = 0;
    if (drawing) dss = P.eff * Math.sqrt(ar / v2) * (1 + P.ts * (this.Tb - 95)) * (1 - 0.04 * (1 - cool));
    if (drawing && !this.was) this.dform = dss; this.was = drawing;
    this.dform += ((dss - this.dform) * dt) / P.neck;
    const sg = 0.006 * (1 + P.cn * (1 - cool)) * (drawing ? 1 : 0); this.dnoise = 0.97 * this.dnoise + this.gauss(0, sg * Math.sqrt(1 - 0.97 ** 2));
    const dn = drawing || this.dform > 0.01 ? Math.max(0, this.dform + this.dnoise) : 0;
    this.hist[this.hn % 2400] = dn; this.hn++;
    let del = Math.floor(P.L / Math.max(v2, 1) / dt); del = Math.min(del, Math.min(this.hn, 2400) - 1);
    const dcam = this.hist[(this.hn - 1 - del) % 2400];
    if (drawing) this.vol += (Math.PI / 4) * dn * dn * v2 * dt;
    this.t += dt; this.out = { eta, v1, cur, de, v2, dn, dcam, drawing, cool };
  }
  private readTherm(fx: ReturnType<FredSim["effects"]>) {
    let v = thermV(this.Ts + fx.toff) + this.gauss(0, P.nlsb * P.lsb);
    if (this.rnd() < P.spike) v += (this.rnd() < 0.5 ? -1 : 1) * (4 + 21 * this.rnd()) * P.lsb;
    return Math.round(Math.min(Math.max(v, 0), P.vs) / P.lsb) * P.lsb;
  }
  private readCam(fx: ReturnType<FredSim["effects"]>): [number, number] {
    const d = this.out.dcam || 0; if (d < 0.05 || this.rnd() < P.drop + fx.cdrop) return [0, 0];
    const ten = 1 + P.ten * Math.max(0, (d - 0.4) / 0.4);
    let m = d * fx.ccoef + this.gauss(0, P.cnoise * ten * fx.cnz); if (this.rnd() < P.skp) m += -Math.log(1 - this.rnd()) * P.skm;
    return [Math.max(0, m), 1];
  }

  tick() {
    const sp = this.settings;
    const fx = this.effects(this.t), ext = this.phase === "extruding", stc = ext ? sp.xset : 0;
    this.plantStep(this.hd, stc, ext ? this.sd : 0, sp.fan, fx);
    this.used += (P.pd / 2) * stc * RPM * P.dt; this.k++;
    if (this.k % 2) return;
    const dt = P.cdt, t = +(this.t - P.dt).toFixed(3);
    this.tv = this.readTherm(fx); this.tm = fwTemp(this.tv); this.lpf += (dt / (0.5 + dt)) * (this.tm - this.lpf); this.tf = this.lpf;
    this.hd = this.hpid.update(sp.tset, this.tf, dt);
    if (this.phase === "heatup") {
      if (Math.abs(this.tf - sp.tset) <= 3) { this.stable ??= t; if (t - this.stable >= 10) { this.phase = "extruding"; this.text = t; this.addLog(t, "Temperatura estable: inicia la extrusión", "f"); } }
      else this.stable = null;
    }
    if (this.phase === "extruding" && this.pre <= 0) { this.phase = "preform_empty"; this.addLog(t, "Se acabó la preforma", "f"); }
    const [dm, ok] = this.readCam(fx); if (dm > 0) { this.dbuf.push(dm); if (this.dbuf.length > 10) this.dbuf.shift(); }
    const c = Math.floor(this.cnt); let r = ((c - this.prevc) / P.ppr) * 60 / dt; this.prevc = c; if (Math.abs(r) > 65) r = 0; this.rpmM = r;
    if (this.phase !== "heatup") {
      if (sp.mode === "open_loop") { this.rset = 0; this.sd = 100; }
      else {
        if (sp.mode === "diameter_cascade" && t - (this.text ?? t) >= 60) {
          const ff = (1 / P.gear) * P.pd * sp.xset * P.dpre ** 2 / (P.ds * sp.dset ** 2);
          if (!this.dbuf.length) this.rset = Math.max(20, Math.min(60, ff));
          else { const avg = mean(this.dbuf); this.rset = Math.max(20, Math.min(60, ff - this.dpid.update(sp.dset, avg, dt) * P.drpm)); }
        } else this.rset = sp.rset;
        const e = this.rset - r; this.mI = Math.max(-100, Math.min(100, this.mI + e * dt)); const der = (e - this.mPrev) / dt; this.mPrev = e;
        let o = P.mkp * e + P.mki * this.mI + P.mkd * der; if (sp.ff) o += this.rset;
        this.sd = Math.max(0, Math.min(100, P.slope * o + P.icpt));
      }
    }
    const o = this.out, inSpec = o.drawing && Math.abs(o.dn - sp.dset) <= 0.05;
    const row: Row = [t, this.phase, sp.tset, +this.tv.toFixed(5), +this.tm.toFixed(3), +this.tf.toFixed(3), +this.hd.toFixed(3), stc, +this.rset.toFixed(3), +r.toFixed(3),
      this.phase !== "heatup" ? +this.sd.toFixed(3) : 0, +o.cur.toFixed(4), sp.fan, sp.dset, +dm.toFixed(4), ok, +this.used.toFixed(3), +this.Tb.toFixed(3), this.cut ? 1 : 0,
      +o.v1.toFixed(5), +o.de.toFixed(3), +o.v2.toFixed(3), +o.dn.toFixed(4), inSpec ? 1 : 0, this.activeLabel(t)];
    this.rows.push(row);
    if (this.rows.length > 40000) this.rows.splice(0, 10000);
    if (this.phase === "extruding") { this.len += o.v2 * dt; if (inSpec) this.lenOk += o.v2 * dt; this.monitorRow(row); }
  }
  private activeLabel(t: number) {
    let b = "normal", bl = 0;
    for (const f of this.faults) { if (t < f.start || f.end <= t) continue; const l = f.ramp > 0 ? f.sev * Math.min(1, (t - f.start) / f.ramp) : f.sev; if (l > bl) { bl = l; b = f.type; } }
    return b;
  }

  private monitorRow(r: Row) {
    const n = (i: number) => r[i] as number;
    this.mbBuf.push(n(14) > 0 ? n(14) : NaN); if (this.mbBuf.length > 20) this.mbBuf.shift();
    const okv = this.mbBuf.filter((x) => !isNaN(x)); if (okv.length >= 3) this.mbLast = median(okv);
    const d = this.mbLast, de = Math.sqrt(P.ds ** 2 + (4 * this.mbVol) / (Math.PI * P.W * P.pf)), v2 = (P.gear * n(9) * RPM * de) / 2;
    this.mbVol += (Math.PI / 4) * d * d * v2 * 0.1;
    const v1 = (P.pd / 2) * n(7) * RPM; r.mb = v1 > 0 && d > 0 ? (d * d * v2) / (v1 * P.dpre ** 2) : NaN;
    this.win.push(r); if (this.win.length < 100) return;
    const w = this.win; this.win = [];
    const col = (i: number) => w.map((x) => x[i] as number);
    const val = w.filter((x) => x[15] === 1).map((x) => x[14] as number), mbs = w.map((x) => x.mb as number).filter((x) => !isNaN(x));
    const f: Record<string, number> = {
      heater_duty_mean: mean(col(6)), temp_err_mean: mean(w.map((x) => (x[5] as number) - (x[2] as number))), temp_std: stdev(col(5)),
      temp_spike_rate: mean(w.map((x) => (Math.abs((x[4] as number) - (x[5] as number)) > 5 ? 1 : 0))), spool_duty_mean: mean(col(10)),
      spool_rpm_err: mean(w.map((x) => (x[8] as number) - (x[9] as number))), spool_rpm_std: stdev(col(9)), current_mean: mean(col(11)), current_std: stdev(col(11)),
      diam_med: val.length ? median(val) : NaN, diam_iqr: val.length > 5 ? quant(val, 0.75) - quant(val, 0.25) : NaN,
      diam_err: val.length ? median(val) - mean(col(13)) : NaN, cam_valid_ratio: val.length / w.length, massbal_ratio: mbs.length ? median(mbs) : NaN,
    };
    const tw = w[w.length - 1][0] as number; this.firstW ??= tw;
    if (tw < this.firstW + MODEL.warmup_s) { this.wfeat.push({ t: tw, t2: null }); return; }
    const z = MODEL.cols.map((c, i) => { const v = (f[c] - MODEL.med[i]) / MODEL.scale[i]; return isFinite(v) ? v : 0; });
    let t2 = 0; for (let i = 0; i < z.length; i++) for (let j = 0; j < z.length; j++) t2 += z[i] * MODEL.icov[i][j] * z[j];
    this.ew = this.ew == null ? t2 : MODEL.lam * t2 + (1 - MODEL.lam) * this.ew;
    this.above = this.ew > MODEL.ucl ? this.above + 1 : 0;
    const wasA = this.alarm; this.alarm = this.above >= MODEL.persist;
    this.wfeat.push({ t: tw, t2: this.ew, z });
    if (this.alarm && !wasA) {
      this.alarmIdx = this.wfeat.length - 1;
      const inj = this.faults.filter((x) => x.start <= tw && !(x.end <= tw)).at(-1);
      this.addLog(tw, `ALARMA: T² = ${this.ew.toFixed(0)} > ${MODEL.ucl.toFixed(0)}` + (inj ? ` · detectada ${Math.round(tw - inj.start)} s después de inyectar` : " · sin falla inyectada (falsa alarma)"), "a");
      if (inj && inj.det == null) inj.det = tw - inj.start;
    }
    if (!this.alarm && wasA) this.addLog(tw, "Alarma despejada", "f");
    if (this.alarm) this.diagnose();
  }
  private diagnose() {
    const ws = this.wfeat.slice(this.alarmIdx ?? 0, (this.alarmIdx ?? 0) + 12).filter((x) => x.z), n = MODEL.cols.length, v = new Array(n).fill(0);
    ws.forEach((x) => x.z!.forEach((y, i) => (v[i] += y / ws.length)));
    const nv = Math.hypot(...v) || 1, u = v.map((x) => x / nv);
    const sims = Object.entries(MODEL.centroids).map(([k, c]) => [k as FaultType, c.reduce((a, y, i) => a + y * u[i], 0) / (Math.hypot(...c) || 1)] as [FaultType, number]).sort((a, b) => b[1] - a[1]);
    const top = MODEL.cols.map((c, i) => [c, Math.abs(u[i])] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 3);
    this.diag = sims[0][0]; this.diagnosis = { sims: sims.slice(0, 3), top }; this.version++;
  }

  // ---- user actions
  inject(type: FaultType, sev: number, ramp: number) {
    this.faults.push({ type, sev: Math.min(1, Math.max(0.1, sev)), ramp: Math.max(0, ramp), start: this.t, end: Infinity, det: null });
    this.addLog(this.t, "Falla inyectada: " + FAULTS[type] + (this.phase !== "extruding" ? " (el monitor arranca 3 min después de iniciar la extrusión)" : ""), "f");
  }
  repair(i: number) { const f = this.faults[i]; if (!f) return; f.end = this.t; this.addLog(this.t, "Reparada: " + FAULTS[f.type], "f"); }
  setDemoWear(on: boolean) {
    if (on) { this.faults.push({ type: "gearbox_wear", sev: 0.8, ramp: 300, start: this.t + 30, end: Infinity, det: null, demo: true }); this.addLog(this.t + 30, "Falla programada (demo): " + FAULTS.gearbox_wear + " (rampa 300 s)", "f"); }
    else this.faults.filter((f) => f.demo && !(f.end <= this.t)).forEach((f) => { f.end = this.t; this.addLog(this.t, "Demo desactivada: " + FAULTS[f.type], "f"); });
  }
  refill() { this.pre = P.plen; if (this.phase === "preform_empty") this.phase = "extruding"; this.addLog(this.t, "Preforma nueva cargada", "f"); }
  activeFaults() { return this.faults.map((f, i) => ({ ...f, i })).filter((f) => !(f.end <= this.t)); }
  zone(): Zone { return this.alarm && this.diag ? WHERE[this.diag] : ""; }
  csv() { return CSV_HEAD + "\n" + this.rows.map((r) => r.join(",")).join("\n"); }
}
