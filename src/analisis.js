// Análisis de una sesión: detección de ciclos, filtro de pedaleo real,
// punto muerto inferior (BDC), estadísticas y evaluación tipo semáforo.
// Es un port 1:1 de bikefit_analisis.py (versión Python 2.0), y produce
// un JSON con la misma estructura para que siga siendo compatible.

import { estimarSillin, textoSillin } from "./sillin.js";
import { ANGULOS, CLAVES, RANGOS, MOMENTO, TOLERANCIA_VERDE, AMBAR_PAD, CAUSAS, DISCIPLINAS, VERSION, FUENTES, SOLIDEZ, clasificar } from "./config.js";

const fin = (v) => v != null && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;

// ---------------------------------------------------------- utilidades

function percentil(arr, p) {
  const a = arr.filter(fin).sort((x, y) => x - y);
  if (!a.length) return NaN;
  const pos = (a.length - 1) * (p / 100);
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}
const mediana = (arr) => percentil(arr, 50);
const media = (a) => a.reduce((s, x) => s + x, 0) / a.length;
function desv(a, ddof = 1) {
  if (a.length - ddof <= 0) return NaN;
  const m = media(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - ddof));
}

/** Ventana centrada estilo pandas rolling(window=w, center=True). */
function rolling(vals, w, minPeriods, fn) {
  const n = vals.length, out = new Array(n);
  const izq = Math.floor(w / 2), der = w - izq - 1; // pandas: offset = (w-1)//2 hacia la derecha... ver test
  for (let i = 0; i < n; i++) {
    const ini = Math.max(0, i - izq), finv = Math.min(n - 1, i + der);
    const v = [];
    for (let j = ini; j <= finv; j++) if (fin(vals[j])) v.push(vals[j]);
    out[i] = v.length >= minPeriods ? fn(v) : NaN;
  }
  return out;
}

/** Interpolación lineal: limite = máx. huecos rellenados por tramo (solo
 *  dentro de la serie), o rellena todo incluyendo bordes si `bordes`. */
function interpolar(vals, { limite = Infinity, bordes = false } = {}) {
  const out = vals.slice();
  const n = out.length;
  let i = 0;
  while (i < n) {
    if (fin(out[i])) { i++; continue; }
    let j = i;
    while (j < n && !fin(vals[j])) j++;
    const a = i - 1, b = j; // índices válidos a cada lado
    if (a >= 0 && b < n) {
      for (let k = i; k < j && k - i < limite; k++) out[k] = vals[a] + (vals[b] - vals[a]) * ((k - a) / (b - a));
    } else if (bordes) {
      const v = a >= 0 ? vals[a] : b < n ? vals[b] : NaN;
      for (let k = i; k < j; k++) out[k] = v;
    }
    i = j;
  }
  return out;
}

function encontrarPicos(v, distMin) {
  const picos = [];
  for (let i = 1; i < v.length - 1; i++) {
    if (v[i] >= v[i - 1] && v[i] > v[i + 1]) {
      if (picos.length && i - picos[picos.length - 1] < distMin) {
        if (v[i] > v[picos[picos.length - 1]]) picos[picos.length - 1] = i;
      } else picos.push(i);
    }
  }
  return picos;
}

// ---------------------------------------------------------- etapas

/** frames: [{frame, t, rodilla, cadera, codo, hombro, tobillo, torso}] */
export function prepararSerie(frames) {
  if (frames.length < 10) throw new Error("Muy pocos cuadros para analizar (¿se detectó al ciclista?).");
  const t = frames.map((f) => f.t);
  const fps = t.length / Math.max(t[t.length - 1] - t[0], 1e-6);
  const serie = { t, fps, frame: frames.map((f, i) => f.frame ?? i) };
  for (const k of CLAVES) {
    let v = frames.map((f) => (fin(f[k]) ? f[k] : NaN));
    if (k === "torso") v = v.map((x) => (fin(x) && x > 90 ? 180 - x : x)); // CSVs antiguos
    serie[k + "_crudo"] = v;
  }
  if (serie.rodilla_crudo.filter(fin).length < 10)
    throw new Error("No hay suficientes cuadros con la pierna detectada. Revisa que la toma sea de perfil y el lado elegido.");
  const limite = Math.max(Math.trunc(fps * 0.5), 2);
  for (const k of CLAVES) serie[k] = interpolar(serie[k + "_crudo"], { limite });
  return serie;
}

