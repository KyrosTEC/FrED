# Hack-a-FrED 2027 · Data-FrED: qué datos importan y propuesta de solución

*Borrador de trabajo, 5 de diciembre de 2026. Los números de simulación vienen de `fred_sim` v0.1 con
parámetros todavía no calibrados: sirven para **diseñar** el experimento, no como evidencia ante los jueces.*

## 1. Lo que exigen las reglas (y cómo se puntúa)

Toda entrada necesita un **lazo completo**: (1) sensado con incertidumbre, (2) pipeline de datos con unidades y
metadatos, (3) decisión o control con **umbrales derivados de los datos**, (4) **una métrica de sistema** con
valor antes y después. Los gemelos digitales solo cuentan si se verifican con mediciones de una FrED real.

| Criterio | Peso | Qué hay que mostrar en Data-FrED |
|---|---|---|
| Evidencia experimental | 25 | Antes/después con réplicas, intervalos de confianza, fallas inyectadas de forma controlada |
| Racional de ingeniería | 20 | Por qué esas señales, por qué esos umbrales (percentiles de datos normales, tasa de falsas alarmas objetivo) |
| Utilidad de los datos | 20 | Un dataset abierto, alineado en el tiempo, con esquema, unidades, metadatos y etiquetas |
| Manufacturabilidad | 15 | Hack replicable: software + sensor barato (INA219 ≈ USD 3) |
| Originalidad | 10 | Sensor virtual de balance de masa, diagnóstico de fallas, gemelo validado |
| Comunicación | 10 | Dashboard, póster, video de 90 s |

## 2. Qué datos importan

### 2.1 Lo que el firmware ya registra (`database.py`)

| Señal | Frecuencia | Unidad | Para qué sirve |
|---|---|---|---|
| Temperatura cruda y filtrada, setpoint | 10 Hz | °C | Estabilidad térmica, salud del termistor |
| **Duty del calentador** | 10 Hz | % | **Salud del calentador**: un calentador degradado no cambia la temperatura (el PID compensa) pero sí sube el duty (sim: 40 % → 90 % con la temperatura fija en 95 °C) |
| Ganancias Kp/Ki/Kd | 10 Hz | – | Trazabilidad de la configuración |
| rpm del extrusor (comando) | 20 Hz | rpm | Entrada de alimentación de preforma (no hay medición real) |
| rpm del carrete (encoder), setpoint, duty | 10 Hz | rpm, % | **Salud del engrane**: el desgaste sube duty y ripple de rpm |
| Duty del ventilador | 10 Hz | % | Condición de enfriamiento |
| **Diámetro (cámara)**, setpoint | ~10 Hz | mm | Variable de calidad: SPC, yield, Cpk |

### 2.2 Problemas del pipeline actual que hay que arreglar (encontrados leyendo el código)

1. **El log en lazo abierto del carrete falla siempre**: `spooler.py:271` hace `Database.spooler_rpm.append(...)` pero ese
   atributo no existe en `Database`, así que cada ciclo lanza una excepción y no se guarda nada. Además ese modo no guarda el duty.
2. **El CSV son 5 tablas separadas** con relojes distintos y sin metadatos (ni ID de corrida, ni preforma, ni temperatura ambiente,
   ni coeficiente de calibración). No se puede reanalizar sin trabajo manual.
3. **La cámara devuelve 0.0 cuando falla** y ese 0 se guarda y se promedia (`spooler.get_average_diameter`). Hay que guardar un
   flag `cam_valid` y número de líneas detectadas.
4. **El PID del calentador no tiene anti-windup** (`controller.py`, el comentario dice que sí pero el código no). En simulación
   provoca un sobrepaso hasta el corte térmico de 105 °C; la tesis 2024 reporta 15 °C de sobrepaso.
5. **El PID del carrete mapea la salida del PID a duty sin feed-forward** y la integral está topada en ±100 → error permanente de
   rpm. En simulación: setpoint 58 rpm, medido ≈ 51 rpm (−6.8 rpm). *Hay que verificarlo en el kit.*
