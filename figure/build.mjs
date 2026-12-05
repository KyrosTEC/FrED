// FrED 2025 isometric figure (anatomy kit).
// Geometry from Ng 2025 (MIT MEng thesis): frame = laser-cut acrylic Front column (~68 x 435 mm, two rows
// of holes on a 20 mm pitch) + Back rib (T-section) + Base (~207 x 151 mm) on four legs, RPi + PCB under the base.
// Extruder = NEMA-17 + drive gear + spring-loaded idler lever (BOM F24-SUB-EXT-LVR), heater block with cartridge,
// thermistor and thermal switch (F24-SUB-EXT-HTB), two radial blowers, USB microscope camera + 4 pulleys on
// slotted arms, gearbox with DC motor + Scotch yoke traverse (F24-GRB-SYW/SLD) and a removable spool.
// Column and base sizes are scaled from the thesis drawings (±5 %); everything else is estimated from the render.
//   node figure/build.mjs → fred.html, fred-light.html (demo pages), fred-figure.html/.css, fred-live.js (dashboard)
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const KIT = join(homedir(), ".claude/skills/anatomy/kit");
const k = await import(join(KIT, "iso-kit.mjs"));
const G = await import(join(KIT, "lathe.mjs"));
const HERE = dirname(fileURLToPath(import.meta.url));

const WIDTH = 300;
const HEIGHT = 540;

// ---------------- world (mm, z up, viewer at +x +y). Fiber axis: x = 0, y = FY.
const T = 6; // acrylic thickness
const BASE = { x: -118, y: -78, w: 207, d: 151, r: 9 };
const LEG_H = 40;
const COL = { x: -34, y: -46, w: 68, d: T, r: 1.5 }; // front column
const COL_TOP = 440;
const RIB = { x: -3, y: -70, w: T, d: 24, r: 1 }; // back rib (T-section)
const YF = COL.y + COL.d; // front face of the column
const FY = 10; // fiber plane

// extruder
const MOT = { x: -26.5, y: YF, w: 42, d: 40, r: 3 }; // NEMA-17, shaft along +y; drive gear at x=-5.5
const GEAR = [-5.5, 408]; // drive gear axis (x, z); PD 11 → fiber tangent at x = 0
const EXT = { x: -22, y: YF + 40, w: 40, d: 16, r: 2 }; // extruder housing in front of the motor
const EXT_Z = 388, EXT_H = 40;
const IDLER = [6.5, 408];
const PRE_R = 3.5, PRE_MAX = 80; // visible glue stick above the extruder
// hot end
const HEAT = { x: -10, y: FY - 8, w: 22, d: 16, r: 1.5 }, HEAT_Z = 350, HEAT_H = 18;
const NOZZLE_TIP = 340;
// cooling: two radial blowers, intake on the +y face
const BLOW_Z = 306, BLOW_S = 38, BLOW_T = 14, BLOW_X = [-62, 24];
// measurement: 4 pulleys alternate around the fiber, camera looks along +x at z = CAM_Z
const PUL_R = 8, PULLEYS = [[-8.6, 262], [8.6, 232], [-8.6, 158], [8.6, 128]];
const CAM_Z = 195, CAM_X = [-100, -26], CAM_R = 13;
// spooling
const GB = { x: -112, y: -40, w: 66, d: 58, r: 4 }, GB_Z = T, GB_H = 56;
const SPOOL = [-68, 40]; // spool axis (x, z), axis along +y out of the gearbox
const SPOOL_Y = [GB.y + GB.d + 4, GB.y + GB.d + 40];
const FLANGE_R = 24, HUB_R = 7, PACK_MAX = 19;
const EYE = [-52, 80], TRAVERSE = 13; // Scotch-yoke eye (x, z), stroke ± along y
const EYE_Y0 = (SPOOL_Y[0] + SPOOL_Y[1]) / 2;

const P = k.fitProjection(
  [...k.boxCorners(BASE, -LEG_H, T), ...k.boxCorners(COL, T, COL_TOP), [0, FY, EXT_Z + EXT_H + PRE_MAX + 6], [CAM_X[0], 0, CAM_Z + 30]],
  WIDTH, HEIGHT, { pad: 12 },
);

const at = (p) => k.iso(p, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const seg = (...pts) => k.pathOf(pts.map(at));
const box = (plan, z, h, style = { tone: "mid" }, bevel = 0.4) => S(k.slabOf(plan, z, h, P, 4, bevel), style);
const alongY = (x, z) => G.frameAlong([x, 0, z], [0, 1, 0]);
const alongX = (y, z) => G.frameAlong([0, y, z], [1, 0, 0]);
const rodY = (x, z, y0, y1, r, style = { tone: "mid" }) => S(G.disc(y0, y1, r, alongY(x, z), P), style);
const rodX = (y, z, x0, x1, r, style = { tone: "mid" }) => S(G.disc(x0, x1, r, alongX(y, z), P), style);
const post = (x, y, z0, z1, r, style = { tone: "mid" }, steps = 20) => S(k.cylinder(x, y, r, z0, z1 - z0, P, steps), style);
const W = (a, b, o) => k.wireSvg(a, b, o) + D([a, b], { size: 0.6, tone: "mid" });
const r1 = (v) => Math.round(v * 10) / 10;
const ringY = (x, y, z, r, n = 28) => k.pathOf(Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return at([x + r * Math.cos(a), y, z + r * Math.sin(a)]); }), true);

