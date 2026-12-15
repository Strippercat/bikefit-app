// Vista FRONTAL (de frente o desde atrás): cómo se mueven las rodillas y la
// cadera hacia los lados, si la pelvis se mece y si los hombros van parejos.
//
// Referencias (rangos de la base de datos de Retul publicados por
// Scoz et al. 2021, BMJ Open Sport Exerc Med 7:e001096 y Sensors 21:4473):
//   - Recorrido lateral de la rodilla (KLT): 5-36 mm
//   - Inclinación del recorrido de la rodilla (KTT): -2 a 4°
//     (+ = la rodilla se aleja del cuadro al subir; - = se acerca)
//   - Recorrido lateral de la cadera (HLT): 5-20 mm
// Balanceo de pelvis: adultos sanos 7,1 ± 2,5° (2-11,7°) de rango por
// pedalada con captura 3D ("Cycling kinematics in healthy adults for
// musculoskeletal rehabilitation guidance", BMC Musculoskelet Disord 2021).
// Con video 2D y los puntos de cadera de MediaPipe es aproximado.
//
// Robustez: en tomas de frente MediaPipe confunde a veces izquierda y
// derecha. Por eso cada par (caderas, rodillas, tobillos, pies, hombros) se
// ordena por su posición en la imagen, y el lado anatómico se decide por
// mayoría al final (de frente, la pierna derecha del ciclista queda a la
// izquierda de la imagen; desde atrás, al revés).

import { OneEuro } from "./geometria.js";

