"""Window features computed ONLY from observable columns, so the same code runs on real FrED logs.

One feature row per window (default 10 s = 100 samples at 10 Hz), extrusion phase only.
"""
import numpy as np
import pandas as pd

FEATURES = {
    "heater_duty_mean": "Heater effort to hold the setpoint (heater health, heat loss)",
    "temp_err_mean": "Mean temperature error (filtered) vs setpoint",
    "temp_std": "Temperature variability",
    "temp_spike_rate": "Fraction of raw readings >5 C away from filtered (sensor health)",
    "spool_duty_mean": "Spool PWM effort (gearbox friction/load)",
    "spool_rpm_err": "Mean rpm tracking error",
    "spool_rpm_std": "rpm ripple (Scotch-yoke load, wear)",
    "current_mean": "Motor current (proposed INA219)",
    "current_std": "Motor current ripple",
    "diam_med": "Median camera diameter (valid frames)",
    "diam_iqr": "Robust spread of camera diameter",
    "diam_err": "Median diameter minus target",
    "cam_valid_ratio": "Share of frames with a valid diameter (camera health)",
    "massbal_ratio": "Virtual sensor: (d_meas^2 * v_spool) / (d_preform^2 * v_feed). ~constant when healthy; "
                     "shifts with feed loss (slip/clog) or camera bias (miscalibration)",
}

GEOM = dict(pd_mm=11.0, d_pre_mm=7.0, d_spool_mm=15.2, gear=28 / 25, width_mm=40.0, packing=0.7)


def add_mass_balance(ext: pd.DataFrame, period_s: float = 0.1, g: dict = GEOM) -> pd.Series:
    """Mass-conservation residual from observable signals only. The spool build-up (effective
    diameter) is estimated by integrating the measured fiber volume wound so far."""
    d = ext.diam_meas_mm.where(ext.diam_meas_mm > 0).rolling(20, min_periods=3).median().ffill().fillna(0).values
    rpm = ext.spool_rpm_meas.values
    v1 = g["pd_mm"] / 2 * ext.stepper_rpm_cmd.values * 2 * np.pi / 60
    vol, out = 0.0, np.full(len(ext), np.nan)
    for i in range(len(ext)):
        d_eff = np.sqrt(g["d_spool_mm"] ** 2 + 4 * vol / (np.pi * g["width_mm"] * g["packing"]))
        v2 = g["gear"] * rpm[i] * 2 * np.pi / 60 * d_eff / 2
        vol += np.pi / 4 * d[i] ** 2 * v2 * period_s
        if v1[i] > 0 and d[i] > 0:
            out[i] = d[i] ** 2 * v2 / (v1[i] * g["d_pre_mm"] ** 2)
    return pd.Series(out, index=ext.index)


def window_features(df: pd.DataFrame, win_s: float = 10.0, period_s: float = 0.1) -> pd.DataFrame:
    ext = df[df.phase == "extruding"].reset_index(drop=True)
    ext["massbal"] = add_mass_balance(ext, period_s)
    n = int(win_s / period_s)
    rows = []
    for start in range(0, len(ext) - n + 1, n):
        w = ext.iloc[start:start + n]
        valid = w[w.cam_valid == 1].diam_meas_mm if "cam_valid" in w else w[w.diam_meas_mm > 0].diam_meas_mm
        q1, q3 = (valid.quantile(.25), valid.quantile(.75)) if len(valid) > 5 else (np.nan, np.nan)
        r = {
            "t_s": float(w.t_s.iloc[-1]),
            "heater_duty_mean": w.heater_duty_pct.mean(),
            "temp_err_mean": (w.temp_filt_c - w.temp_set_c).mean(),
            "temp_std": w.temp_filt_c.std(),
            "temp_spike_rate": ((w.temp_meas_c - w.temp_filt_c).abs() > 5).mean(),
            "spool_duty_mean": w.spool_duty_pct.mean(),
            "spool_rpm_err": (w.spool_rpm_set - w.spool_rpm_meas).mean(),
            "spool_rpm_std": w.spool_rpm_meas.std(),
            "current_mean": w.motor_current_a.mean() if "motor_current_a" in w else np.nan,
            "current_std": w.motor_current_a.std() if "motor_current_a" in w else np.nan,
            "diam_med": valid.median() if len(valid) else np.nan,
            "diam_iqr": q3 - q1,
            "diam_err": (valid.median() - w.diam_set_mm.mean()) if len(valid) else np.nan,
            "cam_valid_ratio": len(valid) / len(w),
            "massbal_ratio": w.massbal.median(),
        }
        if "fault_label" in w:  # sim labels (absent in real logs unless the team labels them)
            r["fault_label"] = w.fault_label.mode().iloc[0]
            r["fault_level"] = w.fault_level.max()
        rows.append(r)
    return pd.DataFrame(rows)
