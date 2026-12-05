"""Closed-loop FrED simulation: plant + firmware-equivalent controllers + logger."""
import copy
import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from . import __version__
from .controllers import PID, LowPassFilter, SpoolRpmPID, DiameterCascade
from .faults import FaultSet
from .params import FredParams
from .plant import FredPlant, firmware_temperature
from .schema import NAMES, schema_dict

DEFAULT_SCENARIO = {
    "name": "baseline",
    "description": "Nominal run, firmware defaults, spool rpm PID",
    "duration_s": 1800,
    "seed": 0,
    "spool_mode": "rpm_pid",          # open_loop | rpm_pid | diameter_cascade
    "temp_set_c": 95.0,
    "stepper_rpm": 0.3,               # [Z24] open-loop tests
    "spool_rpm_set": 58.0,            # [Z24] -> ~0.40 mm theoretical
    "spool_duty_open": 100.0,
    "fan_duty": 30.0,
    "diam_set_mm": 0.40,
    "tolerance_mm": 0.05,
    "auto_start": True,               # operator starts extrusion once temperature is stable
    "start_band_c": 3.0,
    "start_hold_s": 10.0,
    "schedule": [],                   # [{"t": 600, "set": {"diam_set_mm": 0.35}}]
    "faults": [],
    "params": {},                     # overrides, e.g. {"heater": {"p_max_w": 35}}
    "controller": {"spool_feedforward": False},
    "cascade_engage_s": 60.0,         # [Z24] spool runs at fixed rpm until the user enables the diameter loop
}


def merge_scenario(user: dict | None) -> dict:
    sc = copy.deepcopy(DEFAULT_SCENARIO)
    for k, v in (user or {}).items():
        sc[k] = v
    return sc