export function detectarCiclos(serie, minCycleTime = 0.3) {
  const { t, fps } = serie;
  const rod = serie.rodilla;
  const dist = Math.max(Math.trunc(minCycleTime * fps), 1);
  const w = Math.max(Math.trunc(fps * 0.15), 3);
  const suave = rolling(interpolar(rod, { bordes: true }), w, 1, media);
  const picos = encontrarPicos(suave, dist);
  const ciclos = [];
  for (let i = 0; i < picos.length - 1; i++) {
    const ini = picos[i], finI = picos[i + 1];
    const c = {
      ciclo: i + 1,
      tiempo_inicio_s: Math.round(t[ini] * 1000) / 1000,
      tiempo_fin_s: Math.round(t[finI] * 1000) / 1000,
      duracion_s: Math.round((t[finI] - t[ini]) * 1000) / 1000,
    };
    for (const k of CLAVES) {
      const seg = serie[k].slice(ini, finI + 1).filter(fin);
      if (!seg.length) continue;
      const col = ANGULOS[k][0];
      const mn = Math.min(...seg), mx = Math.max(...seg);
      c[`${col}_min`] = r1(mn);
      c[`${col}_max`] = r1(mx);
      c[`${col}_rango`] = r1(mx - mn);
    }
    ciclos.push(c);
  }
  return { ciclos, picos };
}

export function mascaraPedaleo(serie) {
  const n = serie.t.length;
  const rodRaw = serie.rodilla;
  const w = Math.max(Math.round(serie.fps), 5);
  const std = rolling(rodRaw, w, 3, (v) => desv(v, 1)).map((x) => (fin(x) ? x : 0));
  const maxStd = Math.max(...std);
  const ref = maxStd > 0 ? percentil(std, 90) : 0;
  const rod = rodRaw.map((x) => (fin(x) ? x : -1));
  const tor = serie.torso.map((x) => (fin(x) ? x : -1));
  const veros = rod.map((r, i) => r >= 80 && r <= 168 && tor[i] >= 5 && tor[i] <= 80);
  const osc = std.map((s) => (ref > 0 ? s >= 0.3 * ref : true));
  let m = veros.map((v, i) => v && osc[i]);
  const suma = (a) => a.reduce((s, x) => s + (x ? 1 : 0), 0);
  if (suma(m) < 10) m = veros.slice();
  if (suma(m) < 10) m = rod.map((r) => r >= 0);
  if (suma(m) > 4 * w) {
    for (let i = 0; i < w; i++) m[i] = false;
    for (let i = n - w; i < n; i++) m[i] = false;
  }
  return m;
}

export function bandaBDC(serie, mascara) {
  const rod = serie.rodilla;
  const val = mascara.map((m, i) => m && fin(rod[i]));
  if (val.filter(Boolean).length < 3) return val;
  const umbral = percentil(rod.filter((_, i) => val[i]), 70);
  let b = val.map((v, i) => v && rod[i] >= umbral);
  if (b.filter(Boolean).length < 3) b = val;
  return b;
}

function resumenGlobal(serie) {
  const r = {};
  for (const k of CLAVES) {
    const v = serie[k].filter(fin);
    const col = ANGULOS[k][0];
    if (!v.length) { r[col] = null; continue; }
    const mn = Math.min(...v), mx = Math.max(...v);
    r[col] = {
      nombre: ANGULOS[k][1], promedio: r1(media(v)), desviacion_estandar: r1(desv(v, 1) || 0),
      minimo: r1(mn), maximo: r1(mx), rango_movimiento: r1(mx - mn),
    };
  }
  return r;
}

