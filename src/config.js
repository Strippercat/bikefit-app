// Configuración compartida: disciplinas, rangos y lógica de semáforo.
// Fundamento de los rangos: ver LEEME.md, sección "Fundamento científico".

export const VERSION = "3.2.0";

export const DISCIPLINAS = {
  ruta_recreativa: "Ruta recreativa",
  ruta_competitiva: "Ruta competitiva",
  mtb: "MTB",
  triatlon: "Triatlón",
};

// clave corta -> [columna CSV, nombre visible]
export const ANGULOS = {
  rodilla: ["angulo_rodilla", "Rodilla"],
  cadera: ["angulo_cadera", "Cadera"],
  codo: ["angulo_codo", "Codo"],
  hombro: ["angulo_hombro", "Hombro"],
  tobillo: ["angulo_tobillo", "Tobillo"],
  torso: ["angulo_torso_horizontal", "Torso (vs. horizontal)"],
};
export const CLAVES = Object.keys(ANGULOS);

// [min, max] en grados, en ÁNGULO INTERIOR medido EN MOVIMIENTO (video).
// null = no aplica en esa disciplina. Las fuentes están en FUENTES y en LEEME.md.
//
// Rodilla (cadera-rodilla-tobillo) en su extensión máxima de cada pedalada.
//   Dinámico: 30-40° de flexión (Ferrer-Roca 2012); 32-42° en Retul 3D
//   (Scoz 2021). La medición estática da ~8° menos flexión que la
//   dinámica (Bini & Hume 2014), por eso NO se usa el 25-35° estático.
//   interior = 180 - flexión.
// Cadera (hombro-cadera-rodilla) en su punto MÁS CERRADO (pedal arriba):
//   55-65° ruta (Burt 2014), 66-76° Retul (muestra MTB, Scoz 2021).
// Torso vs. horizontal: 45-55° recreativo, 30-45° ruta rápida (Burt 2014);
//   50-65° Retul (muestra MTB). La posición erguida es la más cómoda para
//   recreativos (Priego Quesada 2017).
// Codo: flexión 20-30° en manetas (Burt 2014; 19±8° Holliday & Swart 2021)
//   -> interior 150-160°.
// Hombro (cadera-hombro-codo): 60-70° Retul (MTB). En ruta no hay valor
//   científico (Holliday & Swart 2021: "none to date"); 80-95° es práctica
//   de fitters (BikeFitAdviser) -> orientativo.
// Tobillo en el punto bajo: 90-100° Retul (AAB). Ángulo entre la línea
//   rodilla-tobillo y la línea talón-pie, como lo define Retul.
export const RANGOS = {
  ruta_recreativa: { rodilla: [140, 148], cadera: [62, 72], codo: [150, 160], hombro: [80, 95], tobillo: [90, 100], torso: [45, 55] },
  ruta_competitiva: { rodilla: [142, 150], cadera: [55, 65], codo: [150, 160], hombro: [80, 95], tobillo: [90, 100], torso: [30, 45] },
  mtb: { rodilla: [138, 148], cadera: [66, 76], codo: [150, 160], hombro: [60, 70], tobillo: [90, 100], torso: [50, 65] },
  triatlon: { rodilla: [140, 150], cadera: [50, 60], codo: null, hombro: null, tobillo: [90, 100], torso: [15, 25] },
};

// Qué tan sólido es cada rango: "evidencia" (estudios), "referencia"
// (base de datos de fitters / consenso), "orientativo" (experiencia práctica).
export const SOLIDEZ = {
  rodilla: "evidencia", cadera: "referencia", codo: "referencia",
  hombro: "orientativo", tobillo: "referencia", torso: "referencia",
};
export const FUENTES = {
  rodilla: "Ferrer-Roca et al. 2012 (JSCR); Bini & Hume 2014; Scoz et al. 2021 (Retul 3D)",
  cadera: "Burt 2014 (ruta); Scoz et al. 2021 (Retul, MTB)",
  codo: "Burt 2014; Holliday & Swart 2021",
  hombro: "Scoz et al. 2021 (Retul, MTB); ruta: práctica de fitters",
  tobillo: "Scoz et al. 2021 (Retul 3D)",
  torso: "Burt 2014; Scoz et al. 2021; Priego Quesada et al. 2017",
};