// subassembly outlines for the diagnosis highlight
const hulls = {};
const zone = (name, x0, x1, y0, y1, z0, z1, pad = 4) => {
  const pts = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) pts.push(at([x, y, z]));
  const h = G.hullOf(pts);
  const c = h.reduce((a, p) => [a[0] + p[0] / h.length, a[1] + p[1] / h.length], [0, 0]);
  hulls[name] = k.pathOf(h.map(([x, y]) => { const dx = x - c[0], dy = y - c[1], n = Math.hypot(dx, dy) || 1; return [x + dx / n * pad, y + dy / n * pad]; }), true);
};
zone("ext", -27, 18, YF, EXT.y + EXT.d, EXT_Z, EXT_Z + EXT_H + 14);
zone("blk", -12, 22, FY - 9, FY + 9, NOZZLE_TIP, HEAT_Z + HEAT_H + 18);
zone("fan", BLOW_X[0], BLOW_X[1] + BLOW_S, FY - 8, FY + 8, BLOW_Z - BLOW_S / 2, BLOW_Z + BLOW_S / 2);
zone("cam", CAM_X[0], 18, -6, FY + 6, 118, 272);
zone("spool", GB.x, -40, GB.y, SPOOL_Y[1] + 3, T, GB_Z + GB_H + 20);

// ---------------- parts
// floor: a dot grid on the ground plane (z = -LEG_H) that fades out radially, plus the two base axes;
// it gives the machine a surface to stand on and makes the isometric depth readable
function floor() {
  const STEP = 18, RX = 420, RY = 320, cx = BASE.x + BASE.w / 2, cy = BASE.y + BASE.d / 2, z = -LEG_H;
  const dots = [];
  for (let x = -RX; x <= RX; x += STEP) for (let y = -RY; y <= RY; y += STEP) {
    const e = Math.hypot(x / RX, y / RY);
    if (e > 1) continue;
    const [px, py] = at([cx + x, cy + y, z]);
    dots.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="1.15" fill-opacity="${(1 - e ** 1.6).toFixed(2)}"/>`);
  }
  const axis = (a, b) => { const p = at(a), q = at(b); return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`; };
  return `<g class="fred-floor" aria-hidden="true">${dots.join("")}` +
    `<path class="fred-axis" d="${axis([cx - RX * 0.8, cy, z], [cx + RX * 0.8, cy, z])}${axis([cx, cy - RY * 0.8, z], [cx, cy + RY * 0.8, z])}"/></g>`;
}

function base() {
  const out = [`<path class="iso-halo" d="${k.haloOf(BASE, -LEG_H, LEG_H + T, P)}"/>`];
  const legs = k.corners(BASE, 11).sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  out.push(post(...legs[0], -LEG_H, 0, 8, { tone: "lo" }, 28));
  // Raspberry Pi + driver PCB hang under the base, between the legs
  const PCB = { x: -40, y: -50, w: 100, d: 90, r: 2 };
  out.push(box(PCB, -18, 1.6, { tone: "mid" }));
  const RPI = { x: -100, y: -40, w: 56, d: 85, r: 3 };
  out.push(box(RPI, -14, 1.6, { tone: "mid" }));
  out.push(box({ x: RPI.x + RPI.w - 14, y: RPI.y + 6, w: 15, d: 13, r: 0.6 }, -12.4, 11, { tone: "mid" })); // USB stack
  out.push(box({ x: RPI.x + RPI.w - 14, y: RPI.y + 24, w: 15, d: 13, r: 0.6 }, -12.4, 11, { tone: "mid" }));
  out.push(box({ x: RPI.x + RPI.w - 17, y: RPI.y + 44, w: 18, d: 16, r: 0.6 }, -12.4, 9, { tone: "mid" })); // ethernet
  out.push(box({ x: PCB.x + 60, y: PCB.y + PCB.d - 16, w: 22, d: 14, r: 0.5 }, -16.4, 8, { tone: "mid" })); // terminal block
  out.push(box({ x: PCB.x + 20, y: PCB.y + PCB.d - 22, w: 16, d: 16, r: 0.5 }, -16.4, 3, { tone: "lo" })); // driver
  for (const [x, y] of [[PCB.x + 4, PCB.y + PCB.d - 4], [PCB.x + PCB.w - 4, PCB.y + PCB.d - 4], [RPI.x + 4, RPI.y + RPI.d - 4]]) out.push(post(x, y, x < -50 ? -12.4 : -16.4, 0, 1.4, { tone: "mid", crease: "none" }, 10));
  out.push(`<circle data-part="led" class="fred-led" cx="${r1(at([PCB.x + 90, PCB.y + PCB.d, -17])[0])}" cy="${r1(at([PCB.x + 90, PCB.y + PCB.d, -17])[1])}" r="1.5"/>`);
  for (const p of legs.slice(1)) out.push(post(...p, -LEG_H, 0, 8, { tone: "lo" }, 28));
  out.push(box(BASE, 0, T, { tone: "hi", crease: "lo" }, 1));
  out.push(D(k.corners(BASE, 11).map(([x, y]) => at([x, y, T])), { size: 0.6 }));
  return out.join("");
}

