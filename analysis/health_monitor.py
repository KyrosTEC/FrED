"""FrED Health Monitor: multivariate SPC (Hotelling T^2 + EWMA) with data-derived limits,
fault detection delay and signature-based diagnosis.

Phase I  : fit robust center/scale and covariance on NORMAL runs (train split), set the UCL from the
           empirical distribution of the EWMA-T^2 statistic on normal data (no guessed thresholds).
Phase II : apply to held-out normal runs (false alarms) and fault runs (time to detect, diagnosis).

    python3 analysis/health_monitor.py --data data/sim_v1 --out reports/monitor_sim_v1
Works on real FrED logs with the same columns (labels optional).
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fred_sim.features import FEATURES, window_features  # noqa: E402

WARMUP_S = 180.0     # skip extrusion start-up + diameter-loop engage
LAMBDA = 0.3         # EWMA weight
PERSIST = 2          # consecutive windows above UCL to raise an alarm
ALPHA = 0.001        # target per-window exceedance on normal data (percentile for UCL)


class Monitor:
    def fit(self, feats: pd.DataFrame):
        X = feats[self.cols(feats)]
        self.cols_ = list(X.columns)
        self.med = X.median()
        # robust scale, floored by half the std: a feature that is almost always 0 (e.g. spike rate)
        # has MAD = 0 and would otherwise get an infinite z on its first non-zero window
        mad = (X - self.med).abs().median() * 1.4826
        self.scale = np.maximum(mad, 0.5 * X.std()) + 1e-6
        Z = ((X - self.med) / self.scale).values
        cov = np.cov(Z, rowvar=False)
        shrink = 0.2  # Ledoit-Wolf-like shrinkage for a stable inverse with few runs
        cov = (1 - shrink) * cov + shrink * np.diag(np.diag(cov))
        self.icov = np.linalg.pinv(cov)
        return self

    @staticmethod
    def cols(feats):
        return [c for c in FEATURES if c in feats and feats[c].notna().mean() > 0.9 and feats[c].std() > 0]

    def z(self, feats):
        return ((feats[self.cols_] - self.med) / self.scale).fillna(0.0)

    def t2(self, feats):
        Z = self.z(feats).values
        t2 = np.einsum("ij,jk,ik->i", Z, self.icov, Z)
        ew, out = None, []
        for v in t2:
            ew = v if ew is None else LAMBDA * v + (1 - LAMBDA) * ew
            out.append(ew)
        return np.array(out)

    def set_ucl(self, normal_feats_list):
        allv = np.concatenate([self.t2(f) for f in normal_feats_list])
        self.ucl = float(np.quantile(allv, 1 - ALPHA) * 1.1)
        return self.ucl

    def alarms(self, stat):
        above = stat > self.ucl
        run, al = 0, np.zeros_like(above)
        for i, a in enumerate(above):
            run = run + 1 if a else 0
            al[i] = run >= PERSIST
        return al


def load(data_dir, run):
    f = window_features(pd.read_csv(Path(data_dir) / f"{run}.csv"))
    t0 = f.t_s.iloc[0] if len(f) else 0
    return f[f.t_s >= t0 + WARMUP_S].reset_index(drop=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/sim_v1")
    ap.add_argument("--out", default="reports/monitor_sim_v1")
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    man = pd.read_csv(Path(a.data) / "manifest.csv")
    feats = {r: load(a.data, r) for r in man.run}

    normals = man[man.fault == "normal"].run.tolist()
    n_train = int(len(normals) * 2 / 3)
    train, hold = normals[:n_train], normals[n_train:]
    mon = Monitor().fit(pd.concat([feats[r] for r in train]))
    ucl = mon.set_ucl([feats[r] for r in train])

    # ---- Phase II
    res = []
    for _, m in man.iterrows():
        if m.run in train:
            continue
        f = feats[m.run]
        stat = mon.t2(f)
        al = mon.alarms(stat)
        row = dict(run=m.run, fault=m.fault, severity=m.fault_severity, ramp_s=m.fault_ramp_s)
        if m.fault == "normal":
            hours = len(f) * 10 / 3600
            row.update(false_alarm_windows=int(al.sum()), monitored_h=round(hours, 3))
        else:
            pre = f.t_s < m.fault_start_s
            row["false_alarm_before_fault"] = bool(al[pre].any())
            post = np.where((~pre) & al)[0]
            row["detected"] = bool(len(post))
            row["delay_s"] = float(f.t_s.iloc[post[0]] - m.fault_start_s) if len(post) else None
            if len(post):  # signature = mean z after first alarm
                zz = mon.z(f).iloc[post[0]:post[0] + 12].mean()
                zz = zz / (np.linalg.norm(zz.values) + 1e-9)  # direction only: severity-independent
                row["top_features"] = ", ".join(zz.abs().sort_values(ascending=False).index[:3])
                row["signature"] = zz.to_dict()
        res.append(row)
    R = pd.DataFrame(res)

    # ---- diagnosis: nearest-centroid on alarm signatures, leave-one-out
    S = R[R.get("detected", False) == True].copy()  # noqa: E712
    correct = 0
    for i, r in S.iterrows():
        others = S.drop(i)
        cents = others.groupby("fault").signature.apply(lambda s: pd.DataFrame(list(s)).mean())
        cents = cents.unstack() if isinstance(cents.index, pd.MultiIndex) else cents
        v = pd.Series(r.signature)
        def cos(k):
            c = cents.loc[k][v.index].values
            return float(c @ v.values / (np.linalg.norm(c) + 1e-9))
        pred = max(cents.index, key=cos)
        S.loc[i, "diagnosis"] = pred
        correct += pred == r.fault
    diag_acc = correct / len(S) if len(S) else None

    faults = R[R.fault != "normal"]
    nrm = R[R.fault == "normal"]
    summary = {
        "ucl_ewma_t2": round(ucl, 2), "features": mon.cols_, "train_normal_runs": train, "holdout_normal_runs": hold,
        "false_alarms_per_hour_holdout": round(float(nrm.false_alarm_windows.gt(0).sum() / max(nrm.monitored_h.sum(), 1e-9)), 3),
        "detection_rate": round(float(faults.detected.mean()), 3),
        "median_delay_s": float(faults.delay_s.median()),
        "diagnosis_accuracy_loo": round(diag_acc, 3) if diag_acc is not None else None,
        "per_fault": faults.groupby("fault").agg(detected=("detected", "mean"), median_delay_s=("delay_s", "median")).round(2).to_dict("index"),
    }
    if "diagnosis" in S:
        summary["confusion"] = pd.crosstab(S.fault, S.diagnosis).to_dict()
    # ---- export the fitted monitor (used by the browser dashboard and by a live RPi monitor)
    cents_all = S.groupby("fault").signature.apply(lambda s: pd.DataFrame(list(s)).mean())
    cents_all = cents_all.unstack() if isinstance(cents_all.index, pd.MultiIndex) else cents_all
    model = dict(cols=mon.cols_, med=mon.med.round(6).tolist(), scale=mon.scale.round(6).tolist(),
                 icov=np.round(mon.icov, 6).tolist(), ucl=round(ucl, 4), lam=LAMBDA, persist=PERSIST,
                 warmup_s=WARMUP_S, win_s=10.0,
                 centroids={k: [round(float(cents_all.loc[k][c]), 4) for c in mon.cols_] for k in cents_all.index},
                 summary={k: summary[k] for k in ("false_alarms_per_hour_holdout", "detection_rate",
                                                  "median_delay_s", "diagnosis_accuracy_loo")})
    (out / "monitor_model.json").write_text(json.dumps(model))
    R.drop(columns=["signature"], errors="ignore").to_csv(out / "phase2_results.csv", index=False)
    (out / "summary.json").write_text(json.dumps(summary, indent=2, default=str))
    print(json.dumps({k: v for k, v in summary.items() if k not in ("confusion",)}, indent=2, default=str))
    if "diagnosis" in S:
        print(pd.crosstab(S.fault, S.diagnosis).to_string())
    plot(mon, feats, man, out)


def plot(mon, feats, man, out):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    picks = ["normal"] + [f for f in man.fault.unique() if f != "normal"]
    fig, axs = plt.subplots(len(picks), 1, figsize=(10, 2 * len(picks)), sharex=True)
    for ax, ft in zip(axs, picks):
        m = man[man.fault == ft].iloc[-1]
        f = feats[m.run]
        ax.semilogy(f.t_s, mon.t2(f) + 1e-3, lw=1)
        ax.axhline(mon.ucl, color="r", ls="--", lw=.8)
        if ft != "normal":
            ax.axvline(m.fault_start_s, color="k", ls=":", lw=1)
        ax.set_ylabel(ft.replace("_", "\n"), fontsize=7)
    axs[-1].set_xlabel("t (s)")
    fig.suptitle("EWMA Hotelling T² (red = data-derived UCL, dotted = fault onset)")
    fig.tight_layout()
    fig.savefig(out / "t2_charts.png", dpi=110)
    plt.close(fig)


if __name__ == "__main__":
    main()
