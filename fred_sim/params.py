"""Physical and firmware parameters of the FrED simulator.

Every value says where it comes from:
  [FW]   fred-device-main firmware (extruder.py, spooler.py, fiber_camera.py, calibration.yaml, user_interface.py)
  [Z24]  Zhang, MEng thesis MIT 2024 (Ch. 3: mass-conservation model, PID tuning, open-loop tests)
  [EST]  engineering estimate -> MUST be re-identified from real FrED runs (see analysis/system_id.py)

The simulator is a grey-box model: structure from physics, numbers to be calibrated on
the team's own kit. The competition rules only accept twins checked against real data.
"""
from dataclasses import dataclass, field, asdict


@dataclass
class HeaterParams:
    p_max_w: float = 40.0            # [Z24] 12 V, 40 W cartridge heater
    c_j_per_k: float = 24.0          # [EST] lumped heat capacity of block + preform tip
    g_loss_w_per_k: float = 0.20     # [EST] passive loss -> tau = C/G = 120 s
    g_fan_w_per_k: float = 0.04      # [EST] extra convective loss at 100 % fan
    ambient_c: float = 25.0          # [EST]
    sensor_tau_s: float = 3.0        # [EST] thermistor + contact lag
    cutout_open_c: float = 105.0     # [Z24] thermal switch opens above 105 C
    cutout_close_c: float = 95.0     # [EST] switch hysteresis
    pwm_hz: float = 1.0              # [FW] Heater PWM at 1 Hz


@dataclass
class ThermistorParams:
    # Values used by firmware conversion [FW extruder.py]
    r0_ohm: float = 100_000.0
    beta_k: float = 3977.0
    t0_k: float = 298.15
    r_fixed_ohm: float = 100_000.0
    v_supply: float = 3.3
    adc_bits: int = 10               # [FW] MCP3008
    adc_noise_lsb: float = 1.5       # [EST]
    spike_prob: float = 0.004        # [Z24] "unstable temperature readings generate false signals"
    # Real sensor may differ from firmware constants (thesis says NTC 3950 10k) -> bias source
    true_r0_ohm: float = 100_000.0
    true_beta_k: float = 3977.0


@dataclass
class ExtruderParams:
    pitch_diameter_mm: float = 11.0  # [Z24] Table 3.3, PD
    preform_diameter_mm: float = 7.0 # [Z24][FW] DIAMETER_PREFORM
    preform_length_mm: float = 300.0 # [EST] one glue stick ~30 min at 0.3 rpm [Z24]
    soften_c: float = 82.0           # [EST] EVA glue: below this the gear slips / flow stalls
    soften_width_c: float = 3.5      # [EST] width of the flow-efficiency sigmoid
    steps_per_rev: int = 200         # [FW]


@dataclass
class SpoolParams:
    spool_diameter_mm: float = 15.2  # [Z24][FW] DIAMETER_SPOOL
    gear_ratio: float = 28 / 25      # [Z24] omega_spool = 28/25 omega_motor
    traverse_width_mm: float = 40.0  # [EST] Scotch-yoke traverse width
    packing: float = 0.7             # [EST] winding packing fraction
    motor_tau_s: float = 0.12        # [EST] DC gearmotor mechanical time constant
    # True motor curve: duty = slope*rpm + intercept  [FW calibration.yaml]
    slope_duty_per_rpm: float = 2.5377984045767166
    intercept_duty: float = -51.304312538704494
    stall_duty_pct: float = 20.0     # [Z24] characterisation started at 20 % duty
    friction_rpm: float = 1.5        # [EST] gearbox friction drop at nominal load
    ripple_rpm: float = 1.2          # [EST] Scotch-yoke position-dependent load ripple
    pulses_per_rev: int = 4704       # [FW] 4*12*98
    rpm_glitch_limit: float = 65.0   # [FW] firmware sets rpm=0 if |rpm|>65
    current_a_per_load: float = 0.012  # [EST] for proposed INA219 current sensor
    current_idle_a: float = 0.08     # [EST]


@dataclass
class FiberParams:
    draw_efficiency: float = 0.93    # [Z24] measured mean diameter below theoretical value
    neck_tau_s: float = 1.0          # [EST] neck-down dynamics
    nozzle_to_camera_mm: float = 60.0  # [EST] transport delay = L / v2
    temp_sensitivity_per_c: float = 0.002  # [EST] small viscosity effect on diameter
    cooling_noise_gain: float = 1.5  # [EST] poor cooling -> soft fiber -> more variance


@dataclass
class CameraParams:
    rate_hz: float = 10.0            # [EST] ~10 fps effective on RPi
    coef_ratio: float = 1.0          # 1.0 = perfect calibration (0.94 mm ref wire [FW])
    noise_mm: float = 0.015          # [EST] from raw open-loop plots [Z24 Fig 3.16]
    skew_prob: float = 0.08          # [Z24] right-skewed histogram: spurious extra lines
    skew_mean_mm: float = 0.06       # [EST]
    dropout_prob: float = 0.03       # [FW] get_fiber_diameter returns 0 when <=1 line
    tension_noise_gain: float = 1.5  # [Z24] larger diameter -> less tension -> noisier


@dataclass
class ControlParams:
    dt_s: float = 0.05               # [FW] main loop sleep 0.05 s
    ctrl_dt_s: float = 0.1           # [FW] SAMPLE_TIME of heater/spooler/fan
    # Heater PID: [Z24] Table 3.2 hand-tuned on hardware (1.4 / 0.2 / 0.8).
    # Firmware GUI defaults are 1.0 / 0.001 / 0.05 -> see scenarios/firmware_default_gains.json
    heater_kp: float = 1.4
    heater_ki: float = 0.2
    heater_kd: float = 0.8
    heater_lpf_tau_s: float = 0.5    # [FW] LowPassFilter(tau=SAMPLE_TIME*5)
    # Spool motor PID [FW defaults]; [Z24] Table 3.1: 0.24 / 0.53 / 0.27
    motor_kp: float = 0.5
    motor_ki: float = 0.5
    motor_kd: float = 0.05
    motor_integral_clamp: float = 100.0  # [FW] anti-windup clamp
    # Diameter outer loop (thesis cascade, commented out in current firmware) [Z24] Table 3.4
    diam_kp: float = 0.72
    diam_ki: float = 1.8
    diam_kd: float = 0.72
    diam_avg_n: int = 10             # [FW] READINGS_TO_AVERAGE
    diam_rpm_per_mm: float = 30.0    # [EST] tuned in sim (sweep 10-80), re-tune on hardware; scales diameter error (mm) to rpm correction


@dataclass
class FredParams:
    heater: HeaterParams = field(default_factory=HeaterParams)
    thermistor: ThermistorParams = field(default_factory=ThermistorParams)
    extruder: ExtruderParams = field(default_factory=ExtruderParams)
    spool: SpoolParams = field(default_factory=SpoolParams)
    fiber: FiberParams = field(default_factory=FiberParams)
    camera: CameraParams = field(default_factory=CameraParams)
    control: ControlParams = field(default_factory=ControlParams)

    def to_dict(self) -> dict:
        return asdict(self)

    def override(self, overrides: dict) -> "FredParams":
        """Apply {"heater": {"p_max_w": 35}, ...} style overrides in place."""
        for group, values in (overrides or {}).items():
            obj = getattr(self, group)
            for k, v in values.items():
                if not hasattr(obj, k):
                    raise KeyError(f"Unknown parameter {group}.{k}")
                setattr(obj, k, v)
        return self