function frame() {
  const out = [];
  out.push(box(RIB, T, COL_TOP - 20 - T, { tone: "mid" }, 0.5));
  out.push(box(COL, T, COL_TOP - T, { tone: "hi", crease: "faint" }, 0.6));
  // two rows of M5 holes on a 20 mm pitch (front face)
  const holes = [];
  for (const x of [-24, 24]) for (let z = 26; z <= COL_TOP - 12; z += 20) holes.push(ringY(x, YF, z, 1.8, 12));
  out.push(L(holes.join(""), { tone: "lo" }));
  // red foot bracket that ties the column to the base
  out.push(box({ x: -30, y: YF, w: 60, d: 30, r: 3 }, T, 6, { tone: "mid" }, 0.6));
  out.push(box({ x: -4, y: YF, w: 8, d: 26, r: 1.2 }, T + 6, 34, { tone: "mid" }, 0.5));
  out.push(D([[-22, YF + 22], [22, YF + 22]].map(([x, y]) => at([x, y, T + 6])), { size: 0.6 }));
  return out.join("");
}

function spoolDrive() {
  const out = [];
  // gearbox with its "lift here" cover and the DC motor + encoder behind
  out.push(rodX(GB.y + 14, GB_Z + 30, GB.x - 6, GB.x, 12, { tone: "mid" }));
  out.push(box(GB, GB_Z, GB_H - 10, { tone: "mid" }, 0.6));
  out.push(box(k.insetPlan(GB, -1.5), GB_Z + GB_H - 10, 10, { tone: "mid" }, 1.2));
  out.push(L(k.planOutline(k.insetPlan(GB, 10), GB_Z + GB_H, P), { tone: "faint" }));
  out.push(D(k.corners(GB, 5).map(([x, y]) => at([x, y, GB_Z + GB_H])), { size: 0.5 }));
  // spool shaft, back flange and hub
  const F = alongY(SPOOL[0], SPOOL[1]);
  out.push(rodY(SPOOL[0], SPOOL[1], GB.y + GB.d, SPOOL_Y[1] + 6, 2.4, { tone: "mid", crease: "none" }));
  out.push(S(G.disc(SPOOL_Y[0] - 3, SPOOL_Y[0], FLANGE_R, F, P), { tone: "mid" }));
  out.push(S(G.disc(SPOOL_Y[0], SPOOL_Y[1], HUB_R, F, P), { tone: "hi", crease: "faint" }));
  return out.join("");
}

const PACKS = [];
for (let i = 0; i <= 12; i++) {
  const r = HUB_R + 0.3 + (PACK_MAX - HUB_R - 0.3) * i / 12;
  PACKS.push({ r, svg: S(G.disc(SPOOL_Y[0] + 0.5, SPOOL_Y[1] - 0.5, r, alongY(SPOOL[0], SPOOL[1]), P, { steps: 48 }), { tone: "hi", crease: "faint" }) });
}
function spoolFront() {
  const F = alongY(SPOOL[0], SPOOL[1]);
  const out = [S(G.ringBand(SPOOL_Y[1], SPOOL_Y[1] + 3, PACK_MAX + 0.6, FLANGE_R, F, P), { tone: "mid" })];
  out.push(S(G.disc(SPOOL_Y[1], SPOOL_Y[1] + 5, 4.5, F, P), { tone: "mid" }));
  out.push(D([at([SPOOL[0], SPOOL_Y[1] + 5, SPOOL[1]])], { size: 0.5, tone: "hi" }));
  return out.join("");
}
function traverseRod() {
  return box({ x: EYE[0] - 4, y: GB.y + GB.d - 12, w: 8, d: 4, r: 1 }, GB_Z + GB_H, EYE[1] + 10 - GB_Z - GB_H, { tone: "mid" }) +
    rodY(EYE[0], EYE[1] + 6, GB.y + GB.d - 8, SPOOL_Y[1] + 6, 1.6, { tone: "mid", crease: "none" });
}
const eye = () => box({ x: EYE[0] - 4, y: -3, w: 8, d: 6, r: 1.2 }, EYE[1], 10, { tone: "hi", crease: "lo" }) + D([at([EYE[0], 3, EYE[1] + 5])], { size: 0.7, tone: "hi" });

