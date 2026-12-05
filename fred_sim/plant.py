"""Grey-box plant model of FrED: heater block, preform feed, spool gearmotor, fiber drawing, sensors.

Mass conservation [Z24 Eq. 3.1-3.5]:  v1 * d1^2 = v2 * d2^2
  v1 = PD/2 * omega_step * eta_flow(T)          (preform feed, eta drops when glue is too cold)
  v2 = omega_spool * D_eff/2,  omega_spool = 28/25 * omega_motor
  D_eff grows as fiber winds on the spool -> diameter drifts down in open loop (seen in [Z24] Fig 3.17)
"""
import math
from collections import deque

import numpy as np

from .params import FredParams

RPM_TO_RAD_S = 2 * math.pi / 60


def thermistor_voltage(temp_c, r0, beta, t0, r_fixed, vs):
    tk = temp_c + 273.15
    r = r0 * math.exp(beta * (1 / tk - 1 / t0))
    return vs * r_fixed / (r + r_fixed)


def firmware_temperature(v, p):
    """Exact copy of extruder.Thermistor.get_temperature (firmware constants)."""
    if v < 0.0001 or v >= p.v_supply:
        return 0.0
    r = (p.v_supply - v) * p.r_fixed_ohm / v
    ln = math.log(r / p.r0_ohm)
    return 1 / (ln / p.beta_k + 1 / p.t0_k) - 273.15


