"""Controllers that mirror the FrED firmware (fred-device-main) line by line where possible,
so a result found in simulation transfers to the real machine.

- HeaterPID          == controller.PID + LowPassFilter as used in extruder.temperature_control_loop
- SpoolRpmPID        == spooler.dc_motor_close_loop_control (PID output in rpm -> calibration -> duty)
- DiameterCascade    == thesis [Z24] Fig 3.20 cascade (commented out as motor_control_loop in firmware)
"""
from collections import deque


class PID:
    """Copy of fred-device-main/controller.py: derivative on measurement,
    NOTE: the firmware integral has no clamp (comment says anti-windup, code has none)."""

    def __init__(self, kp, ki, kd, out_min=None, out_max=None, tau=0.0, integral_clamp=None):
        self.kp, self.ki, self.kd = kp, ki, kd
        self.out_min, self.out_max, self.tau = out_min, out_max, tau
        self.integral_clamp = integral_clamp
        self.integral = 0.0
        self.prev_measurement = None
        self.d_state = 0.0

    def update(self, setpoint, measurement, dt):
        error = setpoint - measurement
        p = self.kp * error
        self.integral += error * dt
        if self.integral_clamp is not None:
            self.integral = max(-self.integral_clamp, min(self.integral_clamp, self.integral))
        i = self.ki * self.integral
        prev = measurement if self.prev_measurement is None else self.prev_measurement
        d_raw = -(measurement - prev) / dt
        if self.tau > 0:
            self.d_state += (dt / (self.tau + dt)) * (d_raw - self.d_state)
            d = self.kd * self.d_state
        else:
            d = self.kd * d_raw
        u = p + i + d
        if self.out_min is not None:
            u = max(self.out_min, u)
        if self.out_max is not None:
            u = min(self.out_max, u)
        self.prev_measurement = measurement
        return u


class LowPassFilter:
    def __init__(self, tau, initial=0.0):
        self.tau, self.y = tau, initial

    def update(self, x, dt):
        self.y += dt / (self.tau + dt) * (x - self.y)
        return self.y


class SpoolRpmPID:
    """spooler.dc_motor_close_loop_control: PID on rpm error, derivative on error,
    integral clamped to +-100, output (rpm) mapped with duty = slope*out + intercept.
    The PID output is NOT added to a feed-forward of the setpoint (as in the firmware)."""

    def __init__(self, kp, ki, kd, slope, intercept, integral_clamp=100.0, feedforward=False):
        self.kp, self.ki, self.kd = kp, ki, kd
        self.slope, self.intercept = slope, intercept
        self.clamp = integral_clamp
        self.feedforward = feedforward
        self.integral = 0.0
        self.prev_error = 0.0

    def update(self, setpoint_rpm, rpm, dt):
        error = setpoint_rpm - rpm
        self.integral = max(-self.clamp, min(self.clamp, self.integral + error * dt))
        derivative = (error - self.prev_error) / dt
        self.prev_error = error
        out = self.kp * error + self.ki * self.integral + self.kd * derivative
        if self.feedforward:  # improvement option, not in firmware
            out += setpoint_rpm
        duty = self.slope * out + self.intercept
        return max(0.0, min(100.0, duty))


class DiameterCascade:
    """Outer loop: diameter error -> spool rpm setpoint (feed-forward from mass conservation + PID).
    Zero readings (camera dropout) are skipped, unlike firmware get_average_diameter."""

    def __init__(self, kp, ki, kd, rpm_per_mm, avg_n=10, skip_zeros=True, rpm_min=20.0):
        self.pid = PID(kp, ki, kd, integral_clamp=0.5)
        self.rpm_min = rpm_min  # below ~20 rpm the gearmotor stalls [Z24]
        self.rpm_per_mm = rpm_per_mm
        self.buf = deque(maxlen=avg_n)
        self.skip_zeros = skip_zeros

    def push(self, d_meas):
        if self.skip_zeros and d_meas <= 0:
            return
        self.buf.append(d_meas)

    def avg(self):
        return sum(self.buf) / len(self.buf) if self.buf else 0.0

    def update(self, d_target, stepper_rpm, pd, d_pre, d_spool, gear, dt):
        ff = (1 / gear) * pd * stepper_rpm * d_pre ** 2 / (d_spool * d_target ** 2)  # Eq. 3.5 solved for motor rpm
        if not self.buf:
            return max(self.rpm_min, min(60.0, ff))
        # measured too thick -> spool faster: correction sign is (measured - target)
        corr = -self.pid.update(d_target, self.avg(), dt) * self.rpm_per_mm
        # NOTE firmware (commented) clamps with max(min(x, 0), 60) == always 60; fixed here
        return max(self.rpm_min, min(60.0, ff + corr))