function camera() {
  const out = [];
  // red arm from the column, ring clamp around the microscope barrel
  out.push(box({ x: -46, y: YF, w: 10, d: 4 - YF, r: 1.5 }, CAM_Z - 5, 10, { tone: "mid" }));
  out.push(box({ x: -56, y: -2, w: 22, d: 8, r: 1.5 }, CAM_Z - 5, 10, { tone: "mid" }));
  const y = 2;
  const F = alongX(y, CAM_Z);
  out.push(S(G.disc(CAM_X[0], CAM_X[0] + 10, CAM_R - 4, F, P), { tone: "lo" }));
  out.push(S(G.solidOf([[CAM_X[0] + 10, CAM_R - 2], [CAM_X[0] + 18, CAM_R], [CAM_X[1] - 14, CAM_R], [CAM_X[1] - 4, CAM_R - 4], [CAM_X[1], CAM_R - 5]], F, P), { tone: "mid", crease: "faint" }));
  out.push(S(G.ringBand(-66, -56, CAM_R - 0.5, CAM_R + 3, F, P), { tone: "mid" }));
  out.push(L(k.sideRing([CAM_X[1], y, CAM_Z], 4.5, "x", P, 28), { tone: "lo" }));
  out.push(D([at([CAM_X[1], y, CAM_Z])], { size: 0.9, tone: "hi" }));
  // USB cable curling out of the back
  out.push(W(at([CAM_X[0], y, CAM_Z]), at([BASE.x + 12, BASE.y + BASE.d - 30, T]), { via: [at([CAM_X[0] - 14, y + 10, CAM_Z + 18]), at([CAM_X[0] - 20, y + 30, CAM_Z - 30]), at([BASE.x + 12, BASE.y + BASE.d - 30, 60])], tone: "lo", ends: "end" }));
  return out.join("");
}

function pulleyArms() {
  const out = [];
  for (const [x, z] of PULLEYS) {
    const arm = { x: x - 4, y: YF, w: 8, d: FY - 5 - YF, r: 1 };
    out.push(box(arm, z - 4, 8, { tone: "mid" }));
    out.push(L(k.planOutline({ x: x - 1.4, y: YF + 8, w: 2.8, d: FY - 5 - YF - 16, r: 1.3 }, z + 4, P, 4), { tone: "lo" })); // adjustment slot
    out.push(rodY(x, z, FY - 5, FY + 6, 1.4, { tone: "mid", crease: "none" }));
  }
  return out.join("");
}
const pulleySvg = () => PULLEYS.map(([x, z]) => S(G.lathe([[FY - 3.5, 0], [FY - 3.5, PUL_R], [FY - 1, PUL_R - 2], [FY + 1, PUL_R - 2], [FY + 3.5, PUL_R], [FY + 3.5, 0]], alongY(x, z), P), { tone: "hi", crease: "lo" })).join("");

function blower(x0) {
  const out = [];
  const zc = BLOW_Z, h = BLOW_S / 2, xc = x0 + h;
  const left = x0 < 0;
  out.push(box({ x: xc - 4, y: YF, w: 8, d: FY - BLOW_T / 2 - YF, r: 1 }, zc - 4, 8, { tone: "mid" })); // red support
  out.push(box({ x: x0, y: FY - BLOW_T / 2, w: BLOW_S, d: BLOW_T, r: 6 }, zc - h, BLOW_S, { tone: "mid" }, 0.6));
  // outlet duct toward the fiber
  const duct = left ? { x: x0 + BLOW_S, y: FY - 4, w: -(x0 + BLOW_S) - 4, d: 8, r: 1 } : { x: 4, y: FY - 4, w: x0 - 4, d: 8, r: 1 };
  out.push(box(duct, zc - 12, 10, { tone: "mid" }, 0.4));
  const face = FY + BLOW_T / 2;
  out.push(L(ringY(xc, face, zc, 12, 40) + ringY(xc, face, zc, 4, 16), { tone: "lo" }));
  out.push(D([[-h + 4, -h + 4], [h - 4, h - 4]].map(([dx, dz]) => at([xc + dx, face, zc + dz])), { size: 0.45 }));
  return out.join("");
}

