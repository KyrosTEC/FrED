// English is the source of truth: every other language must match this shape (see Dict in ./index.ts).
// Plain strings for fixed text; small functions for text with values in it.

const n = (x: number) => x.toLocaleString("en-US");

export const en = {
  meta: {
    title: "Kyros Sentinel · FrED 2027",
    description: "A physics-informed health monitor that tells FrED's operator what is going wrong, why, and what to do. Team Kyros proposal for Hack-a-FrED 2027 · Data-FrED.",
  },
  brand: { subtitle: "Health Monitor · Hack-a-FrED 2027" },
  /** Link preview card (og:image): the text drawn on it and its alt text */
  og: {
    tagline: "Tells FrED's operator what is going wrong, why, and what to do, before the fiber goes out of spec.",
    alt: "Kyros Sentinel, a health monitor for FrED: isometric FrED with live readings for extruder, heater, fans, camera and spool, next to the Kyros logo.",
  },
  /** "The solution" dialog: the Kyros Sentinel proposal in short */
  solution: {
    button: "The solution",
    summary: "A physics-informed health monitor that tells FrED's operator what is going wrong, why, and what to do, before the fiber goes out of spec.",
    statusTitle: "Where it stands:",
    status: "this site is an early prototype running on a simulator. The pieces below are what we will build and test on a real FrED during the competition.",
    problemTitle: "The problem",
    problem: "FrED writes its data only when a run ends, so nobody sees a fault unless they are standing at the machine. The camera is unreliable with vibration, blur and changing light, and the diameter control compensates for some faults and hides them. Meanwhile, the fiber keeps coming out of tolerance.",
    buildTitle: "What we will build",
    build: [
      ["Hybrid digital twin", "A physics model fitted to our FrED, plus a small neural network that learns only what the physics misses."],
      ["Robust diameter sensing", "Bad frames are rejected, and a virtual sensor estimates the diameter when the camera can't be trusted."],
      ["Sentinel monitor", "Compares predicted and measured values (Hotelling T² + EWMA). Each alarm gives the likely cause, or “unknown”, and an action."],
      ["Better diameter control", "Anticipates changes with the mass balance and compensates for the delay, compared against the stock PID."],
      ["Live data", "Each machine streams its readings over MQTT, with its own ID, to this portal. Alarms stay local if the network drops."],
    ] as [string, string][],
    metricTitle: "The number we want to improve",
    metric: "% of fiber length with a diameter outside target ± 0.05 mm",
    target: "Today's value is unknown: we will measure it on the stock FrED in the first two weeks. The target is at least 50% lower, with throughput no lower than stock and at most 1 false alarm per 8 h of normal running.",
    measureTitle: "How we will measure it",
    measure: "The same test on the stock FrED and then with Kyros Sentinel: at least 10 normal runs and 5 per disturbance, in random order. The camera is calibrated with reference wires and checked with a micrometer. We will publish the data openly. Simulation guides the design, but never counts as evidence.",
  },
  lang: { group: "Language", en: "English", es: "Español" },
  theme: { group: "Theme", light: "Light theme", dark: "Dark theme" },

  phase: { heatup: "heating up", extruding: "extruding", preform_empty: "out of preform" },
  monitor: { label: "Monitor", alarm: "Alarm", normal: "Normal operation", waiting: "Standing by" },
  status: { time: "Time", phase: "Phase" },
  modes: { diameter_cascade: "Diameter cascade", rpm_pid: "RPM PID (firmware)", open_loop: "Open loop (fixed duty)" },

  faults: {
    heater_degradation: "Heater losing power",
    thermistor_drift: "Thermistor reads low",
    gearbox_wear: "Spool gear wear",
    extruder_slip: "Extruder gear slip",
    nozzle_clog: "Partial nozzle clog",
    fan_failure: "Fan stopped",
    camera_lighting: "Lighting / dirty lens",
    camera_miscalibration: "Camera out of calibration",
  },
  features: {
    heater_duty_mean: "heater duty", temp_err_mean: "temp. error", temp_std: "temp. variation", temp_spike_rate: "thermistor spikes",
    spool_duty_mean: "spool duty", spool_rpm_err: "rpm error", spool_rpm_std: "rpm ripple", current_mean: "current",
    current_std: "current ripple", diam_med: "diameter", diam_iqr: "diameter spread", diam_err: "diameter error",
    cam_valid_ratio: "valid frames", massbal_ratio: "mass balance",
  } as Record<string, string>,
  zones: {
    ext: { label: "Extruder", part: "Stepper motor, drive gear and pressure lever" },
    blk: { label: "Heater", part: "Block, cartridge, thermistor and nozzle" },
    fan: { label: "Fans", part: "Two radial blowers that cool the fiber" },
    cam: { label: "Camera", part: "USB microscope and four measuring pulleys" },
    spool: { label: "Spool", part: "DC motor, gearbox and Scotch yoke" },
  },
  /** What an operator should do for each diagnosed cause (decision support, not ground truth). */
  actions: {
    heater_degradation: ["Check the heater cartridge and its connector.", "Raising the setpoint won't fix it: the duty is already high."],
    thermistor_drift: ["Recalibrate or replace the thermistor.", "The block may be hotter than it reads: don't raise the setpoint."],
    gearbox_wear: ["Inspect the spool gear and the gearbox.", "Lower the spool rpm until it is replaced."],
    extruder_slip: ["Adjust the pressure lever spring.", "Clean the drive gear: the stick is slipping."],
    nozzle_clog: ["Purge the nozzle: raise 5 °C and slow the extruder.", "If it persists, take the nozzle apart and clean it."],
    fan_failure: ["Check the blower: connector or blockage.", "Without cooling the diameter thins out."],
    camera_lighting: ["Clean the lens and check the lighting.", "Diameter control is blind meanwhile."],
    camera_miscalibration: ["Recalibrate the camera scale with a target.", "The measured diameter is not the real one."],
  },

  center: {
    region: "Live FrED", eyebrow: "Live twin", breadcrumb: "Location",
    hint: "Tap a part of the machine to see its detail.", showAll: "Show all",
  },
  toolbar: {
    label: "Simulation", pause: "Pause", resume: "Resume", speed: "Speed",
    reset: "Restart", refill: "Load a new preform", refillShort: "Preform", copy: "Copy CSV",
  },
  copy: {
    okTitle: "CSV copied",
    okText: (rows: number) => `${n(rows)} rows at 10 Hz, same schema as fred_sim. Paste it into a spreadsheet or Python.`,
    failTitle: "Couldn't copy",
    failText: "The browser didn't allow writing to the clipboard.",
    close: "Close notice",
  },

  overview: "Overview",
  health: {
    title: "Process health",
    t2: (t2: string, ucl: string) => `T² ${t2} / limit ${ucl}`,
    alarmTitle: "Out of normal", normalTitle: "Within normal", waitTitle: "Learning the start-up",
    alarmText: "The monitor found an anomalous pattern in the signals.",
    normalText: "Every signal matches the healthy runs.",
    waitText: "The monitor starts evaluating 3 min after extrusion begins.",
    expand: "Expand health chart",
  },
  rec: {
    title: "Recommended action",
    where: (zone: string, sim: string) => `in ${zone} · similarity ${sim}`,
    closeA: "Close call: it could also be",
    closeB: (sim: string) => `(${sim}). Check both before taking anything apart.`,
    see: (zone: string) => `See ${zone}`,
    attend: "Attend at the machine",
  },
  kpi: { yield: "Fiber in spec", dMass: "Diameter (mass)", target: (v: string) => `target ${v}` },
  subsys: { title: "Subsystems", check: "Check", ok: "No anomalies", noReading: "no reading" },

  detailRegion: "Detail",
  tabs: { detail: "Detail", faults: "Simulate faults", log: "Log" },
  lab: {
    intro: "Break something on purpose and measure how long the monitor takes to notice and whether it gets the cause right. The operator doesn't see what you inject here.",
    type: "Type", severity: "Severity (0.1 – 1)", ramp: "Ramp (s, 0 = step)", inject: "Inject fault",
    demo: "Demo: gradual wear of the spool gear (300 s ramp).",
    over: (s: number) => ` over ${s} s`,
    detectedIn: (s: number) => `detected in ${s} s`, notDetected: "not detected yet", remove: "Remove",
    note: "Simulated data from fred_sim v0.1 (parameters not calibrated against a real FrED). Monitor fitted on 8 normal runs; in validation: 0 false alarms/h, 85 % of faults detected, median detection ≈ 100 s, diagnosis ≈ 83 % (8 classes, leave-one-out). The monitor was trained in cascade mode at 95 °C, 0.40 mm and fan 30 %.",
  },
  detail: {
    subsystem: "Subsystem", process: "Whole process", line: "Whole line",
    pointsHere: "The monitor points to this subsystem.", topVars: "Variables that drifted the most", settings: "Settings",
    stats: {
      yield: "Fiber in spec", camDia: "Camera diameter", preform: "Preform", extruder: "Extruder", preformLeft: "Preform left",
      phase: "Phase", block: "Block", setpoint: "Setpoint", heaterDuty: "Heater duty", fans: "Fans", diameter: "Diameter",
      validFrames: "Valid frames", target: "Target", spool: "Spool", current: "Current", duty: "Duty",
    },
    fields: {
      mode: "Control mode", dset: "Target diameter (mm)", xset: "Extruder speed (rpm)", tset: "Temperature setpoint (°C)",
      fan: "Fans (%)", rset: "Spool setpoint (rpm)", ff: "Feed-forward in the spool PID (proposed improvement)",
    },
  },
  charts: {
    titles: {
      temp: "Temperature (°C)", effort: "Effort (%)", spool: "Spool (rpm)", dia: "Diameter (mm)",
      diaSlip: "Diameter (mm): a slip thins the fiber",
    },
    /** series names: used by the small legends, the expanded legend and the hover readout */
    series: {
      raw: "raw", filtered: "filtered", setpoint: "setpoint", real: "real (sim)", heaterDuty: "heater duty", spoolDuty: "spool duty",
      encoder: "encoder", camera: "camera", target: "target", targetBand: "target ±0.05", t2: "T² statistic", ucl: "control limit",
    },
    fault: "fault",
    big: {
      T: { title: "Block temperature (°C)", about: "What the thermistor reads (raw and filtered) against the setpoint; the red line is the twin's real temperature." },
      U: { title: "Actuator effort (%)", about: "How hard the heater and the spool motor are working. A duty that climbs for no reason is often the first hint of a fault." },
      R: { title: "Spool speed (rpm)", about: "The speed measured by the encoder against the one the diameter control asks for." },
      D: { title: "Fiber diameter (mm)", about: "Each dot is a camera measurement; the grey band is the ±0.05 mm tolerance." },
      H: { title: "Process health: T² EWMA (log scale)", about: "Statistical distance from the signals to the healthy runs. Above the red line for long enough, the monitor raises an alarm." },
    },
    window: "Time window", all: "All", expand: "Expand", expandOf: (title: string) => `Expand ${title}`,
    hint: "Hover (or touch) the chart to read the exact values at that instant. It stays live while the simulation runs; pause to inspect calmly.",
  },
  log: {
    stable: "Temperature stable: extrusion starts",
    preformEmpty: "Ran out of preform",
    alarm: (t2: string, ucl: string, after: number | null) =>
      `ALARM: T² = ${t2} > ${ucl}` + (after != null ? ` · detected ${after} s after injection` : " · no fault injected (false alarm)"),
    cleared: "Alarm cleared",
    injected: (fault: string, early: boolean) => `Fault injected: ${fault}` + (early ? " (the monitor starts 3 min after extrusion begins)" : ""),
    repaired: (fault: string) => `Repaired: ${fault}`,
    demoScheduled: (fault: string, ramp: number) => `Scheduled fault (demo): ${fault} (${ramp} s ramp)`,
    demoOff: (fault: string) => `Demo turned off: ${fault}`,
    refill: "New preform loaded",
    reset: "Simulation restarted: heating up from room temperature",
    checkedNoFault: (zone: string) => `${zone} was checked and had no fault`,
  },
  figure: {
    label: "FrED 2027 in isometric view: an acrylic column on a four-legged base. At the top, the stepper motor with its gear and pressure lever pushes the glue stick into the heater block; the fiber goes down between two radial blowers, passes four pulleys in front of the microscope camera and winds onto the spool, guided by the gearbox's Scotch yoke. The Raspberry Pi and the PCB sit under the base.",
  },
};