6. **Con las ganancias por defecto del GUI** (1.0/0.001/0.05) el calentador no llega al setpoint en simulación (se queda ~10 °C abajo).
   Depende de pérdidas térmicas que aún no medimos: es lo primero que conviene probar en el kit.
7. El lazo de diámetro (comentado) tiene `max(min(rpm, 0), 60)`, que siempre da 60.
8. Termistor: el firmware usa NTC 100 kΩ, β = 3977 y resistencia fija de 100 kΩ; la tesis dice "NTC 3950 10K" y
   `Moving_AVG_TEMP.py` usa 10 kΩ. Si el kit trae un NTC de 10 kΩ, 95 °C reales se leerían como ~194 °C. Hay que revisar la pieza.
   Con el ADC de 10 bits, la resolución a 95 °C es de ≈ 0.5 °C por LSB, que es el piso de incertidumbre de la temperatura.
9. La calibración de la cámara en el firmware usa una referencia de 0.94 mm; la tesis usó un hilo de 0.45 mm. Conviene calibrar
   con dos diámetros para tener ganancia y offset.

### 2.3 Datos nuevos de bajo costo que proponemos agregar

| Dato | Cómo | Para qué |
|---|---|---|
| `cam_valid`, número de líneas, contraste/brillo del frame | Software | Salud de la cámara, distinguir falla de sensor vs falla de proceso |
| Corriente del motor del carrete | INA219 (I²C, ≈ USD 3) | Desgaste del engrane antes de que afecte al diámetro |
| Pasos acumulados del stepper → preforma consumida | Software | Balance de masa, fin de preforma |
| **Sensor virtual de balance de masa** | `d² · v_carrete / (d_preforma² · v_alimentación)` | Separa patinaje u obstrucción del extrusor (baja) de una cámara descalibrada (sube) |
| Temperatura ambiente, ID de preforma, ID de corrida y operador | Metadatos | Variabilidad entre corridas, entre máquinas y entre preformas |
| *(Opcional)* 2.º sensor de temperatura (termopar o IR) | MAX6675 ≈ USD 5 | Validar la temperatura de forma independiente (redundancia ante deriva del termistor) |

## 3. Propuesta: **FrED Health Monitor** (SPC + mantenimiento predictivo con gemelo validado)

### El lazo completo

1. **Sensado**: señales existentes + `cam_valid` + corriente del motor + sensor virtual de balance de masa. Incertidumbre:
   temperatura ±0.5 °C (ADC) + calibración; diámetro con un hilo de referencia (media ± σ); corriente con la hoja de datos del INA219.
2. **Pipeline**: un único log de 10 Hz, alineado en el tiempo, con `meta.json` (escenario, parámetros, calibración) y esquema
   (`fred_sim/schema.py`). El mismo formato sirve para datos simulados y reales.
3. **Decisión**: monitor multivariable Hotelling T² + EWMA. **El umbral se calcula con datos**: percentil 99.9 del estadístico
   en corridas normales (fase I), validado en corridas normales que no se usaron (tasa de falsas alarmas). Al alarmar se muestran
   las 3 variables que más contribuyen, una firma de diagnóstico y un **procedimiento escrito para el operador** (qué revisar
   según la firma: recalibrar la cámara, revisar el engrane, revisar el calentador).
4. **Métrica de sistema** (a declarar). Recomendación:
   - **Principal: tasa de desperdicio = % de la longitud de fibra fuera de tolerancia (±0.05 mm)** durante corridas con fallas
     inyectadas. *Antes*: operación estándar (el operador mira la gráfica). *Después*: Health Monitor + procedimiento.
   - **Secundaria: tiempo medio de detección de fallas** y **falsas alarmas por hora**.

### Resultados preliminares en simulación (60 corridas, `reports/monitor_sim_v1/`)

| Resultado | Valor (simulación, sin calibrar) |
|---|---|
| Falsas alarmas en corridas normales de validación | 0 por hora (≈ 1.35 h monitoreadas, 4 corridas) |
| Fallas detectadas | 85 % |
| Mediana del tiempo de detección | ≈ 100 s |
| Diagnóstico correcto (8 clases, leave-one-out) | ≈ 83 % (12.5 % sería azar); falla sobre todo en patinaje vs obstrucción |
| Fallas fáciles | desgaste de engrane (≈ 43 s), deriva del termistor (≈ 19 s), calentador y obstrucción (≈ 70–80 s) |
| Fallas difíciles | ventilador (el lazo de diámetro lo compensa), patinaje intermitente (≈ 500 s) |