const fin = Number.isFinite;
const r1 = (x) => Math.round(x * 10) / 10;
const mediana = (a) => {
  const s = a.filter(fin).sort((x, y) => x - y);
  if (!s.length) return NaN;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Índices MediaPipe (izquierda, derecha)
const PARES = {
  hombro: [11, 12], cadera: [23, 24], rodilla: [25, 26], tobillo: [27, 28], talon: [29, 30], pie: [31, 32],
};
export const PUNTOS_FRONTAL = Object.keys(PARES);

// Métricas evaluadas. rango null en un extremo = sin límite por ese lado.
export const METRICAS_FRONTAL = {
  rodilla_lateral: {
    nombre: "Recorrido lateral de la rodilla", unidad: "mm", porPierna: true,
    rango: [null, 36], referencia: "5-36 mm", tol: 3, pad: 10, solidez: "referencia",
    fuente: "Retul (Scoz et al. 2021)", momento: "cuánto se mueve la rodilla de lado a lado en cada pedalada (mediana)",
  },
  rodilla_inclinacion: {
    nombre: "Inclinación del recorrido de la rodilla", unidad: "°", porPierna: true,
    rango: [-2, 4], referencia: "-2° a 4°", tol: 1, pad: 3, solidez: "referencia",
    fuente: "Retul (Scoz et al. 2021)", momento: "+ = la rodilla se aleja del cuadro al subir; - = se acerca",
  },
  cadera_lateral: {
    nombre: "Recorrido lateral de la cadera", unidad: "mm", porPierna: true,
    rango: [null, 20], referencia: "5-20 mm", tol: 2, pad: 6, solidez: "referencia",
    fuente: "Retul (Scoz et al. 2021)", momento: "cuánto se mueve cada cadera de lado a lado en cada pedalada",
  },
  pelvis: {
    nombre: "Balanceo de la pelvis", unidad: "°", porPierna: false,
    rango: [null, 10], referencia: "≤ 10° (sanos: 7 ± 2,5°)", tol: 1, pad: 3, solidez: "orientativo",
    fuente: "BMC Musculoskelet Disord 2021 (adultos sanos, 3D); en 2D es aproximado",
    momento: "cuánto se inclina la línea de las caderas en cada pedalada",
  },
  hombros: {
    nombre: "Inclinación de hombros", unidad: "°", porPierna: false,
    rango: [null, 3], referencia: "≤ 3°", tol: 1, pad: 3, solidez: "orientativo",
    fuente: "práctica de fitters", momento: "inclinación media de la línea de los hombros",
  },
};

export const CAUSAS_FRONTAL = {
  rodilla_lateral: "La rodilla se mueve mucho hacia los lados. Causas frecuentes: calas mal orientadas o con poco juego (float), falta de soporte del arco del pie (cuñas o plantillas), sillín muy alto o muy bajo, o debilidad del glúteo medio. Si hay dolor de rodilla, revísalo con un fitter.",
  rodilla_inclinacion: {
    alto: "La rodilla se abre (se aleja del cuadro) al subir el pedal. Suele relacionarse con la rotación de la cala, la separación entre pedales (Q-factor) o la forma del pie (cuñas varo).",
    bajo: "La rodilla se va hacia el cuadro al subir el pedal. Revisa la rotación y posición lateral de la cala, cuñas o separadores de pedal; también puede ser debilidad de cadera.",
  },
  cadera_lateral: "La cadera se desplaza de lado a lado. Suele indicar un sillín alto, un sillín que no calza con el ciclista o poca estabilidad del tronco.",
  pelvis: "La pelvis se mece en cada pedalada. La causa más común es un sillín alto (la cadera baja para alcanzar el pedal); también diferencia de largo de piernas o calas desparejas.",
  hombros: "Los hombros van inclinados hacia un lado. Puede venir de la pelvis torcida en el sillín, diferencia de largo de piernas o del alcance al manubrio.",
};

export function clasificarFrontal(v, m) {
  if (v == null || !fin(v)) return "na";
  const [mn, mx] = m.rango;
  const bajo = mn != null ? mn - v : -Infinity, alto = mx != null ? v - mx : -Infinity;
  const exceso = Math.max(bajo, alto);
  if (exceso <= m.tol) return "verde";
  if (exceso <= m.tol + m.pad) return "ambar";
  return "rojo";
}

/** Convierte landmarks en puntos ordenados por la imagen (a = izquierda de
 *  la imagen, b = derecha). Devuelve también si MediaPipe cree que el
 *  ciclista mira a la cámara (su cadera izquierda queda a la derecha). */
export class CalculadorFrontal {
  constructor({ visMin = 0.5, suavizado = true } = {}) {
    this.visMin = visMin;
    this.suavizado = suavizado;
    this.filtros = {};
    for (const k of PUNTOS_FRONTAL) for (const s of ["a", "b"]) this.filtros[k + s] = [new OneEuro(), new OneEuro()];
    this.votosFrente = 0;
    this.votos = 0;
  }

  reset() { for (const [fx, fy] of Object.values(this.filtros)) { fx.reset(); fy.reset(); } }

  calcular(lms, w, h, t) {
    if (!lms) { this.reset(); return null; }
    const p = { a: {}, b: {} };
    let vis = 1;
    for (const [k, [il, ir]] of Object.entries(PARES)) {
      const L = lms[il], R = lms[ir];
      const [A, B] = L.x <= R.x ? [L, R] : [R, L];
      for (const [s, q] of [["a", A], ["b", B]]) {
        let x = q.x * w, y = q.y * h;
        if (this.suavizado) { x = this.filtros[k + s][0].filtrar(x, t); y = this.filtros[k + s][1].filtrar(y, t); }
        p[s][k] = { x, y, v: q.visibility ?? 1 };
      }
      if (k !== "talon" && k !== "pie") vis = Math.min(vis, L.visibility ?? 1, R.visibility ?? 1);
      if (k === "cadera") { this.votos++; if (L.x > R.x) this.votosFrente++; }
    }
    const ok = vis >= this.visMin;
    const ang = (u, v) => (Math.atan2(v.y - u.y, v.x - u.x) * 180) / Math.PI; // + = b más abajo
    const todos = lms.map((l) => ({ x: l.x * w, y: l.y * h, v: l.visibility ?? 1 }));
    return {
      puntos: p, todos, vis, ok,
      pelvis: ok ? ang(p.a.cadera, p.b.cadera) : null,
      hombros: ok ? ang(p.a.hombro, p.b.hombro) : null,
    };
  }

  /** "frente" si el ciclista mira a la cámara, "atras" si da la espalda. */
  get vista() { return this.votos && this.votosFrente / this.votos >= 0.5 ? "frente" : "atras"; }
}

/** Lado anatómico de las columnas a/b según la vista. */
export const ladoDe = (s, vista) => ((s === "a") === (vista === "frente") ? "derecha" : "izquierda");

// ------------------------------------------------------------ análisis

function encontrarPicos(v, distMin) {
  const c = [];
  for (let i = 1; i < v.length - 1; i++) if (fin(v[i]) && v[i] > (v[i - 1] ?? -Infinity) && v[i] >= (v[i + 1] ?? -Infinity)) c.push(i);
  c.sort((i, j) => v[j] - v[i]);
  const tomados = [];
  for (const i of c) if (tomados.every((j) => Math.abs(i - j) >= distMin)) tomados.push(i);
  return tomados.sort((i, j) => i - j);
}

function suavizar(v, w) {
  return v.map((_, i) => {
    let s = 0, n = 0;
    for (let j = i - (w >> 1); j <= i + (w >> 1); j++) if (fin(v[j])) { s += v[j]; n++; }
    return n ? s / n : NaN;
  });
}

function interpolar(v) {
  const o = v.slice();
  let ult = -1;
  for (let i = 0; i < o.length; i++) {
    if (!fin(o[i])) continue;
    if (ult >= 0 && i - ult > 1) for (let j = ult + 1; j < i; j++) o[j] = o[ult] + ((o[i] - o[ult]) * (j - ult)) / (i - ult);
    ult = i;
  }
  return o;
}

/**
 * registros: [{ t, p: {a:{cadera,rodilla,...}, b:{...}} | null, ok, pelvis, hombros }]
 * opciones: { vista: "frente"|"atras", ciclista: {altura_cm}, minCycleTime }
 */
export function analizarFrontal(registros, { vista = "frente", ciclista = {}, minCycleTime = 0.3, fuente = "" } = {}) {
  const regs = registros.filter((r) => r && fin(r.t));
  if (regs.length < 10) throw new Error("Muy pocos cuadros para analizar (¿se detectó al ciclista?).");
  const n = regs.length;
  const t = regs.map((r) => r.t);
  const fps = n / Math.max(t[n - 1] - t[0], 1e-6);
  const val = (s, k, e) => regs.map((r) => (r.p && r.ok ? r.p[s][k][e] : NaN));
  const validos = regs.filter((r) => r.p && r.ok).length;
  if (validos < 10) throw new Error("No hay suficientes cuadros con el ciclista bien detectado. La toma debe ser de frente o desde atrás, con caderas, rodillas y tobillos visibles.");

  const avisos = [];
  if (validos / n < 0.5) avisos.push("El ciclista solo se detectó bien en menos de la mitad de los cuadros: los resultados pueden ser poco fiables.");

  // Escala: la pierna (rodilla-tobillo) se ve casi entera de frente cuando
  // está vertical; su largo es ~0,246 × estatura (Winter 2009).
  const H = Number(ciclista?.altura_cm) * 10;
  const conAltura = H > 1000 && H < 2300;
  const pierna = conAltura ? 0.246 * H : 430;
  if (!conAltura) avisos.push("Sin estatura del ciclista las medidas en mm son aproximadas (se supone 175 cm). Ingrésala en “Datos del ciclista”.");

  // Ciclos: la rodilla baja (y crece) una vez por pedalada. Se usa la
  // pierna con la señal más amplia.
  const yA = interpolar(val("a", "rodilla", "y")), yB = interpolar(val("b", "rodilla", "y"));
  const amp = (v) => { const s = v.filter(fin).sort((x, y) => x - y); return s.length ? s[Math.floor(0.95 * (s.length - 1))] - s[Math.floor(0.05 * (s.length - 1))] : 0; };
  const guia = amp(yA) >= amp(yB) ? yA : yB;
  const w = Math.max(Math.trunc(fps * 0.12), 3);
  const picos = encontrarPicos(suavizar(guia, w), Math.max(Math.trunc(minCycleTime * fps), 1));
  const ciclos = [];
  for (let i = 0; i < picos.length - 1; i++) {
    const ini = picos[i], fin_ = picos[i + 1];
    const dur = t[fin_] - t[ini];
    const buenos = regs.slice(ini, fin_ + 1).filter((r) => r.p && r.ok).length;
    if (dur > 0.25 && dur < 3 && buenos >= 0.7 * (fin_ - ini + 1)) ciclos.push([ini, fin_]);
  }
  if (ciclos.length < 3) avisos.push("Se detectaron menos de 3 pedaladas completas. Graba al menos 10-15 segundos pedaleando de forma continua.");

  // mm por píxel: mediana del largo máximo de la pierna en cada pedalada
  const largo = (s) => regs.map((r) => (r.p && r.ok ? Math.hypot(r.p[s].rodilla.x - r.p[s].tobillo.x, r.p[s].rodilla.y - r.p[s].tobillo.y) : NaN));
  const LA = largo("a"), LB = largo("b");
  const maxPorCiclo = (L) => ciclos.map(([i, j]) => Math.max(...L.slice(i, j + 1).filter(fin)));
  let piernaPx = mediana([...maxPorCiclo(LA), ...maxPorCiclo(LB)].filter(fin));
  if (!fin(piernaPx)) piernaPx = Math.max(...[...LA, ...LB].filter(fin));
  const escala = pierna / piernaPx;

  // ¿Toma equivocada? De frente las caderas se ven separadas (~0,4-0,7 del
  // largo de la pierna); de perfil quedan casi una detrás de la otra.
  const sepCaderas = mediana(regs.map((r) => (r.p && r.ok ? Math.abs(r.p.b.cadera.x - r.p.a.cadera.x) : NaN)));
  const pareceDePerfil = sepCaderas / piernaPx < 0.28;
  if (pareceDePerfil) avisos.unshift("Parece una toma DE PERFIL: las caderas casi se superponen. Esta vista necesita la cámara de frente o desde atrás. Si filmaste de lado, elige “De perfil” en “Vista de la cámara”: estos resultados no son válidos.");

  // Eje del ciclista (línea media de las caderas) y sentido "hacia afuera"
  const mxA = mediana(val("a", "cadera", "x")), mxB = mediana(val("b", "cadera", "x"));
  const centro = (mxA + mxB) / 2;
  const afuera = { a: -1, b: 1 }; // a está a la izquierda de la imagen

  const porCiclo = (fn) => mediana(ciclos.map(([i, j]) => fn(i, j)).filter(fin));
  const rango = (v, i, j) => { const s = v.slice(i, j + 1).filter(fin); return s.length >= 3 ? Math.max(...s) - Math.min(...s) : NaN; };

  const piernas = {};
  for (const s of ["a", "b"]) {
    // Suavizado corto (~0,1 s) para que el ruido de la detección no infle
    // el recorrido (máx - mín es sensible a cuadros sueltos).
    const ws = Math.max(3, Math.round(fps * 0.1) | 1);
    const kx = suavizar(val(s, "rodilla", "x"), ws), ky = val(s, "rodilla", "y");
    const hx = suavizar(val(s, "cadera", "x"), ws);
    const ax = val(s, "tobillo", "x");
    // Inclinación: pendiente de x hacia afuera vs. altura (regresión) por pedalada
    const incl = porCiclo((i, j) => {
      let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0;
      for (let k = i; k <= j; k++) {
        if (!fin(kx[k]) || !fin(ky[k])) continue;
        const arriba = -ky[k], out = afuera[s] * (kx[k] - centro);
        sx += arriba; sy += out; sxx += arriba * arriba; sxy += arriba * out; m++;
      }
      if (m < 5) return NaN;
      const den = sxx - (sx * sx) / m;
      if (den <= 1e-6) return NaN;
      return (Math.atan((sxy - (sx * sy) / m) / den) * 180) / Math.PI;
    });
    // Alineación rodilla-pie en la bajada (la rodilla desciende): + = rodilla por fuera del tobillo
    const alin = [];
    for (let k = 1; k < n; k++) {
      if (fin(kx[k]) && fin(ax[k]) && fin(ky[k]) && fin(ky[k - 1]) && ky[k] > ky[k - 1]) alin.push(afuera[s] * (kx[k] - ax[k]) * escala);
    }
    piernas[s] = {
      lado: ladoDe(s, vista),
      rodilla_lateral: porCiclo((i, j) => rango(kx, i, j) * escala),
      rodilla_inclinacion: incl,
      cadera_lateral: porCiclo((i, j) => rango(hx, i, j) * escala),
      alineacion_mm: mediana(alin),
    };
  }

  const pelv = regs.map((r) => (fin(r.pelvis) ? r.pelvis : NaN));
  const homb = regs.map((r) => (fin(r.hombros) ? r.hombros : NaN));
  const pelvSuave = suavizar(pelv, Math.max(3, Math.round(fps * 0.1) | 1));
  const pelvisRango = porCiclo((i, j) => rango(pelvSuave, i, j));
  const pelvisMedia = mediana(pelv);
  const hombrosMedia = mediana(homb);

  // Evaluación
  const evaluacion = {};
  const nota = (clave, v) => {
    const m = METRICAS_FRONTAL[clave];
    const e = clasificarFrontal(v, m);
    if (e === "verde" || e === "na") return null;
    const c = CAUSAS_FRONTAL[clave];
    return typeof c === "string" ? c : c[v > m.rango[1] ? "alto" : "bajo"];
  };
  for (const [clave, m] of Object.entries(METRICAS_FRONTAL)) {
    if (m.porPierna) {
      const valores = {};
      for (const s of ["a", "b"]) {
        const v = piernas[s][clave];
        valores[piernas[s].lado] = { valor: fin(v) ? r1(v) : null, estado: clasificarFrontal(v, m), nota: nota(clave, v) };
      }
      evaluacion[clave] = { ...m, clave, valores };
    } else {
      const v = clave === "pelvis" ? pelvisRango : Math.abs(hombrosMedia);
      evaluacion[clave] = { ...m, clave, valor: fin(v) ? r1(v) : null, estado: clasificarFrontal(v, m), nota: nota(clave, v) };
    }
  }

  // Perspectiva: de frente la rodilla se acerca a la cámara al subir y parece
  // abrirse (desde atrás, se aleja y parece cerrarse). Si las DOS rodillas
  // muestran la misma inclinación en ese sentido, puede ser la cámara.
  const kA = piernas.a.rodilla_inclinacion, kB = piernas.b.rodilla_inclinacion;
  const sentido = vista === "frente" ? 1 : -1;
  if (fin(kA) && fin(kB) && sentido * kA > 4 && sentido * kB > 4 && Math.abs(kA - kB) < 10)
    avisos.push(`Las dos rodillas parecen ${vista === "frente" ? "abrirse" : "cerrarse"} al subir casi por igual (${r1(kA)}° y ${r1(kB)}°). Puede ser real, pero la perspectiva produce ese mismo efecto cuando la cámara está cerca o en gran angular: ${vista === "frente" ? "la rodilla se acerca a la cámara al subir" : "la rodilla se aleja de la cámara al subir"}. Para confirmarlo, filma a 3-4 m con zoom (no gran angular), a la altura de las rodillas. El recorrido lateral también sale aumentado por este efecto.`);
  // Simetría y lado más bajo
  const izq = piernas.a.lado === "izquierda" ? piernas.a : piernas.b;
  const der = piernas.a.lado === "derecha" ? piernas.a : piernas.b;
  const difRod = Math.abs(izq.rodilla_lateral - der.rodilla_lateral);
  if (fin(difRod) && difRod > 15)
    avisos.push(`Las rodillas se mueven distinto: la ${izq.rodilla_lateral > der.rodilla_lateral ? "izquierda" : "derecha"} se desplaza ${Math.round(difRod)} mm más hacia los lados. Revisa calas y pies de ese lado.`);
  // pelvis + = la cadera "b" está más abajo
  const ladoBajo = (ang) => {
    if (!fin(ang) || Math.abs(ang) < 2) return null;
    const s = ang > 0 ? "b" : "a";
    return ladoDe(s, vista);
  };
  const caderaBaja = ladoBajo(pelvisMedia), hombroBajo = ladoBajo(hombrosMedia);
  if (caderaBaja) avisos.push(`La cadera ${caderaBaja} va en promedio ${r1(Math.abs(pelvisMedia))}° más baja. Puede ser diferencia de largo de piernas, calas desparejas o el ciclista sentado de lado en el sillín.`);

  return {
    tipo: "frontal",
    generado: new Date().toISOString(),
    fuente,
    vista,
    num_frames: n,
    num_frames_validos: validos,
    num_ciclos_detectados: ciclos.length,
    escala_mm_por_px: r1(escala * 100) / 100,
    escala_por_estatura: conAltura,
    parece_de_perfil: pareceDePerfil,
    ciclista: ciclista || null,
    advertencias: avisos,
    evaluacion,
    piernas: {
      izquierda: { ...izq, alineacion_mm: fin(izq.alineacion_mm) ? Math.round(izq.alineacion_mm) : null },
      derecha: { ...der, alineacion_mm: fin(der.alineacion_mm) ? Math.round(der.alineacion_mm) : null },
    },
    pelvis_inclinacion_media: fin(pelvisMedia) ? r1(pelvisMedia) : null,
    cadera_mas_baja: caderaBaja,
    hombro_mas_bajo: hombroBajo,
    ciclos: ciclos.map(([i, j], k) => ({ ciclo: k + 1, tiempo_inicio_s: r1(t[i] * 100) / 100, duracion_s: Math.round((t[j] - t[i]) * 1000) / 1000 })),
    _serie: { t, centro, escala, kxA: val("a", "rodilla", "x"), kxB: val("b", "rodilla", "x"), pelvis: pelv },
    _picos: picos,
  };
}

// ------------------------------------------------------------ CSV

const COLS = [];
for (const k of PUNTOS_FRONTAL) for (const s of ["a", "b"]) COLS.push(`x_${k}_${s}`, `y_${k}_${s}`);

export function registrosACSVFrontal(regs, vista) {
  const cab = ["frame", "tiempo_s", "vista", "ok", "pelvis_grados", "hombros_grados", "visibilidad_min", ...COLS];
  const f2 = (x) => (fin(x) ? x.toFixed(2) : "");
  const filas = regs.map((r, i) => [
    i, r.t.toFixed(3), vista, r.ok ? 1 : 0, f2(r.pelvis), f2(r.hombros), fin(r.vis) ? r.vis.toFixed(3) : "",
    ...PUNTOS_FRONTAL.flatMap((k) => ["a", "b"].flatMap((s) => (r.p ? [f2(r.p[s][k].x), f2(r.p[s][k].y)] : ["", ""]))),
  ].join(","));
  return [cab.join(","), ...filas].join("\n") + "\n";
}

export function esCSVFrontal(texto) { return /(^|,)x_rodilla_a(,|$)/m.test(texto.split(/\r?\n/, 1)[0]); }

export function registrosDesdeCSVFrontal(texto) {
  const lineas = texto.trim().split(/\r?\n/);
  const cab = lineas[0].split(",");
  const ix = (c) => cab.indexOf(c);
  let vista = "frente";
  const regs = lineas.slice(1).map((l) => {
    const c = l.split(",");
    if (c[ix("vista")]) vista = c[ix("vista")];
    const num = (k) => (c[ix(k)] !== "" && c[ix(k)] != null ? Number(c[ix(k)]) : NaN);
    const p = { a: {}, b: {} };
    let completo = true;
    for (const k of PUNTOS_FRONTAL) for (const s of ["a", "b"]) {
      const x = num(`x_${k}_${s}`), y = num(`y_${k}_${s}`);
      if (!fin(x) || !fin(y)) completo = false;
      p[s][k] = { x, y, v: 1 };
    }
    return { t: num("tiempo_s"), p: completo ? p : null, ok: completo && num("ok") === 1, pelvis: num("pelvis_grados"), hombros: num("hombros_grados"), vis: num("visibilidad_min") };
  });
  return { registros: regs, vista };
}