class FredPlant:
    def __init__(self, p: FredParams, rng: np.random.Generator, dt: float):
        self.p, self.rng, self.dt = p, rng, dt
        a = p.heater.ambient_c
        self.T_block = a              # true heater block temperature (C)
        self.T_sensor = a             # thermistor body temperature (C)
        self.cutout_open = False
        self.preform_left_mm = p.extruder.preform_length_mm
        self.motor_rpm = 0.0
        self.encoder_counts = 0.0
        self.spool_angle = 0.0
        self.wound_volume_mm3 = 0.0
        self.d_form = 0.0             # diameter at the neck-down zone (mm)
        self.d_noise = 0.0            # AR(1) fiber diameter disturbance
        self.was_drawing = False
        self.hist = deque(maxlen=int(120 / dt))  # for transport delay to camera
        self.t = 0.0
        # outputs of the last step (observable or ground truth)
        self.out = {}

    # ---------------------------------------------------------------- step
    def step(self, heater_duty, stepper_rpm, spool_duty, fan_duty, fx):
        p, dt, rng = self.p, self.dt, self.rng
        h, ex, sp, fb = p.heater, p.extruder, p.spool, p.fiber

        # --- cooling effectiveness (fan 30 % is the thesis' nominal setting)
        cool = min(1.0, max(0.0, fan_duty * fx["fan_mult"] / 30.0))

        # --- preform feed
        eta = 1 / (1 + math.exp(-(self.T_block - ex.soften_c) / ex.soften_width_c))
        v1 = ex.pitch_diameter_mm / 2 * stepper_rpm * RPM_TO_RAD_S * eta * fx["feed_mult"]
        if self.preform_left_mm <= 0:
            v1 = 0.0
        self.preform_left_mm = max(0.0, self.preform_left_mm - v1 * dt)
        area_rate = v1 * ex.preform_diameter_mm ** 2  # mm^3/s * 4/pi

        # --- heater (1 Hz PWM, thermal cut-out with hysteresis)
        if self.T_block >= h.cutout_open_c:
            self.cutout_open = True
        elif self.T_block <= h.cutout_close_c:
            self.cutout_open = False
        phase = (self.t * h.pwm_hz) % 1.0
        on = (phase < heater_duty / 100.0) and not self.cutout_open
        power = h.p_max_w * fx["heater_power_mult"] if on else 0.0
        q_melt = area_rate * math.pi / 4 * 1e-3 * 0.95 * 2.0 * (self.T_block - h.ambient_c)
        loss = (h.g_loss_w_per_k + h.g_fan_w_per_k * fan_duty / 100 * fx["fan_mult"]) * (self.T_block - h.ambient_c)
        self.T_block += (power - loss - q_melt) / h.c_j_per_k * dt
        self.T_sensor += (self.T_block - self.T_sensor) * dt / h.sensor_tau_s

        # --- spool DC gearmotor
        friction = sp.friction_rpm + fx["friction_add_rpm"]
        ripple_amp = sp.ripple_rpm + fx["ripple_add_rpm"]
        ripple = ripple_amp * (0.5 + 0.5 * math.sin(self.spool_angle))  # Scotch-yoke load varies with position
        if spool_duty >= sp.stall_duty_pct:
            rpm_ss = (spool_duty - sp.intercept_duty) / sp.slope_duty_per_rpm - friction - ripple
        else:
            rpm_ss = 0.0
        rpm_ss = max(0.0, rpm_ss)
        self.motor_rpm += (rpm_ss - self.motor_rpm) * dt / sp.motor_tau_s
        self.encoder_counts += self.motor_rpm / 60 * sp.pulses_per_rev * dt
        w_spool = sp.gear_ratio * self.motor_rpm * RPM_TO_RAD_S
        self.spool_angle = (self.spool_angle + w_spool * dt) % (2 * math.pi)
        d_eff = math.sqrt(sp.spool_diameter_mm ** 2 + 4 * self.wound_volume_mm3 /
                          (math.pi * sp.traverse_width_mm * sp.packing))
        v2 = w_spool * d_eff / 2
        current = sp.current_idle_a + sp.current_a_per_load * (friction + ripple) * 4 + 0.002 * self.motor_rpm \
            if spool_duty >= sp.stall_duty_pct else 0.0

        # --- fiber formation
        drawing = v1 > 1e-4 and v2 > 0.5
        if drawing:
            d_ss = fb.draw_efficiency * math.sqrt(area_rate / v2)
            d_ss *= 1 + fb.temp_sensitivity_per_c * (self.T_block - 95.0)
            d_ss *= 1 - 0.04 * (1 - cool)   # under-cooled fiber keeps necking on the pulleys
        else:
            d_ss = 0.0
        if drawing and not self.was_drawing:
            self.d_form = d_ss  # operator threads the first fiber by hand
        self.was_drawing = drawing
        self.d_form += (d_ss - self.d_form) * dt / fb.neck_tau_s
        sigma = 0.006 * (1 + fb.cooling_noise_gain * (1 - cool)) * (1 if drawing else 0)
        self.d_noise = 0.97 * self.d_noise + rng.normal(0, sigma * math.sqrt(1 - 0.97 ** 2))
        d_now = max(0.0, self.d_form + self.d_noise) if drawing or self.d_form > 0.01 else 0.0
        self.hist.append(d_now)
        delay_steps = int(fb.nozzle_to_camera_mm / max(v2, 1.0) / dt)
        delay_steps = min(delay_steps, len(self.hist) - 1)
        d_at_camera = self.hist[-1 - delay_steps]
        if drawing:
            self.wound_volume_mm3 += math.pi / 4 * d_now ** 2 * v2 * dt

        self.t += dt
        self.out = dict(T_block=self.T_block, T_sensor=self.T_sensor, cutout=self.cutout_open,
                        eta_flow=eta, feed_mm_s=v1, motor_rpm=self.motor_rpm, current_a=current,
                        spool_eff_diam_mm=d_eff, fiber_speed_mm_s=v2, d_true=d_now,
                        d_at_camera=d_at_camera, drawing=drawing, cool=cool)
        return self.out

    # ---------------------------------------------------------------- sensors
    def read_thermistor_v(self, fx):
        tp = self.p.thermistor
        v = thermistor_voltage(self.T_sensor + fx["thermistor_offset_c"], tp.true_r0_ohm, tp.true_beta_k,
                               tp.t0_k, tp.r_fixed_ohm, tp.v_supply)
        lsb = tp.v_supply / (2 ** tp.adc_bits - 1)
        v += self.rng.normal(0, tp.adc_noise_lsb * lsb)
        if self.rng.random() < tp.spike_prob:
            v += self.rng.choice([-1, 1]) * self.rng.uniform(4, 25) * lsb
        v = round(min(max(v, 0.0), tp.v_supply) / lsb) * lsb
        return v

    def read_encoder(self):
        return int(self.encoder_counts)

    def read_camera(self, fx):
        cp = self.p.camera
        d = self.out.get("d_at_camera", 0.0)
        if d < 0.05 or self.rng.random() < cp.dropout_prob + fx["cam_dropout_add"]:
            return 0.0, False
        tension = 1 + cp.tension_noise_gain * max(0.0, (d - 0.4) / 0.4)
        m = d * cp.coef_ratio * fx["cam_coef_mult"]
        m += self.rng.normal(0, cp.noise_mm * tension * fx["cam_noise_mult"])
        if self.rng.random() < cp.skew_prob:
            m += self.rng.exponential(cp.skew_mean_mm)
        return max(0.0, m), True