function consistencia(ciclos) {
  const c = {};
  for (const k of CLAVES) {
    const col = ANGULOS[k][0];
    const v = ciclos.map((x) => x[`${col}_rango`]).filter(fin);
    if (!v.length) continue;
    c[col] = { rango_promedio_por_ciclo: r1(media(v)), variabilidad_entre_ciclos: r1(desv(v, 0)) };
  }
  return c;
}

/** Extremo por pedalada (máx. o mín.) y luego la mediana entre pedaladas,
 *  solo en pedaladas que caen en pedaleo real. Así se mide "la extensión
 *  máxima de la rodilla" o "la cadera más cerrada" como en un bike fit 3D,
 *  sin que un cuadro mal detectado mueva el resultado. */
function extremoPorCiclo(serie, k, picos, masc, tipo) {
  const v = serie[k];
  const vals = [];
  for (let i = 0; i < picos.length - 1; i++) {
    const a = picos[i], b = picos[i + 1];
    if (!masc[Math.floor((a + b) / 2)]) continue;
    const seg = v.slice(a, b + 1).filter(fin);
    if (seg.length < 3) continue;
    vals.push(tipo === "max" ? Math.max(...seg) : Math.min(...seg));
  }
  return vals.length >= 3 ? mediana(vals) : null;
}

function valorEvaluado(serie, k, bdc, masc, picos) {
  const v = serie[k];
  if (k === "rodilla" || k === "cadera") {
    const tipo = k === "rodilla" ? "max" : "min";
    const porCiclo = extremoPorCiclo(serie, k, picos, masc, tipo);
    if (porCiclo != null) return porCiclo;
    const enMasc = v.filter((x, i) => masc[i] && fin(x));
    if (enMasc.length >= 10) return percentil(enMasc, tipo === "max" ? 95 : 5);
  }
  const usa = k === "tobillo" ? bdc : masc;
  const sel = v.filter((x, i) => usa[i] && fin(x));
  if (sel.length) return mediana(sel);
  const resto = v.filter(fin);
  return resto.length ? mediana(resto) : null;
}

function evaluar(serie, bdc, masc, picos, disciplina, overrides = {}) {
  const rangos = RANGOS[disciplina];
  const ev = {};
  for (const k of CLAVES) {
    const [col, nombre] = ANGULOS[k];
    const rango = rangos[k];
    if (!rango) {
      ev[col] = { nombre, clave: k, aplica: false, nota: "Este ángulo requiere un análisis específico para esta disciplina (p. ej. posición en aerobars) y no tiene un rango general aplicable." };
      continue;
    }
    const crudo = valorEvaluado(serie, k, bdc, masc, picos);
    if (!fin(crudo)) {
      ev[col] = { nombre, clave: k, aplica: false, nota: "No hubo suficientes cuadros con este ángulo detectado." };
      continue;
    }
    const valor = r1(crudo);
    let [estado, direccion] = clasificar(valor, rango, k);
    const forzado = k in overrides;
    if (forzado) estado = overrides[k];
    let nota = null;
    if (estado !== "verde" && direccion) {
      nota = CAUSAS[k]?.[direccion] ?? null;
      if (k === "rodilla" && nota) {
        const dif = direccion === "bajo" ? rango[0] - valor : valor - rango[1];
        const mm = Math.round(Math.min(20, Math.max(dif, 0) * 2));
        nota += ` Ajuste aproximado para probar: ${direccion === "bajo" ? "sube" : "baja"} el sillín ~${mm} mm y vuelve a filmar.`;
      }
    }
    ev[col] = {
      nombre, clave: k, aplica: true, valor_medido: valor,
      rango_recomendado_min: rango[0], rango_recomendado_max: rango[1],
      tolerancia_verde: TOLERANCIA_VERDE, margen_ambar: AMBAR_PAD[k],
      momento_de_medicion: MOMENTO[k], estado, direccion, nota, override_manual: forzado,
      solidez: SOLIDEZ[k], fuente: FUENTES[k],
      ...(k === "rodilla" || k === "codo" ? { flexion_equivalente: r1(180 - valor) } : {}),
    };
  }
  return ev;
}

/** Corre el análisis completo y devuelve el objeto resumen (mismo esquema
 *  que bikefit_resumen.json de la versión Python, con campos extra). */