function extruder() {
  const out = [];
  // NEMA-17 behind the housing (shaft along +y)
  out.push(box(MOT, EXT_Z - 1, 42, { tone: "lo" }, 0.6));
  out.push(L([12, 28].map((dy) => seg([MOT.x + MOT.w, YF + dy, EXT_Z - 1], [MOT.x + MOT.w, YF + dy, EXT_Z + 41])).join(""), { tone: "faint" }));
  out.push(W(at([MOT.x + MOT.w, YF + 6, EXT_Z + 30]), at([24, YF, EXT_Z - 34]), { via: [at([MOT.x + MOT.w + 10, YF + 6, EXT_Z + 20])], tone: "lo", ends: "end" }));
  return out.join("");
}
function extruderFront() {
  const out = [];
  const face = EXT.y + EXT.d;
  out.push(box(EXT, EXT_Z, EXT_H, { tone: "mid" }, 0.6));
  // spring-loaded idler lever on the right, its spring and thumb screw on top
  out.push(box({ x: 4, y: face, w: 14, d: 3, r: 1.5 }, EXT_Z + 6, EXT_H - 4, { tone: "hi", crease: "lo" }, 0.4));
  out.push(post(13, EXT.y + 8, EXT_Z + EXT_H, EXT_Z + EXT_H + 12, 2.6, { tone: "mid", crease: "none" }, 14));
  out.push(L([3, 5.5, 8, 10.5].map((dz) => k.sideArc(13, EXT.y + 8, 2.6, EXT_Z + EXT_H + dz, P, 10)).join(""), { tone: "lo" }));
  out.push(post(13, EXT.y + 8, EXT_Z + EXT_H + 12, EXT_Z + EXT_H + 15, 3.6, { tone: "mid" }, 16));
  out.push(D([at([13, EXT.y + 8, EXT_Z + EXT_H + 15])], { size: 0.6 }));
  // bores for the drive gear and the idler bearing (their marks turn live)
  out.push(L(ringY(GEAR[0], face, GEAR[1], 7.5, 32) + ringY(IDLER[0], face + 3, IDLER[1], 4.6, 24), { tone: "lo" }));
  out.push(D([at([GEAR[0], face, GEAR[1]]), at([IDLER[0], face + 3, IDLER[1]])], { size: 0.6, tone: "hi" }));
  out.push(post(0, FY, EXT_Z + EXT_H, EXT_Z + EXT_H + 5, 5.5, { tone: "mid" }, 20)); // inlet guide
  out.push(D([at([EXT.x + 4, face, EXT_Z + 4]), at([EXT.x + 4, face, EXT_Z + EXT_H - 4])], { size: 0.5 }));
  return out.join("");
}

function hotEnd() {
  const out = [];
  // heat break + finned heatsink between the extruder and the block
  out.push(post(0, FY, HEAT_Z + HEAT_H, EXT_Z, 2.2, { tone: "mid", crease: "none" }, 14));
  for (let z = HEAT_Z + HEAT_H + 4; z < EXT_Z - 2; z += 4) out.push(post(0, FY, z, z + 1.6, 6, { tone: "mid" }, 24));
  const block = k.slabOf(HEAT, HEAT_Z, HEAT_H, P, 4, 0.5);
  out.push(S(block, { tone: "hi", crease: "lo" }));
  out.push(`<path data-part="glow" class="fred-glow" d="${block.fill}"/>`);
  // cartridge (+x), thermistor (+y) and the thermal switch on top of the block
  out.push(rodX(FY + 2, HEAT_Z + 6, HEAT.x + HEAT.w, HEAT.x + HEAT.w + 8, 3, { tone: "mid" }));
  out.push(rodY(-5, HEAT_Z + 13, HEAT.y + HEAT.d, HEAT.y + HEAT.d + 4, 1.4, { tone: "mid" }));
  out.push(box({ x: 5, y: HEAT.y + 2, w: 6, d: 5, r: 1 }, HEAT_Z + HEAT_H, 3, { tone: "mid" }));
  out.push(W(at([HEAT.x + HEAT.w + 8, FY + 2, HEAT_Z + 6]), at([24, YF, HEAT_Z - 20]), { via: [at([30, FY + 2, HEAT_Z + 2])], tone: "lo", ends: "end" }));
  out.push(W(at([-5, HEAT.y + HEAT.d + 4, HEAT_Z + 13]), at([-24, YF, HEAT_Z + 6]), { via: [at([-18, FY + 12, HEAT_Z + 14])], tone: "faint", ends: "end" }));
  out.push(post(0, FY, NOZZLE_TIP + 4, HEAT_Z, 4, { tone: "mid" }, 6)); // nozzle hex
  out.push(post(0, FY, NOZZLE_TIP, NOZZLE_TIP + 4, 2, { tone: "mid" }, 16));
  out.push(D([at([0, FY, NOZZLE_TIP])], { size: 0.7, tone: "hi" }));
  return out.join("");
}

// glue stick: full length, clipped live; its cap rides on top
const PRE_Z0 = EXT_Z + EXT_H + 5;
const preform = S(k.cylinder(0, FY, PRE_R, EXT_Z + 10, PRE_Z0 + PRE_MAX - EXT_Z - 10, P, 24), { tone: "hi", crease: "faint" });
const cap = S(k.cylinder(0, FY, PRE_R, -0.6, 0.6, P, 24), { tone: "hi", crease: "faint" });

