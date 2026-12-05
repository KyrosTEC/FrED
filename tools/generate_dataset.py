"""Generate a labelled simulated dataset: N baseline runs + randomized fault runs.

    python3 tools/generate_dataset.py --out data/sim_v1 --baseline 12 --per-fault 6

Writes one CSV + meta.json per run and a manifest.csv describing all runs.
"""
import argparse
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fred_sim.simulator import simulate, save_run  # noqa: E402
from fred_sim.faults import FAULT_TYPES  # noqa: E402


def _run(args):
    sc, out = args
    df, meta = simulate(sc)
    path = save_run(df, meta, out, sc["name"])
    f = sc["faults"][0] if sc["faults"] else {}
    return dict(run=sc["name"], file=path.name, seed=sc["seed"], fault=f.get("type", "normal"),
                fault_start_s=f.get("start_s"), fault_ramp_s=f.get("ramp_s"), fault_severity=f.get("severity"),
                spool_mode=sc.get("spool_mode", "rpm_pid"), duration_s=sc["duration_s"])


def build(n_base, n_fault, duration, mode, seed0=100):
    rng = np.random.default_rng(seed0)
    scs = []
    for i in range(n_base):
        scs.append(dict(name=f"normal_{i:03d}", seed=seed0 + i, duration_s=duration, spool_mode=mode, faults=[],
                        params={"heater": {"ambient_c": float(rng.uniform(20, 30))}}))
    j = 0
    for ft in FAULT_TYPES:
        for i in range(n_fault):
            j += 1
            sev = float(rng.uniform(0.4, 1.0))
            ramp = float(rng.choice([0.0, rng.uniform(100, 600)]))
            start = float(rng.uniform(700, duration - 500))
            scs.append(dict(name=f"{ft}_{i:03d}", seed=seed0 + 1000 + j, duration_s=duration, spool_mode=mode,
                            faults=[dict(type=ft, start_s=start, ramp_s=ramp, severity=sev)],
                            params={"heater": {"ambient_c": float(rng.uniform(20, 30))}}))
    return scs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/sim_v1")
    ap.add_argument("--baseline", type=int, default=12)
    ap.add_argument("--per-fault", type=int, default=6)
    ap.add_argument("--duration", type=float, default=1800)
    ap.add_argument("--mode", default="diameter_cascade")
    a = ap.parse_args()
    scs = build(a.baseline, a.per_fault, a.duration, a.mode)
    with ProcessPoolExecutor() as ex:
        rows = list(ex.map(_run, [(s, a.out) for s in scs]))
    man = pd.DataFrame(rows)
    man.to_csv(Path(a.out) / "manifest.csv", index=False)
    print(man.groupby("fault").size().to_string())
    print(f"{len(man)} runs -> {a.out}")


if __name__ == "__main__":
    main()