export const MOMENTO = {
  rodilla: "extensión máxima de cada pedalada",
  cadera: "punto más cerrado (pedal arriba)",
  codo: "mediana durante el pedaleo",
  hombro: "mediana durante el pedaleo",
  tobillo: "punto bajo del pedaleo (línea rodilla-tobillo vs. talón-pie)",
  torso: "mediana durante el pedaleo",
};

export const TOLERANCIA_VERDE = 2.5;
export const AMBAR_PAD = { rodilla: 5, cadera: 8, codo: 8, hombro: 10, tobillo: 8, torso: 6 };

export const CAUSAS = {
  rodilla: {
    bajo: "Rodilla muy flexionada en el punto bajo: sillín probablemente demasiado bajo (sobrecarga la rótula).",
    alto: "Pierna demasiado estirada: sillín probablemente demasiado alto (riesgo en isquiotibiales y báscula de cadera).",
  },
  cadera: {
    bajo: "Cadera muy cerrada: posición muy agresiva o sillín bajo/adelantado; causa frecuente de dolor lumbar.",
    alto: "Cadera muy abierta: alcance corto o manillar alto; revísalo junto con el torso.",
  },
  codo: {
    bajo: "Codos muy flexionados: manillar probablemente demasiado cerca o bajo.",
    alto: "Codos casi bloqueados: transmiten cada vibración a hombros, cuello y muñecas; acerca el manillar o relaja los brazos.",
  },
  hombro: {
    bajo: "Cockpit cerrado/comprimido: revisa alcance (reach) o altura del manillar.",
    alto: "Brazo muy adelantado: alcance largo; mucho peso pasa a las manos.",
  },
  tobillo: {
    bajo: "Tobillo muy flexionado: reduce potencia y fatiga gemelos y fascia plantar.",
    alto: "Tobillo muy extendido: puede indicar sillín alto o calas muy adelantadas.",
  },
  torso: {
    bajo: "Torso más inclinado que el rango objetivo (más agresivo de lo esperado para esta disciplina).",
    alto: "Torso más erguido que el rango objetivo: cockpit corto y/o alto.",
  },
};

export const ORDEN_ESTADO = { rojo: 3, ambar: 2, verde: 1, na: 0 };

export const COLOR_ESTADO = { verde: "#3cb45a", ambar: "#dcaa1e", rojo: "#d23c3c", na: "#9a9a9a" };

/** Devuelve [estado, direccion]: estado verde/ambar/rojo/na, dirección bajo/alto/null. */
export function clasificar(valor, rango, clave) {
  if (valor == null || !Number.isFinite(valor) || !rango) return ["na", null];
  const [min, max] = rango;
  const pad = AMBAR_PAD[clave] ?? 5;
  if (valor >= min - TOLERANCIA_VERDE && valor <= max + TOLERANCIA_VERDE) return ["verde", null];
  const dir = valor < min ? "bajo" : "alto";
  if (valor >= min - pad && valor <= max + pad) return ["ambar", dir];
  return ["rojo", dir];
}

// Modelos de MediaPipe Pose Landmarker. Se buscan primero dentro de la app
// (./models, se incluyen al compilar) y si no están, en los servidores de Google.
export const MODELOS = {
  lite: "pose_landmarker_lite.task",
  full: "pose_landmarker_full.task",
  heavy: "pose_landmarker_heavy.task",
};
export const URL_MODELO = (t) =>
  `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${t}/float16/latest/pose_landmarker_${t}.task`;
