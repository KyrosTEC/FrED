"""Data schema of a FrED run log (one row per control tick, 10 Hz).

`observable` = can be measured on a real FrED (existing sensor or a proposed cheap add-on).
Ground-truth columns exist only in simulation; they are what the models try to infer.
"""

COLUMNS = [
    # name, unit, source, observable, description
    ("t_s", "s", "clock", True, "Time since run start"),
    ("phase", "-", "procedure", True, "heatup | extruding | preform_empty"),
    ("temp_set_c", "C", "GUI", True, "Heater temperature setpoint"),
    ("thermistor_v", "V", "MCP3008 ch0", True, "Raw thermistor divider voltage (10-bit ADC)"),
    ("temp_meas_c", "C", "thermistor", True, "Firmware temperature (beta equation, firmware constants)"),
    ("temp_filt_c", "C", "firmware LPF", True, "Low-pass filtered temperature used by the PID"),
    ("heater_duty_pct", "%", "heater PID", True, "Heater PWM duty commanded"),
    ("stepper_rpm_cmd", "rpm", "GUI", True, "Extrusion stepper speed command"),
    ("spool_rpm_set", "rpm", "GUI / diameter loop", True, "Spool motor rpm setpoint"),
    ("spool_rpm_meas", "rpm", "encoder 4704 PPR", True, "Spool motor rpm from encoder counts over dt"),
    ("spool_duty_pct", "%", "spool PID", True, "Spool motor PWM duty"),
    ("motor_current_a", "A", "PROPOSED INA219", True, "Spool motor current (add-on sensor, ~USD 3)"),
    ("fan_duty_pct", "%", "GUI", True, "Fan PWM duty"),
    ("diam_set_mm", "mm", "GUI", True, "Target fiber diameter"),
    ("diam_meas_mm", "mm", "USB camera", True, "Camera diameter, 0 when edge detection fails"),
    ("cam_valid", "bool", "camera", True, "1 if the frame produced a valid diameter (PROPOSED log field)"),
    ("preform_used_mm", "mm", "stepper steps", True, "Preform consumed, integrated from stepper command"),
    # ---- simulation ground truth (not observable) ----
    ("gt_temp_block_c", "C", "sim", False, "True heater block temperature"),
    ("gt_cutout_open", "bool", "sim", False, "Thermal cut-out switch open"),
    ("gt_flow_eff", "-", "sim", False, "Preform flow efficiency (0-1) vs temperature"),
    ("gt_feed_mm_s", "mm/s", "sim", False, "True preform feed speed"),
    ("gt_spool_eff_diam_mm", "mm", "sim", False, "Effective spool diameter incl. wound fiber"),
    ("gt_fiber_speed_mm_s", "mm/s", "sim", False, "Fiber take-up speed"),
    ("gt_diam_mm", "mm", "sim", False, "True fiber diameter at formation"),
    ("gt_in_spec", "bool", "sim", False, "|gt_diam - diam_set| <= tolerance while drawing"),
    ("fault_label", "-", "sim", False, "Dominant active fault or 'normal'"),
    ("fault_level", "0-1", "sim", False, "Severity of the dominant fault"),
]

NAMES = [c[0] for c in COLUMNS]


def schema_dict():
    return [dict(name=n, unit=u, source=s, observable=o, description=d) for n, u, s, o, d in COLUMNS]
