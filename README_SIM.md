# fred_sim — simulador de FrED para Hack-a-FrED 2027 (Data-FrED)

Simulador **grey-box** de la FrED (Fiber Extrusion Device): estructura física (balance de masa, térmica del
bloque, motor DC + engranes Scotch-yoke, cámara) y **controladores copiados del firmware** de
`fred-device-main`, para que lo que se descubra en simulación se pueda probar igual en la máquina real.

> Los parámetros marcados `[EST]` en `fred_sim/params.py` son estimaciones. Las reglas solo aceptan
> gemelos digitales **verificados con mediciones de una FrED real**: el primer trabajo con el kit es identificarlos.

## Uso rápido

```bash
python3 run_sim.py scenarios/baseline.json            # 1 corrida -> runs/baseline.csv + .meta.json + .png
python3 tools/generate_dataset.py --out data/sim_v1   # 60 corridas etiquetadas (normales + 8 fallas), ~20 s
python3 analysis/health_monitor.py --data data/sim_v1 --out reports/monitor_sim_v1
```

Requisitos: Python 3.10+, numpy, pandas, matplotlib (no usa RPi.GPIO, corre en cualquier laptop).

## Estructura

| Archivo | Qué hace |
|---|---|
| `fred_sim/params.py` | Parámetros físicos y de firmware, con su fuente `[FW]`, `[Z24]`, `[EST]` |
| `fred_sim/plant.py` | Planta: calentador (PWM 1 Hz, corte térmico 105 °C), termistor + ADC 10 bits, flujo de preforma vs temperatura, motor DC + encoder 4704 PPR, crecimiento del carrete, cuello de fibra, retardo de transporte a la cámara, ruido/sesgo/dropouts de cámara |
| `fred_sim/controllers.py` | PID del calentador y del carrete tal como están en el firmware; cascada de diámetro de la tesis 2024 |
| `fred_sim/faults.py` | 8 fallas inyectables (escalón o rampa) = etiquetas para mantenimiento predictivo |
| `fred_sim/schema.py` | Esquema del log (unidades, fuente, observable o solo-simulación) |
| `fred_sim/features.py` | Features por ventana de 10 s **solo con columnas observables** + sensor virtual de balance de masa |
| `fred_sim/metrics.py` | Métricas de sistema: yield en especificación, Cpk, error de rpm, etc. |
| `analysis/health_monitor.py` | SPC multivariable (Hotelling T² + EWMA), umbral derivado de datos, tiempo de detección, diagnóstico |
| `scenarios/*.json` | Escenarios: baseline, lazo abierto, cascada, ganancias por defecto del GUI, fallas |

## Escenario (JSON)

```json
{
  "name": "mi_prueba", "duration_s": 1800, "seed": 1,
  "spool_mode": "diameter_cascade",          // open_loop | rpm_pid | diameter_cascade
  "temp_set_c": 95, "stepper_rpm": 0.3, "spool_rpm_set": 58, "fan_duty": 30, "diam_set_mm": 0.40,
  "schedule": [{"t": 1100, "set": {"diam_set_mm": 0.32}}],
  "faults":   [{"type": "gearbox_wear", "start_s": 700, "ramp_s": 900, "severity": 1.0}],
  "params":   {"heater": {"p_max_w": 35}},  // cualquier parámetro de params.py
  "controller": {"spool_feedforward": true}
}
```

Fallas: `heater_degradation`, `thermistor_drift`, `gearbox_wear`, `extruder_slip`, `nozzle_clog`,
`fan_failure`, `camera_lighting`, `camera_miscalibration`.

## Salida

`runs/<name>.csv` a 10 Hz con columnas alineadas en el tiempo (ver `fred_sim/schema.py`), y
`runs/<name>.meta.json` con el escenario, todos los parámetros, versión y el esquema con unidades.
Columnas `gt_*` y `fault_*` = verdad de simulación (no existen en la máquina real).

## Cómo se calibra con la FrED real (pendiente)

1. Escalón de calentador en lazo abierto (PWM fijo 30 %, 50 %) -> `c_j_per_k`, `g_loss_w_per_k`, `sensor_tau_s`.
2. Barrido de duty del carrete (ya existe `spooler.calibrate`) -> `slope`, `intercept`, `friction_rpm`, `ripple_rpm`.
3. Corrida en lazo abierto 30 min (como la tesis) -> `draw_efficiency`, crecimiento del carrete (`traverse_width_mm`, `packing`).
4. Alambre de referencia + cámara -> `noise_mm`, `skew_*`, `dropout_prob`.
5. Comparar simulación vs real con las mismas entradas y reportar el error (eso es lo que piden las reglas).