def simulate(scenario: dict | None = None) -> tuple[pd.DataFrame, dict]:
    sc = merge_scenario(scenario)
    p = FredParams().override(sc["params"])
    c = p.control
    rng = np.random.default_rng(sc["seed"])
    plant = FredPlant(p, rng, c.dt_s)
    faults = FaultSet(sc["faults"])

    heater_pid = PID(c.heater_kp, c.heater_ki, c.heater_kd, 0, 100)
    lpf = LowPassFilter(c.heater_lpf_tau_s, initial=p.heater.ambient_c)
    spool_pid = SpoolRpmPID(c.motor_kp, c.motor_ki, c.motor_kd, p.spool.slope_duty_per_rpm,
                            p.spool.intercept_duty, c.motor_integral_clamp,
                            feedforward=sc["controller"].get("spool_feedforward", False))
    diam_loop = DiameterCascade(c.diam_kp, c.diam_ki, c.diam_kd, c.diam_rpm_per_mm, c.diam_avg_n)

    sp = {k: sc[k] for k in ("temp_set_c", "stepper_rpm", "spool_rpm_set", "spool_duty_open",
                              "fan_duty", "diam_set_mm", "spool_mode")}
    schedule = sorted(sc["schedule"], key=lambda e: e["t"])
    n_steps = int(sc["duration_s"] / c.dt_s)
    ratio = max(1, round(c.ctrl_dt_s / c.dt_s))

    heater_duty = spool_duty = 0.0
    spool_rpm_set = 0.0
    phase, stable_since = "heatup", None
    prev_counts, rpm_meas, temp_meas, temp_filt, therm_v = 0, 0.0, p.heater.ambient_c, p.heater.ambient_c, 0.0
    preform_used = 0.0
    t_extrude = None
    rows = []

    for k in range(n_steps):
        t = k * c.dt_s
        while schedule and schedule[0]["t"] <= t:
            sp.update(schedule.pop(0)["set"])
        fx = faults.effects(t, rng)
        extruding = phase == "extruding"
        stepper_cmd = sp["stepper_rpm"] if extruding else 0.0
        out = plant.step(heater_duty, stepper_cmd, spool_duty if extruding else 0.0, sp["fan_duty"], fx)
        preform_used += p.extruder.pitch_diameter_mm / 2 * stepper_cmd * 2 * math.pi / 60 * c.dt_s

        if k % ratio:
            continue
        dt = c.ctrl_dt_s
        # ---- heater loop (extruder.temperature_control_loop)
        therm_v = plant.read_thermistor_v(fx)
        temp_meas = firmware_temperature(therm_v, p.thermistor)
        temp_filt = lpf.update(temp_meas, dt)
        heater_duty = heater_pid.update(sp["temp_set_c"], temp_filt, dt)

        # ---- operator procedure: start extrusion when temperature has settled
        if phase == "heatup" and sc["auto_start"]:
            if abs(temp_filt - sp["temp_set_c"]) <= sc["start_band_c"]:
                stable_since = t if stable_since is None else stable_since
                if t - stable_since >= sc["start_hold_s"]:
                    phase = "extruding"
                    t_extrude = t
            else:
                stable_since = None
        if phase == "extruding" and plant.preform_left_mm <= 0:
            phase = "preform_empty"

        # ---- camera
        d_meas, cam_ok = plant.read_camera(fx)
        diam_loop.push(d_meas)

        # ---- spool loop (encoder rpm as in spooler.py)
        counts = plant.read_encoder()
        rpm_meas = (counts - prev_counts) / p.spool.pulses_per_rev * 60 / dt
        prev_counts = counts
        if abs(rpm_meas) > p.spool.rpm_glitch_limit:
            rpm_meas = 0.0
        if phase != "heatup":
            mode = sp["spool_mode"]
            if mode == "open_loop":
                spool_rpm_set, spool_duty = 0.0, sp["spool_duty_open"]
            else:
                if mode == "diameter_cascade" and t - t_extrude >= sc["cascade_engage_s"]:
                    spool_rpm_set = diam_loop.update(sp["diam_set_mm"], sp["stepper_rpm"],
                                                     p.extruder.pitch_diameter_mm, p.extruder.preform_diameter_mm,
                                                     p.spool.spool_diameter_mm, p.spool.gear_ratio, dt)
                else:
                    spool_rpm_set = sp["spool_rpm_set"]
                spool_duty = spool_pid.update(spool_rpm_set, rpm_meas, dt)

        label, level = faults.active_label(t)
        in_spec = bool(out["drawing"] and abs(out["d_true"] - sp["diam_set_mm"]) <= sc["tolerance_mm"])
        rows.append((round(t, 3), phase, sp["temp_set_c"], round(therm_v, 5), round(temp_meas, 3),
                     round(temp_filt, 3), round(heater_duty, 3), stepper_cmd, round(spool_rpm_set, 3),
                     round(rpm_meas, 3), round(spool_duty if phase != "heatup" else 0.0, 3),
                     round(out["current_a"], 4), sp["fan_duty"], sp["diam_set_mm"], round(d_meas, 4),
                     int(cam_ok), round(preform_used, 3),
                     round(out["T_block"], 3), int(out["cutout"]), round(out["eta_flow"], 4),
                     round(out["feed_mm_s"], 5), round(out["spool_eff_diam_mm"], 3),
                     round(out["fiber_speed_mm_s"], 3), round(out["d_true"], 4), int(in_spec), label,
                     round(level, 3)))

    df = pd.DataFrame(rows, columns=NAMES)
    meta = {
        "simulator": "fred_sim", "version": __version__,
        "created_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sample_period_s": c.ctrl_dt_s, "scenario": sc, "params": p.to_dict(), "schema": schema_dict(),
        "notes": "Simulated data. Parameters marked [EST] must be identified on a real FrED before any claim.",
    }
    return df, meta


def save_run(df: pd.DataFrame, meta: dict, out_dir: str | Path, stem: str | None = None) -> Path:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    stem = stem or meta["scenario"]["name"]
    csv_path = out / f"{stem}.csv"
    df.to_csv(csv_path, index=False)
    (out / f"{stem}.meta.json").write_text(json.dumps(meta, indent=2, default=str))
    return csv_path
