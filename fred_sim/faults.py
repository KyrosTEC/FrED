"""Fault injection: the ground-truth labels for predictive maintenance / anomaly detection.

Each fault has a start time, a ramp (0 = abrupt step, >0 = gradual degradation) and a
final severity in [0, 1]. `FaultSet.effects(t)` returns the multipliers/offsets the plant uses.
On the real FrED the same faults can be reproduced physically (see docs) to label real data.
"""
from dataclasses import dataclass
from typing import List

FAULT_TYPES = {
    "heater_degradation": "Heater cartridge loses power (aging, loose connector, low supply voltage)",
    "thermistor_drift": "Thermistor reads low (loose contact, wrong constants) -> block runs hotter",
    "gearbox_wear": "3D-printed spool gearbox wear/friction: more load, more ripple, more current",
    "extruder_slip": "Drive gear slips on the glue stick: preform feed drops intermittently",
    "nozzle_clog": "Partial clog / debris: feed drops steadily",
    "fan_failure": "Cooling fan weak or stopped: soft fiber, unstable diameter",
    "camera_lighting": "Lighting change / dirty lens: more dropouts and noise in diameter",
    "camera_miscalibration": "Diameter coefficient wrong (bad calibration): biased measurement",
}


@dataclass
class Fault:
    type: str
    start_s: float
    severity: float = 1.0
    ramp_s: float = 0.0

    def level(self, t: float) -> float:
        if t < self.start_s:
            return 0.0
        if self.ramp_s <= 0:
            return self.severity
        return self.severity * min(1.0, (t - self.start_s) / self.ramp_s)


class FaultSet:
    def __init__(self, faults: List[dict] | None = None):
        self.faults = []
        for f in faults or []:
            if f["type"] not in FAULT_TYPES:
                raise ValueError(f"Unknown fault type {f['type']}; options: {list(FAULT_TYPES)}")
            self.faults.append(Fault(**f))

    def level(self, t: float, ftype: str) -> float:
        return max((f.level(t) for f in self.faults if f.type == ftype), default=0.0)

    def active_label(self, t: float) -> tuple[str, float]:
        """Dominant active fault (for ML labels). 'normal' when none is active."""
        best, best_lvl = "normal", 0.0
        for f in self.faults:
            lvl = f.level(t)
            if lvl > best_lvl:
                best, best_lvl = f.type, lvl
        return best, best_lvl

    def effects(self, t: float, rng) -> dict:
        L = lambda k: self.level(t, k)
        slip = L("extruder_slip")
        # intermittent slip: in bursts, more frequent with severity
        slip_now = slip > 0 and rng.random() < 0.15 + 0.5 * slip
        return {
            "heater_power_mult": 1.0 - 0.55 * L("heater_degradation"),
            "thermistor_offset_c": -15.0 * L("thermistor_drift"),
            "friction_add_rpm": 9.0 * L("gearbox_wear"),
            "ripple_add_rpm": 5.0 * L("gearbox_wear"),
            "feed_mult": (1.0 - 0.7 * slip if slip_now else 1.0) * (1.0 - 0.6 * L("nozzle_clog")),
            "fan_mult": 1.0 - L("fan_failure"),
            "cam_dropout_add": 0.35 * L("camera_lighting"),
            "cam_noise_mult": 1.0 + 2.5 * L("camera_lighting"),
            "cam_coef_mult": 1.0 + 0.15 * L("camera_miscalibration"),
        }
