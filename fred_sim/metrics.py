"""System-level metrics of a run (candidates for the declared Hack-a-FrED metric)."""
import numpy as np
import pandas as pd


def summarize(df: pd.DataFrame, tol_mm: float = 0.05) -> dict:
    ext = df[df.phase == "extruding"]
    out = {}
    hu = df[df.phase != "heatup"]
    out["heatup_time_s"] = float(hu.t_s.iloc[0]) if len(hu) else None
    out["temp_overshoot_c"] = round(float(df.temp_filt_c.max() - df.temp_set_c.iloc[0]), 2)
    if len(ext) < 10:
        out["note"] = "no extrusion phase"
        return out
    out["temp_ss_std_c"] = round(float(ext.temp_filt_c.std()), 3)
    out["spool_rpm_err_mean"] = round(float((ext.spool_rpm_set - ext.spool_rpm_meas).mean()), 2) \
        if (ext.spool_rpm_set > 0).any() else None
    # fiber length weighted yield (ground truth)
    seg = ext.fiber_speed if "fiber_speed" in ext else ext.gt_fiber_speed_mm_s
    length = seg * 0.1
    out["fiber_length_m"] = round(float(length.sum() / 1000), 2)
    out["yield_true_pct"] = round(float(100 * (length * ext.gt_in_spec).sum() / max(length.sum(), 1e-9)), 1)
    out["diam_true_mean_mm"] = round(float(ext.gt_diam_mm.mean()), 4)
    out["diam_true_std_mm"] = round(float(ext.gt_diam_mm.std()), 4)
    valid = ext[ext.cam_valid == 1]
    out["cam_dropout_pct"] = round(float(100 * (1 - len(valid) / len(ext))), 1)
    out["diam_meas_mean_mm"] = round(float(valid.diam_meas_mm.mean()), 4) if len(valid) else None
    out["diam_meas_std_mm"] = round(float(valid.diam_meas_mm.std()), 4) if len(valid) else None
    # observable yield: rolling median of camera (robust to skew/dropouts)
    med = ext.diam_meas_mm.where(ext.cam_valid == 1).rolling(20, min_periods=5).median()
    ok = (med - ext.diam_set_mm).abs() <= tol_mm
    out["yield_observed_pct"] = round(float(100 * ok.mean()), 1)
    sd = ext.gt_diam_mm.std()
    if sd > 0:
        mu, tgt = ext.gt_diam_mm.mean(), ext.diam_set_mm.mean()
        out["cpk_true"] = round(float(min(tgt + tol_mm - mu, mu - (tgt - tol_mm)) / (3 * sd)), 3)
    return out