// ---------------- assembly (back to front)
const body = [
  floor(),
  base(),
  frame(),
  spoolDrive(),
  `<g data-part="pack">${PACKS[0].svg}</g>`,
  spoolFront(),
  `<path data-part="spool-spokes" class="iso-line" data-tone="hi" d=""/>`,
  traverseRod(),
  camera(),
  extruder(),
  `<clipPath id="fred-preclip"><rect data-part="preclip" x="-20" y="0" width="${WIDTH + 40}" height="${HEIGHT}"/></clipPath>`,
  `<g clip-path="url(#fred-preclip)">${preform}</g>`,
  `<g data-part="cap" transform="${k.translateAlong(P, [0, 0, PRE_Z0 + PRE_MAX])}">${cap}</g>`,
  extruderFront(),
  `<path data-part="gear" class="iso-line" data-tone="hi" data-free="end" d=""/>`,
  hotEnd(),
  blower(BLOW_X[0]),
  `<path data-part="imp-l" class="iso-line" data-tone="mid" data-free="end" d=""/>`,
  pulleyArms(),
  pulleySvg(),
  `<path data-part="pulley-spokes" class="iso-line" data-tone="lo" data-free="end" d=""/>`,
  `<path data-part="air-l" class="iso-line fred-air" data-tone="mid" data-free="end" d="${seg([-4, FY, BLOW_Z - 7], [-1.5, FY, BLOW_Z - 12])}"/>`,
  `<path data-part="fiber" class="iso-line fred-fiber" data-tone="lit" d=""/>`,
  `<g data-part="eye">${eye()}</g>`,
  `<path data-part="air-r" class="iso-line fred-air" data-tone="mid" data-free="end" d="${seg([4, FY, BLOW_Z - 7], [1.5, FY, BLOW_Z - 12])}"/>`,
  blower(BLOW_X[1]),
  `<path data-part="imp-r" class="iso-line" data-tone="mid" data-free="end" d=""/>`,
  ...Object.entries(hulls).map(([n, d]) => `<path data-zone="${n}" class="fred-zone" d="${d}"/>`),
];

const svg = k.figureSvg({
  width: WIDTH, height: HEIGHT,
  label: "FrED 2027 en isométrico: columna de acrílico sobre una base con cuatro patas. Arriba, el motor a pasos con su engrane y la palanca de presión empuja la barra de pegamento hacia el bloque calefactor; la fibra baja entre dos sopladores radiales, pasa por cuatro poleas frente a la cámara-microscopio y se enrolla en el carrete, guiada por el yugo escocés de la caja de engranes. Debajo de la base van la Raspberry Pi y la PCB.",
  body,
});