export function analizar(frames, { disciplina = "ruta_recreativa", minCycleTime = 0.3, overrides = {}, fuente = "", ciclista = null } = {}) {
  const serie = prepararSerie(frames);
  const { ciclos, picos } = detectarCiclos(serie, minCycleTime);
  const masc = mascaraPedaleo(serie);
  const bdc = bandaBDC(serie, masc);

  const avisos = [];
  const rodCruda = serie.rodilla_crudo;
  if (rodCruda.filter(fin).length / rodCruda.length < 0.5)
    avisos.push("La pierna solo se detectó en menos de la mitad de los cuadros: los resultados pueden ser poco fiables.");
  if (ciclos.length < 3)
    avisos.push("Se detectaron menos de 3 ciclos de pedaleo. Graba al menos 10-15 segundos pedaleando de forma continua.");
  if (mediana(serie.rodilla) > 168)
    avisos.push("La rodilla está casi recta la mayor parte del video: parece que el ciclista no está pedaleando (de pie o montándose). La evaluación no es válida.");

  const evaluacion = evaluar(serie, bdc, masc, picos, disciplina, overrides);

  // Ajuste de sillín en mm con la estatura (y entrepierna) del ciclista
  const evR = evaluacion.angulo_rodilla;
  const sillin = evR?.aplica ? estimarSillin(ciclista, evR.valor_medido, [evR.rango_recomendado_min, evR.rango_recomendado_max]) : null;
  if (sillin) {
    sillin.texto = textoSillin(sillin);
    if (evR.nota) evR.nota = CAUSAS.rodilla[evR.direccion] + " " + sillin.texto;
  } else if (evR?.aplica && evR.estado !== "verde") {
    evR.nota = (evR.nota || "") + " Ingresa la estatura del ciclista para estimar cuántos mm mover el sillín.";
  }
  return {
    generado: new Date().toISOString(),
    version_programa: VERSION,
    fuente,
    disciplina,
    disciplina_nombre: DISCIPLINAS[disciplina],
    num_frames: serie.t.length,
    num_frames_pedaleo_real: masc.filter(Boolean).length,
    num_frames_banda_bdc: bdc.filter(Boolean).length,
    num_ciclos_detectados: ciclos.length,
    overrides_manuales: overrides,
    advertencias: avisos,
    ciclista: ciclista || null,
    ajuste_sillin: sillin,
    evaluacion,
    resumen_global: resumenGlobal(serie),
    consistencia_entre_ciclos: consistencia(ciclos),
    ciclos,
    _serie: serie,   // para gráficos (no se exporta)
    _picos: picos,
    _mascara: masc,
  };
}

/** Lee un CSV de bikefit (Python o esta app) y devuelve frames. */
export function framesDesdeCSV(texto) {
  const lineas = texto.trim().split(/\r?\n/);
  const cab = lineas[0].split(",");
  const idx = (n) => cab.indexOf(n);
  if (idx("tiempo_s") < 0 || idx("angulo_rodilla") < 0) throw new Error("El CSV no tiene las columnas esperadas.");
  return lineas.slice(1).map((l, i) => {
    const c = l.split(",");
    const f = { frame: Number(c[idx("frame")] ?? i), t: Number(c[idx("tiempo_s")]) };
    for (const k of CLAVES) {
      const j = idx(ANGULOS[k][0]);
      f[k] = j >= 0 && c[j] !== "" && c[j] != null ? Number(c[j]) : null;
    }
    return f;
  });
}

export function framesACSV(frames) {
  const cab = ["frame", "tiempo_s", ...CLAVES.map((k) => ANGULOS[k][0]), "visibilidad_min"];
  const filas = frames.map((f) => [
    f.frame, f.t.toFixed(3),
    ...CLAVES.map((k) => (fin(f[k]) ? f[k].toFixed(2) : "")),
    fin(f.vis) ? f.vis.toFixed(3) : "",
  ].join(","));
  return [cab.join(","), ...filas].join("\n") + "\n";
}

export function resumenParaExportar(res) {
  const { _serie, _picos, _mascara, ...limpio } = res;
  return limpio;
}