Lo que esto nos dice para el diseño: el **duty** (del calentador y del carrete) es mejor indicador temprano que las variables
controladas. Las confusiones que quedan son patinaje del extrusor vs obstrucción (ambas bajan la alimentación) y el ventilador,
que casi no se detecta: ahí un sensor extra (encoder en el rodillo del extrusor, tacómetro del ventilador) tiene un argumento
de ingeniería claro. Nota: una primera versión escalaba `temp_spike_rate` con MAD = 0 y el diagnóstico caía a 49 %; se corrigió
con un piso de 0.5·σ en la escala.

Con el baseline también se ve el problema de calidad: en lazo abierto o con PID de rpm, el diámetro baja con el tiempo (el carrete
crece). En simulación eso deja ~35 % en especificación, contra ~98 % con la cascada de diámetro. Esto coincide en forma con la
tesis 2024 (Fig. 3.17 vs 3.22), pero falta medirlo.

### Experimento real (para las 11 semanas)

* **Fallas inyectadas de forma segura y reproducible** (sin desactivar interlocks, corte térmico ni guardas):
  calentador → limitar el duty máximo en software (simula pérdida de potencia); engrane → freno de fricción calibrado sobre el
  eje; patinaje → aflojar la tensión del rodillo; obstrucción → bajar la temperatura de proceso; ventilador → desconectarlo;
  iluminación → cambiar o tapar la lámpara; calibración → coeficiente de cámara ±15 %.
* **Diseño**: ≥ 10 corridas normales (fase I) + ≥ 5 corridas por falla, aleatorizando orden y momento de inicio, y repitiendo
  antes/después con el mismo protocolo. Se reporta la media ± IC 95 % (bootstrap por corrida).
* **El gemelo se valida**: mismas entradas en la sim y en la FrED, con el error reportado (RMSE de temperatura y diámetro). Después
  la sim se usa para generar datos de entrenamiento extra (sim-to-real), siempre declarado.

## 4. Calendario sugerido

| Semana | Fechas | Entregable |
|---|---|---|
| 0 | hasta 21 dic | Simulador listo (este repo); notificación 14 dic; **confirmar la métrica declarada** (se puede cambiar una vez) |
| 1–2 | 21 dic–3 ene | Armar el kit, arreglar el logger (puntos 2.2.1–2.2.3), **baseline temprano** (las reglas lo insisten) |
| 3–4 | 4–17 ene | Identificación del sistema → calibrar `params.py`; validar sim vs real; INA219 |
| 5–6 | 18–31 ene | Fase I: corridas normales; umbrales; dashboard en vivo |
| 7–8 | 1–14 feb | Fase II: fallas inyectadas antes/después; diagnóstico |
| 9 | 15–21 feb | Análisis estadístico, dataset público con esquema |
| 10–11 | 22 feb–8 mar | Resumen técnico (4 pp), póster de 120×90 cm, video de 90 s, declaración de uso de IA → **8 mar** |

## 5. Siguientes pasos del simulador

* Calibrar con datos reales (ver `README_SIM.md`).
* Dashboard interactivo (web) para la demo y el video.
* Exportar al formato CSV del firmware para usar las mismas herramientas.
* Clasificador con más datos (Random Forest o LSTM). El repo `fred_simulation_model` trae un LSTM entrenado con datos de 2021 de la
  versión de investigación de FrED (otro hardware, columnas sin documentar): sirve como referencia, no como evidencia.
* Multi-FrED: comparar máquinas con el mismo monitor (variación entre unidades).

## Atribución

Código base: `mit-fredfactory/fred-device` y `fred_simulation_model` (Kim et al.). Parámetros y modelo: tesis MEng MIT de
Zhang (2024) y Bradley (2023). Simulador y análisis escritos con ayuda de Claude (Anthropic), lo que hay que declarar en el AI-use disclosure.
