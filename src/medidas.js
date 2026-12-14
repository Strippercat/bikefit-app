// Medidas reales del ciclista y de la bici a partir del video.
//
// Idea: el eje del pedal recorre un círculo cuyo radio es el LARGO DE LA
// BIELA (dato conocido). Ajustando un círculo a la trayectoria del pie:
//   - el CENTRO del círculo = eje pedalier (BB) ubicado en el video
//   - el RADIO en píxeles = largo de biela en mm  → escala mm/píxel
// Con esa escala se miden en mm muslo, pierna, torso, brazo y la distancia
// eje pedalier → cadera (de donde sale la altura de sillín).
//
// El ajuste es ITERATIVO (loop): se ajusta el círculo, se descartan los
// puntos que se alejan > 2,5 desviaciones (cuadros mal detectados), y se
// vuelve a ajustar hasta que converge. Luego se cruza la escala con la
// estatura (proporciones antropométricas) para detectar perspectiva o
// errores de detección.

const ANTRO = { muslo: 0.245, pierna: 0.246, pie_alto: 0.039, torso: 0.288, brazo: 0.186, antebrazo: 0.146 };
// ↑ fracciones de la estatura (Dempster / Winter 2009). torso = hombro→cadera.

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mediana = (a) => {
  const s = a.filter(Number.isFinite).sort((x, y) => x - y);
  if (!s.length) return NaN;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Eje del pedal ≈ metatarsos: ~70 % del talón a la punta del pie. */
export function puntoPedal(p) {
  if (!p.heel || !p.foot) return null;
  return { x: p.heel.x + 0.7 * (p.foot.x - p.heel.x), y: p.heel.y + 0.7 * (p.foot.y - p.heel.y) };
}

function kasa(pts) {
  let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, sxz = 0, syz = 0, sz = 0;
  const n = pts.length;
  for (const { x, y } of pts) {
    const z = x * x + y * y;
    sxx += x * x; sxy += x * y; syy += y * y; sx += x; sy += y; sxz += x * z; syz += y * z; sz += z;
  }
  const sol = resolver3([[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], [-sxz, -syz, -sz]);
  if (!sol) return null;
  const [D, E, F] = sol, cx = -D / 2, cy = -E / 2;
  return { cx, cy, r: Math.sqrt(Math.max(cx * cx + cy * cy - F, 0)) };
}

function circulo3(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a.x ** 2 + a.y ** 2, b2 = b.x ** 2 + b.y ** 2, c2 = c.x ** 2 + c.y ** 2;
  const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return { cx, cy, r: Math.hypot(a.x - cx, a.y - cy) };
}

/**
 * Ajuste robusto del círculo del pedal:
 *  1) RANSAC: prueba cientos de círculos con 3 puntos al azar y se queda con
 *     el que explica más puntos (inmune a cuadros muy mal detectados).
 *  2) LOOP de refinamiento: mínimos cuadrados (Kåsa) sobre los puntos
 *     aceptados, se recalcula el umbral con la mediana de los residuos (MAD)
 *     y se repite hasta que el conjunto de puntos deja de cambiar.
 */
export function ajustarCirculo(puntos, { intentos = 300, iteraciones = 8 } = {}) {
  if (puntos.length < 12) return null;
  let semilla = 0x9e3779b9;
  const azar = () => { // xorshift32 (determinista: mismo video → mismo resultado)
    semilla ^= semilla << 13; semilla ^= semilla >>> 17; semilla ^= semilla << 5;
    return (semilla >>> 0) / 4294967296;
  };
  // Tamaño de la nube de puntos: descarta círculos absurdamente grandes
  const xs = puntos.map((q) => q.x), ys = puntos.map((q) => q.y);
  const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  let mejor = null, mejorN = -1;
  for (let k = 0; k < intentos; k++) {
    const c = circulo3(puntos[(azar() * puntos.length) | 0], puntos[(azar() * puntos.length) | 0], puntos[(azar() * puntos.length) | 0]);
    if (!c || c.r < 5 || c.r > diag) continue;
    const tol = Math.max(2, 0.05 * c.r);
    let n = 0;
    for (const q of puntos) if (Math.abs(Math.hypot(q.x - c.cx, q.y - c.cy) - c.r) < tol) n++;
    if (n > mejorN) { mejorN = n; mejor = c; }
  }
  if (!mejor) return null;

  let actual = mejor, pts = null, it = 0;
  const tol0 = Math.max(2, 0.05 * mejor.r);
  let umbral = tol0;
  for (; it < iteraciones; it++) {
    const nuevos = puntos.filter((q) => Math.abs(Math.hypot(q.x - actual.cx, q.y - actual.cy) - actual.r) <= umbral);
    if (nuevos.length < 12) break;
    const convergio = pts && nuevos.length === pts.length;
    pts = nuevos;
    actual = kasa(pts) || actual;
    const res = pts.map((q) => Math.abs(Math.hypot(q.x - actual.cx, q.y - actual.cy) - actual.r));
    const mad = mediana(res);
    umbral = Math.max(1.5, 3 * 1.4826 * mad, 0.02 * actual.r);
    if (convergio) break;
  }
  if (!pts) return null;
  const resid = pts.map((q) => Math.hypot(q.x - actual.cx, q.y - actual.cy) - actual.r);
  const sd = Math.sqrt(resid.reduce((s, e) => s + e * e, 0) / resid.length);
  const sectores = new Set(pts.map((q) => Math.floor(((Math.atan2(q.y - actual.cy, q.x - actual.cx) + Math.PI) / (2 * Math.PI)) * 12) % 12));
  return { ...actual, sd, n: pts.length, total: puntos.length, cobertura: sectores.size / 12, iteracion: it + 1 };
}

function resolver3(A, b) {
  const m = A.map((f, i) => [...f, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let f = c + 1; f < 3; f++) if (Math.abs(m[f][c]) > Math.abs(m[p][c])) p = f;
    if (Math.abs(m[p][c]) < 1e-9) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let f = 0; f < 3; f++) {
      if (f === c) continue;
      const k = m[f][c] / m[c][c];
      for (let j = c; j < 4; j++) m[f][j] -= k * m[c][j];
    }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}

/**
 * registros: [{t, p: {shoulder, elbow, wrist, hip, knee, ankle, heel, foot}}] en píxeles
 *            (solo cuadros con detección y, idealmente, de pedaleo real).
 * ciclista: { altura_cm, biela_mm, sillin_actual_mm?, offset_cadera_mm? }
 */
export function estimarMedidas(registros, ciclista = {}) {
  const avisos = [];
  const biela = Number(ciclista.biela_mm) || 172.5;
  const H = Number(ciclista.altura_cm) * 10 || null;
  if (registros.length < 30) return null;

  // 1) Círculo del pedal → eje pedalier + escala
  const pedal = registros.map((r) => puntoPedal(r.p)).filter(Boolean);
  const circ = ajustarCirculo(pedal);
  let escalaBiela = null;
  if (circ && circ.r > 5) {
    const calidad = circ.sd / circ.r;
    if (circ.cobertura >= 0.75 && calidad < 0.15) escalaBiela = biela / circ.r;
    else avisos.push("La trayectoria del pedal no forma un círculo claro (pie tapado o pocas vueltas): la escala se toma de la estatura.");
  }

  // 2) Segmentos en píxeles (mediana entre cuadros: robusto a cuadros malos)
  const seg = (a, b) => mediana(registros.map((r) => (r.p[a] && r.p[b] ? dist(r.p[a], r.p[b]) : NaN)));
  const px = {
    muslo: seg("hip", "knee"), pierna: seg("knee", "ankle"), torso: seg("shoulder", "hip"),
    brazo: seg("shoulder", "elbow"), antebrazo: seg("elbow", "wrist"), pie: seg("heel", "foot"),
  };

  // 3) Escala por estatura (suma de muslo+pierna, más estable que un segmento)
  let escalaAltura = null;
  if (H) escalaAltura = ((ANTRO.muslo + ANTRO.pierna) * H) / (px.muslo + px.pierna);

  // 4) Elegir escala y cruzar
  let escala = escalaBiela ?? escalaAltura;
  let fuenteEscala = escalaBiela ? "biela" : escalaAltura ? "estatura" : null;
  if (!escala) return { avisos: [...avisos.length ? avisos : ["No se pudo encontrar el círculo del pedal (pie poco visible)."], "Ingresa la estatura del ciclista para medir en mm de todos modos."] };
  let discrepancia = null;
  if (escalaBiela && escalaAltura) {
    discrepancia = escalaBiela / escalaAltura - 1;
    if (Math.abs(discrepancia) > 0.12)
      avisos.push(`La escala por la biela y por la estatura difieren ${Math.round(Math.abs(discrepancia) * 100)} %: revisa el largo de biela, la estatura, o que la cámara esté perpendicular a la bici (aléjala 3-4 m y usa zoom).`);
  }

  const mm = Object.fromEntries(Object.entries(px).map(([k, v]) => [k, Number.isFinite(v) ? Math.round(v * escala) : null]));
  const esperado = H ? Object.fromEntries(Object.entries(ANTRO).filter(([k]) => k in mm).map(([k, f]) => [k, Math.round(f * H)])) : null;
  // Estatura estimada desde el video (muslo + pierna)
  const estaturaVideo = mm.muslo && mm.pierna ? Math.round((mm.muslo + mm.pierna) / (ANTRO.muslo + ANTRO.pierna) / 10) : null;

  // 5) Altura de sillín: distancia eje pedalier → cadera menos el desfase
  //    cadera(punto de MediaPipe)→superficie del sillín. Ese desfase se
  //    estima (≈4,5 % de la estatura) o se CALIBRA con la medida real.
  let sillin = null;
  if (circ && escalaBiela) {
    const bb = { x: circ.cx, y: circ.cy };
    const dHip = mediana(registros.map((r) => (r.p.hip ? dist(r.p.hip, bb) : NaN))) * escala;
    const offset = Number(ciclista.offset_cadera_mm) || (H ? 0.045 * H : 80);
    sillin = {
      bb_px: bb,
      bb_a_cadera_mm: Math.round(dHip),
      offset_usado_mm: Math.round(offset),
      offset_calibrado: Boolean(Number(ciclista.offset_cadera_mm)),
      altura_estimada_mm: Math.round(dHip - offset),
      incertidumbre_mm: Number(ciclista.offset_cadera_mm) ? 8 : 20,
    };
    const S = Number(ciclista.sillin_actual_mm);
    if (S > 400) {
      sillin.sillin_actual_mm = S;
      sillin.offset_calibrable_mm = Math.round(dHip - S); // para guardar y usar en próximas sesiones
    }
  }

  return {
    escala_mm_por_px: Math.round(escala * 1000) / 1000,
    fuente_escala: fuenteEscala,
    discrepancia_escalas: discrepancia == null ? null : Math.round(discrepancia * 1000) / 10,
    circulo_pedal: circ ? { radio_px: Math.round(circ.r * 10) / 10, error_px: Math.round(circ.sd * 10) / 10, cobertura: circ.cobertura, iteraciones: circ.iteracion, puntos: circ.n } : null,
    segmentos_mm: mm,
    segmentos_esperados_mm: esperado,
    estatura_estimada_cm: estaturaVideo,
    sillin,
    avisos,
  };
}
