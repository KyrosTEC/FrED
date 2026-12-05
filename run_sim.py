"""Run one FrED scenario and save CSV + metadata + a quick-look plot.

    python3 run_sim.py scenarios/baseline.json
    python3 run_sim.py scenarios/gearbox_wear.json --out runs --no-plot
"""
import argparse
import json
from pathlib import Path

from fred_sim.simulator import simulate, save_run
from fred_sim.metrics import summarize


def plot_run(df, path, title):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(4, 1, figsize=(11, 10), sharex=True)
    ax[0].plot(df.t_s, df.temp_meas_c, lw=.5, alpha=.5, label="measured")
    ax[0].plot(df.t_s, df.temp_filt_c, lw=1, label="filtered")
    ax[0].plot(df.t_s, df.gt_temp_block_c, lw=1, ls="--", label="true block (sim)")
    ax[0].plot(df.t_s, df.temp_set_c, "k:", label="setpoint")
    ax[0].set_ylabel("Temp (C)"); ax[0].legend(fontsize=7, ncol=4)
    ax[1].plot(df.t_s, df.spool_rpm_meas, lw=.5, label="rpm meas")
    ax[1].plot(df.t_s, df.spool_rpm_set, "k:", label="rpm set")
    ax[1].plot(df.t_s, df.spool_duty_pct, lw=.7, label="duty %")
    ax[1].set_ylabel("Spool"); ax[1].legend(fontsize=7, ncol=3)
    d = df[df.diam_meas_mm > 0]
    ax[2].plot(d.t_s, d.diam_meas_mm, ".", ms=1, alpha=.3, label="camera")
    ax[2].plot(df.t_s, df.gt_diam_mm, lw=1, label="true (sim)")
    ax[2].plot(df.t_s, df.diam_set_mm, "k:", label="target")
    ax[2].set_ylim(0, 0.9); ax[2].set_ylabel("Diameter (mm)"); ax[2].legend(fontsize=7, ncol=3)
    ax[3].plot(df.t_s, df.motor_current_a, lw=.5, label="motor current (A)")
    ax[3].plot(df.t_s, df.fault_level, "r", lw=1, label="fault level (sim label)")
    ax[3].set_ylabel("Health"); ax[3].set_xlabel("t (s)"); ax[3].legend(fontsize=7)
    fig.suptitle(title)
    fig.tight_layout()
    fig.savefig(path, dpi=110)
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("scenario", nargs="?", help="scenario JSON (defaults to baseline)")
    ap.add_argument("--out", default="runs")
    ap.add_argument("--seed", type=int)
    ap.add_argument("--no-plot", action="store_true")
    a = ap.parse_args()
    sc = json.loads(Path(a.scenario).read_text()) if a.scenario else {}
    if a.seed is not None:
        sc["seed"] = a.seed
    df, meta = simulate(sc)
    path = save_run(df, meta, a.out)
    print(f"saved {path} ({len(df)} rows)")
    print(json.dumps(summarize(df, meta["scenario"]["tolerance_mm"]), indent=2))
    if not a.no_plot:
        png = path.with_suffix(".png")
        plot_run(df, png, meta["scenario"]["name"])
        print(f"plot  {png}")


if __name__ == "__main__":
    main()