// ---------------- live (affine projection exported, no kit needed in the page)
const o = at([0, 0, 0]), ex = at([1, 0, 0]), ey = at([0, 1, 0]), ez = at([0, 0, 1]);
const DATA = {
  W: WIDTH, H: HEIGHT, O: o, EX: [ex[0] - o[0], ex[1] - o[1]], EY: [ey[0] - o[0], ey[1] - o[1]], EZ: [ez[0] - o[0], ez[1] - o[1]],
  FY, PRE_Z0, PRE_MAX, NOZZLE_TIP, GEAR, IDLER, EXT_FACE: EXT.y + EXT.d,
  BLOW: BLOW_X.map((x) => x + BLOW_S / 2), BLOW_Z, BLOW_FACE: FY + BLOW_T / 2, PULLEYS, PUL_R,
  SPOOL, SPOOL_FRONT: SPOOL_Y[1] + 3, PACKS_R: PACKS.map((p) => r1(p.r)), FLANGE_R, EYE, EYE_Y0, TRAVERSE,
};
const LIVE = `
(() => {
const D = ${JSON.stringify(DATA)};
const PACKS = ${JSON.stringify(PACKS.map((p) => p.svg))};
const root = document.querySelector("[data-fred-fig]");
if (!root) return;
const q = (n) => root.querySelector('[data-part="' + n + '"]');
const f = (v) => Math.round(v * 10) / 10;
const pr = (x, y, z) => [D.O[0] + x * D.EX[0] + y * D.EY[0] + z * D.EZ[0], D.O[1] + x * D.EX[1] + y * D.EY[1] + z * D.EZ[1]];
const mv = (pts) => pts.map((p, i) => (i ? "L" : "M") + f(p[0]) + " " + f(p[1])).join("");
const tr = (x, y, z) => { const a = pr(x, y, z), b = pr(0, 0, 0); return "translate(" + f(a[0] - b[0]) + " " + f(a[1] - b[1]) + ")"; };
const el = { cap: q("cap"), clip: q("preclip"), glow: q("glow"), fiber: q("fiber"), pack: q("pack"), spokes: q("spool-spokes"), gear: q("gear"),
  pspk: q("pulley-spokes"), eye: q("eye"), il: q("imp-l"), ir: q("imp-r"), al: q("air-l"), ar: q("air-r"), led: q("led") };
const zones = [...root.querySelectorAll("[data-zone]")];
let fanA = 0, pulA = 0, gearA = 0, packI = -1, last = 0;
// n strokes on a disc that lies in a y-plane, from radius r0 to r1 (curl bends them like impeller vanes)
function marks(x, y, z, n, r0, r1, a, curl = 0) {
  let d = "";
  for (let i = 0; i < n; i++) {
    const t = a + i * 2 * Math.PI / n, p = [];
    for (let s = 0; s <= 3; s++) { const r = r0 + (r1 - r0) * s / 3, u = t + curl * s; p.push(pr(x + r * Math.cos(u), y, z + r * Math.sin(u))); }
    d += mv(p);
  }
  return d;
}
function update(s) {
  const now = performance.now(), dt = last ? Math.min(0.2, (now - last) / 1000) : 0; last = now;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // the glue stick shortens as the drive gear feeds it
  const zt = D.PRE_Z0 + D.PRE_MAX * Math.max(0, Math.min(1, s.preFrac));
  el.cap.setAttribute("transform", tr(0, 0, zt));
  const top = pr(0, D.FY, zt)[1];
  el.clip.setAttribute("y", f(top)); el.clip.setAttribute("height", f(D.H - top + 40));
  // drive gear (PD 11) and idler bearing turn with the stepper
  if (!calm) gearA += dt * (s.stepRpm || 0) * Math.PI / 30;
  el.gear.setAttribute("d", marks(D.GEAR[0], D.EXT_FACE, D.GEAR[1], 6, 2, 6.5, -gearA) + marks(D.IDLER[0], D.EXT_FACE + 3, D.IDLER[1], 3, 1.4, 4, gearA * 1.4));
  el.glow.style.opacity = f(Math.max(0, Math.min(1, (s.temp - 30) / 80)) * 85) / 100;
  if (!calm) fanA += dt * s.fan * 0.35;
  el.il.setAttribute("d", marks(D.BLOW[0], D.BLOW_FACE, D.BLOW_Z, 7, 4.5, 11, fanA, 0.22));
  el.ir.setAttribute("d", marks(D.BLOW[1], D.BLOW_FACE, D.BLOW_Z, 7, 4.5, 11, -fanA, -0.22));
  el.al.style.display = el.ar.style.display = s.fan > 2 ? "" : "none";
  el.al.style.animationDuration = el.ar.style.animationDuration = (2.4 / Math.max(0.2, s.fan / 50)) + "s";
  const i = Math.round(Math.max(0, Math.min(1, s.packFrac)) * (PACKS.length - 1));
  if (i !== packI) { packI = i; el.pack.innerHTML = PACKS[i]; }
  const R = D.PACKS_R[i];
  const a = calm ? 0 : s.spoolAng;
  el.spokes.setAttribute("d", marks(D.SPOOL[0], D.SPOOL_FRONT, D.SPOOL[1], 3, 5, D.FLANGE_R - 0.4, a));
  const yt = D.TRAVERSE * Math.sin(a / 4);
  el.eye.setAttribute("transform", tr(0, D.EYE_Y0 + yt, 0));
  if (!calm) pulA += dt * (s.fiberSpeed || 0) / D.PUL_R;
  el.pspk.setAttribute("d", D.PULLEYS.map(([x, z], k) => marks(x, D.FY + 3.5, z, 2, 2.4, D.PUL_R - 2.4, k % 2 ? -pulA : pulA)).join(""));
  if (s.drawing) {
    el.fiber.style.display = "";
    const pz = D.PULLEYS[D.PULLEYS.length - 1][1];
    el.fiber.setAttribute("d", mv([pr(0, D.FY, D.NOZZLE_TIP), pr(0, D.FY, pz), pr(D.EYE[0], D.EYE_Y0 + yt, D.EYE[1] + 5), pr(D.SPOOL[0], D.EYE_Y0 + yt, D.SPOOL[1] + R)]));
    el.fiber.style.strokeWidth = f(Math.max(0.8, Math.min(3, s.dia * 6))) + "px";
  } else el.fiber.style.display = "none";
  zones.forEach((z) => { z.classList.toggle("on", z.dataset.zone === s.zone); z.classList.toggle("sel", z.dataset.zone === s.sel); });
  el.led.classList.toggle("on", !!s.alarm);
}
window.FREDFIG = { update };
})();
`;

const FIG_CSS = `
.fred-glow{fill:var(--anatomy-red);opacity:0;pointer-events:none}
.fred-floor circle{fill:var(--anatomy-mid)}
.fred-floor{opacity:.75}
.fred-axis{fill:none;stroke:#ff6200;stroke-width:1px;stroke-dasharray:3 5;opacity:.7;vector-effect:non-scaling-stroke}
.fred-fiber{stroke-width:1.4px}
.fred-air{stroke-dasharray:2 4;animation:fred-air 2.4s linear infinite}
@keyframes fred-air{to{stroke-dashoffset:-24}}
.fred-zone{fill:var(--anatomy-blue);fill-opacity:0;stroke:var(--anatomy-blue);stroke-width:1.4px;stroke-dasharray:5 4;stroke-opacity:0;transition:stroke-opacity .3s,fill-opacity .3s;pointer-events:all;cursor:pointer}
.fred-zone:hover{stroke-opacity:.45;fill-opacity:.04}
.fred-zone.sel{stroke-opacity:1;fill-opacity:.07}
.fred-zone.on{stroke:var(--anatomy-red);fill:var(--anatomy-red);stroke-opacity:1;fill-opacity:.09}
.fred-led{fill:var(--anatomy-faint)}.fred-led.on{fill:var(--anatomy-red)}
@media (prefers-reduced-motion:reduce){.fred-air{animation:none}}
`;

