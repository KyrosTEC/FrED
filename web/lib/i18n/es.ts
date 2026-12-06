import type { Dict } from "./core";

// Must match the shape of ./en.ts exactly: a missing or extra key fails the type check (and the build).
const n = (x: number) => x.toLocaleString("es-MX");

export const es: Dict = {
  meta: {
    title: "Kyros Sentinel · FrED 2027",
    description: "Un monitor de salud basado en la física que le dice al operador de la FrED qué está fallando, por qué y qué hacer. Propuesta del equipo Kyros para Hack-a-FrED 2027 · Data-FrED.",
  },
  brand: { subtitle: "Health Monitor · Hack-a-FrED 2027" },
  og: {
    tagline: "Le dice al operador de la FrED qué está fallando, por qué y qué hacer, antes de que la fibra salga de especificación.",
    alt: "Kyros Sentinel, un monitor de salud para la FrED: la FrED en isométrico con lecturas en vivo de extrusor, calentador, ventiladores, cámara y carrete, junto al logo de Kyros.",
  },
  solution: {
    button: "La solución",
    summary: "Un monitor de salud basado en la física que le dice al operador de la FrED qué está fallando, por qué y qué hacer, antes de que la fibra salga de especificación.",
    statusTitle: "En qué estado está:",
    status: "este sitio es un prototipo inicial que corre sobre un simulador. Lo que sigue es lo que vamos a construir y probar en una FrED real durante la competencia.",
    problemTitle: "El problema",
    problem: "La FrED guarda sus datos solo al terminar la corrida, así que nadie ve una falla si no está frente a la máquina. La cámara es poco confiable con vibración, desenfoque y cambios de luz, y el control de diámetro compensa algunas fallas y las esconde. Mientras tanto, la fibra sigue saliendo fuera de tolerancia.",
    buildTitle: "Qué vamos a construir",
    build: [
      ["Gemelo digital híbrido", "Un modelo físico ajustado a nuestra FrED, más una red neuronal pequeña que aprende solo lo que la física no explica."],
      ["Medición robusta del diámetro", "Descarta las imágenes malas, y un sensor virtual estima el diámetro cuando la cámara no es confiable."],
      ["Monitor Sentinel", "Compara lo predicho con lo medido (Hotelling T² + EWMA). Cada alarma da la causa probable, o “desconocida”, y una acción."],
      ["Mejor control de diámetro", "Anticipa los cambios con el balance de masa y compensa el retardo, comparado contra el PID original."],
      ["Datos en vivo", "Cada máquina envía sus lecturas por MQTT, con su propio ID, a este portal. Las alarmas siguen en la máquina si se cae la red."],
    ],
    metricTitle: "El número que queremos mejorar",
    metric: "% de la longitud de fibra con diámetro fuera del objetivo ± 0.05 mm",
    target: "El valor actual se desconoce: lo mediremos en la FrED original en las primeras dos semanas. La meta es bajarlo al menos 50%, sin producir menos que la original y con máximo 1 falsa alarma por cada 8 h de operación normal.",
    measureTitle: "Cómo lo vamos a medir",
    measure: "La misma prueba en la FrED original y después con Kyros Sentinel: al menos 10 corridas normales y 5 por perturbación, en orden aleatorio. La cámara se calibra con alambres de referencia y se verifica con micrómetro. Publicaremos los datos abiertos. La simulación guía el diseño, pero nunca cuenta como evidencia.",
  },
  lang: { group: "Idioma", en: "English", es: "Español" },
  theme: { group: "Tema", light: "Tema claro", dark: "Tema oscuro" },

  phase: { heatup: "calentando", extruding: "extruyendo", preform_empty: "sin preforma" },
  monitor: { label: "Monitor", alarm: "Alarma", normal: "Operación normal", waiting: "En espera" },
  status: { time: "Tiempo", phase: "Fase" },
  modes: { diameter_cascade: "Cascada de diámetro", rpm_pid: "PID de rpm (firmware)", open_loop: "Lazo abierto (duty fijo)" },

  faults: {
    heater_degradation: "Calentador pierde potencia",
    thermistor_drift: "Termistor lee bajo",
    gearbox_wear: "Desgaste del engrane del carrete",
    extruder_slip: "Patinaje del engrane del extrusor",
    nozzle_clog: "Obstrucción parcial",
    fan_failure: "Ventilador detenido",
    camera_lighting: "Iluminación / lente sucio",
    camera_miscalibration: "Cámara descalibrada",
  },
  features: {
    heater_duty_mean: "duty calentador", temp_err_mean: "error temp.", temp_std: "variación temp.", temp_spike_rate: "picos termistor",
    spool_duty_mean: "duty carrete", spool_rpm_err: "error rpm", spool_rpm_std: "ripple rpm", current_mean: "corriente",
    current_std: "ripple corriente", diam_med: "diámetro", diam_iqr: "dispersión diám.", diam_err: "error diámetro",
    cam_valid_ratio: "frames válidos", massbal_ratio: "balance de masa",
  },
  zones: {
    ext: { label: "Extrusor", part: "Motor a pasos, engrane motriz y palanca de presión" },
    blk: { label: "Calentador", part: "Bloque, cartucho, termistor y boquilla" },
    fan: { label: "Ventiladores", part: "Dos sopladores radiales que enfrían la fibra" },
    cam: { label: "Cámara", part: "Microscopio USB y cuatro poleas de medición" },
    spool: { label: "Carrete", part: "Motor DC, caja de engranes y yugo escocés" },
  },
  actions: {
    heater_degradation: ["Revisa el cartucho calefactor y su conector.", "Subir el setpoint no lo corrige: el duty ya va alto."],
    thermistor_drift: ["Recalibra o cambia el termistor.", "El bloque puede estar más caliente de lo que se lee: no subas el setpoint."],
    gearbox_wear: ["Inspecciona el engrane del carrete y la caja.", "Baja las rpm del carrete hasta reemplazarlo."],
    extruder_slip: ["Ajusta el resorte de la palanca de presión.", "Limpia el engrane motriz: la barra resbala."],
    nozzle_clog: ["Purga la boquilla: sube 5 °C y baja el extrusor.", "Si persiste, desmonta y limpia la boquilla."],
    fan_failure: ["Revisa el soplador: conector u obstrucción.", "Sin enfriamiento el diámetro se adelgaza."],
    camera_lighting: ["Limpia el lente y revisa la iluminación.", "El control de diámetro está a ciegas mientras tanto."],
    camera_miscalibration: ["Recalibra la escala de la cámara con un patrón.", "El diámetro leído no es el real."],
  },

  center: {
    region: "FrED en vivo", eyebrow: "Gemelo en vivo", breadcrumb: "Ubicación",
    hint: "Toca una parte de la máquina para ver su detalle.", showAll: "Ver todo",
  },
  toolbar: {
    label: "Simulación", pause: "Pausa", resume: "Continuar", speed: "Velocidad",
    reset: "Reiniciar", refill: "Cargar preforma nueva", refillShort: "Preforma", copy: "Copiar CSV",
  },
  copy: {
    okTitle: "CSV copiado",
    okText: (rows: number) => `${n(rows)} filas a 10 Hz, mismo esquema que fred_sim. Pégalo en una hoja de cálculo o en Python.`,
    failTitle: "No se pudo copiar",
    failText: "El navegador no dejó escribir en el portapapeles.",
    close: "Cerrar aviso",
  },

  overview: "Panorama",
  health: {
    title: "Salud del proceso",
    t2: (t2: string, ucl: string) => `T² ${t2} / límite ${ucl}`,
    alarmTitle: "Fuera de lo normal", normalTitle: "Dentro de lo normal", waitTitle: "Aprendiendo el arranque",
    alarmText: "El monitor detectó un patrón anómalo en las señales.",
    normalText: "Todas las señales coinciden con las corridas sanas.",
    waitText: "El monitor evalúa 3 min después de que empieza la extrusión.",
    expand: "Ampliar gráfica de salud",
  },
  rec: {
    title: "Acción recomendada",
    where: (zone: string, sim: string) => `en ${zone} · similitud ${sim}`,
    closeA: "Diagnóstico ajustado: también podría ser",
    closeB: (sim: string) => `(${sim}). Revisa ambas antes de desarmar.`,
    see: (zone: string) => `Ver ${zone}`,
    attend: "Atender en la máquina",
  },
  kpi: { yield: "Fibra en tolerancia", dMass: "Diámetro (masa)", target: (v: string) => `objetivo ${v}` },
  subsys: { title: "Subsistemas", check: "Revisar", ok: "Sin anomalías", noReading: "sin lectura" },

  detailRegion: "Detalle",
  tabs: { detail: "Detalle", faults: "Simular fallas", log: "Bitácora" },
  lab: {
    intro: "Rompe algo a propósito y mide cuánto tarda el monitor en notarlo y si acierta la causa. Lo que inyectas aquí el operador no lo ve.",
    type: "Tipo", severity: "Severidad (0.1 – 1)", ramp: "Rampa (s, 0 = escalón)", inject: "Inyectar falla",
    demo: "Demo: desgaste gradual del engrane del carrete (rampa 300 s).",
    over: (s: number) => ` en ${s} s`,
    detectedIn: (s: number) => `detectada en ${s} s`, notDetected: "aún sin detectar", remove: "Quitar",
    note: "Datos simulados con fred_sim v0.1 (parámetros no calibrados contra una FrED real). Monitor ajustado con 8 corridas normales; en validación: 0 falsas alarmas/h, 85 % de fallas detectadas, mediana de detección ≈ 100 s, diagnóstico ≈ 83 % (8 clases, leave-one-out). El monitor se entrenó en modo cascada a 95 °C, 0.40 mm y fan 30 %.",
  },
  detail: {
    subsystem: "Subsistema", process: "Proceso completo", line: "Toda la línea",
    pointsHere: "El monitor apunta a este subsistema.", topVars: "Variables que más se salieron", settings: "Ajustes",
    stats: {
      yield: "Fibra en tolerancia", camDia: "Diámetro cámara", preform: "Preforma", extruder: "Extrusor", preformLeft: "Preforma restante",
      phase: "Fase", block: "Bloque", setpoint: "Setpoint", heaterDuty: "Duty calentador", fans: "Ventiladores", diameter: "Diámetro",
      validFrames: "Frames válidos", target: "Objetivo", spool: "Carrete", current: "Corriente", duty: "Duty",
    },
    fields: {
      mode: "Modo de control", dset: "Diámetro objetivo (mm)", xset: "Velocidad del extrusor (rpm)", tset: "Setpoint de temperatura (°C)",
      fan: "Ventiladores (%)", rset: "Setpoint del carrete (rpm)", ff: "Feed-forward en el PID del carrete (mejora propuesta)",
    },
  },
  charts: {
    titles: {
      temp: "Temperatura (°C)", effort: "Esfuerzo (%)", spool: "Carrete (rpm)", dia: "Diámetro (mm)",
      diaSlip: "Diámetro (mm): un patinaje adelgaza la fibra",
    },
    series: {
      raw: "cruda", filtered: "filtrada", setpoint: "setpoint", real: "real (sim)", heaterDuty: "duty calentador", spoolDuty: "duty carrete",
      encoder: "encoder", camera: "cámara", target: "objetivo", targetBand: "objetivo ±0.05", t2: "estadístico T²", ucl: "límite de control",
    },
    fault: "falla",
    big: {
      T: { title: "Temperatura del bloque (°C)", about: "Lo que lee el termistor (crudo y filtrado) contra el setpoint; la línea roja es la temperatura real del gemelo." },
      U: { title: "Esfuerzo de actuadores (%)", about: "Cuánto trabajan el calentador y el motor del carrete. Un duty que sube sin razón suele ser la primera pista de una falla." },
      R: { title: "Velocidad del carrete (rpm)", about: "La velocidad medida por el encoder contra la que pide el control de diámetro." },
      D: { title: "Diámetro de la fibra (mm)", about: "Cada punto es una medición de la cámara; la banda gris es la tolerancia de ±0.05 mm." },
      H: { title: "Salud del proceso: T² EWMA (escala log)", about: "Distancia estadística de las señales a las corridas sanas. Arriba de la línea roja de forma sostenida, el monitor declara alarma." },
    },
    window: "Ventana de tiempo", all: "Todo", expand: "Ampliar", expandOf: (title: string) => `Ampliar ${title}`,
    hint: "Pasa el cursor (o el dedo) sobre la gráfica para leer los valores exactos en ese instante. Sigue en vivo mientras corre la simulación; pausa para inspeccionar con calma.",
  },
  log: {
    stable: "Temperatura estable: inicia la extrusión",
    preformEmpty: "Se acabó la preforma",
    alarm: (t2: string, ucl: string, after: number | null) =>
      `ALARMA: T² = ${t2} > ${ucl}` + (after != null ? ` · detectada ${after} s después de inyectar` : " · sin falla inyectada (falsa alarma)"),
    cleared: "Alarma despejada",
    injected: (fault: string, early: boolean) => `Falla inyectada: ${fault}` + (early ? " (el monitor arranca 3 min después de iniciar la extrusión)" : ""),
    repaired: (fault: string) => `Reparada: ${fault}`,
    demoScheduled: (fault: string, ramp: number) => `Falla programada (demo): ${fault} (rampa ${ramp} s)`,
    demoOff: (fault: string) => `Demo desactivada: ${fault}`,
    refill: "Preforma nueva cargada",
    reset: "Simulación reiniciada: calentando desde temperatura ambiente",
    checkedNoFault: (zone: string) => `Se revisó ${zone} y no había falla ahí`,
  },
  figure: {
    label: "FrED 2027 en isométrico: columna de acrílico sobre una base con cuatro patas. Arriba, el motor a pasos con su engrane y la palanca de presión empuja la barra de pegamento hacia el bloque calefactor; la fibra baja entre dos sopladores radiales, pasa por cuatro poleas frente a la cámara-microscopio y se enrolla en el carrete, guiada por el yugo escocés de la caja de engranes. Debajo de la base van la Raspberry Pi y la PCB.",
  },
};