// ISO_CSS rewritten with light-dark() so the figure follows the host page's color-scheme
function lightDarkCss() {
  const css = k.ISO_CSS;
  const block = (re) => Object.fromEntries([...css.match(re)[1].matchAll(/(--anatomy-[\w-]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const dark = block(/\.iso\{([^}]*)\}/), light = block(/\.iso\[data-theme="light"\]\{([^}]*)\}/);
  const vars = Object.keys(dark).filter((n) => n !== "--anatomy-lift").map((n) => {
    const d = dark[n], l = light[n] ?? d;
    if (l === d || !/^#/.test(d)) return `${n}:${n === "--anatomy-halo-opacity" ? ".45" : d}`;
    return `${n}:light-dark(${l},${d})`;
  });
  const rest = css.replace(/\.iso\{[^}]*\}/, "").replace(/\.iso\[data-theme="light"\]\{[^}]*\}/, "");
  return `.iso{${vars.join(";")}}${rest}`;
}

const fragment = `<div class="fred-fig" data-fred-fig>${svg}</div>`;
writeFileSync(join(HERE, "fred-figure.html"), fragment);
writeFileSync(join(HERE, "fred-figure.css"), lightDarkCss() + FIG_CSS);
writeFileSync(join(HERE, "fred-live.js"), LIVE);

// standalone demo pages (verification): a scripted run through the phases
const DEMO = `
let t = 0, ang = 0, last = performance.now();
const zones = ["", "ext", "blk", "fan", "cam", "spool"];
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; t += dt;
  const T = 25 + 70 * (1 - Math.exp(-t / 6));
  const run = T > 88;
  if (run) ang += dt * 2.2;
  const zi = Math.floor(t / 4) % zones.length;
  window.FREDFIG.update({ preFrac: Math.max(0, 1 - t / 90), temp: T, fan: 30, stepRpm: run ? 3 : 0, spoolAng: ang, packFrac: Math.min(1, t / 90), fiberSpeed: run ? 40 : 0, drawing: run, dia: 0.4, zone: zones[zi], alarm: zi > 0 });
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
`;
for (const theme of ["dark", "light"]) {
  const bodyHtml = k.plateHtml({
    fig: "Fig 1", title: "FrED 2025", hint: "Animación de demostración",
    readout: "extruyendo",
    keys: [{ mark: "lit", label: "Fibra: lo que produce la máquina" }, { mark: "raised", label: "Subconjuntos que vigila el monitor" }],
    caption: "FrED 2025 (marco según los planos de Ng 2025; el resto estimado del render). El engrane del motor a pasos empuja la barra de pegamento al bloque calefactor; la fibra se enfría con dos sopladores, se mide frente a la cámara y se enrolla en el carrete.",
    body: `<div class="iso-stage">${fragment}</div>`,
  });
  const page = k.pageHtml({ title: "FrED figure", theme, body: `<style>${FIG_CSS}</style>${bodyHtml}`, script: LIVE + DEMO, width: 420 });
  writeFileSync(join(HERE, theme === "light" ? "fred-light.html" : "fred.html"), page);
}
console.log("wrote fred.html, fred-light.html, fred-figure.html (", fragment.length, "bytes ), fred-figure.css, fred-live.js");

// ---------------- Next.js app (web/): the same figure as a TS module + its CSS
{
  const WEB = join(HERE, "..", "web");
  const body = LIVE
    .replace('const root = document.querySelector("[data-fred-fig]");\nif (!root) return;\n', "")
    .replace("(() => {", "")
    .replace("window.FREDFIG = { update };\n})();", "return { update };");
  const ts = `// GENERATED by figure/build.mjs — do not edit by hand.\n// @ts-nocheck\nexport const FIGURE_SVG = ${JSON.stringify(svg)};\n` +
    `export type FigureState = { stepRpm: number; preFrac: number; temp: number; fan: number; spoolAng: number; packFrac: number; fiberSpeed: number; drawing: boolean; dia: number; zone: string; sel?: string; alarm: boolean };\n` +
    `export function mountFigure(root: HTMLElement): { update: (s: FigureState) => void } {${body}}\n`;
  writeFileSync(join(WEB, "lib", "figure.generated.ts"), ts);
  writeFileSync(join(WEB, "app", "figure.css"), "/* GENERATED by figure/build.mjs */\n" + lightDarkCss() + FIG_CSS);
  console.log("wrote web/lib/figure.generated.ts, web/app/figure.css");
}
