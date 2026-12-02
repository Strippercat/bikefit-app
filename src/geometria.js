// Ángulos articulares y suavizado de los puntos del cuerpo.

export const IDX = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, foot: 31 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, foot: 32 },
};

export const CONEXIONES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];

/** Ángulo interior en b (grados) entre b→a y b→c. */
export function angulo(a, b, c) {
  const bax = a.x - b.x, bay = a.y - b.y, bcx = c.x - b.x, bcy = c.y - b.y;
  const d = Math.hypot(bax, bay) * Math.hypot(bcx, bcy);
  if (!d) return null;
  const cos = Math.min(1, Math.max(-1, (bax * bcx + bay * bcy) / d));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** Inclinación de la línea cadera-hombro respecto a la horizontal (0-90°),
 *  sin importar hacia qué lado mira el ciclista. */
export function torsoHorizontal(hombro, cadera) {
  return (Math.atan2(Math.abs(hombro.y - cadera.y), Math.abs(hombro.x - cadera.x)) * 180) / Math.PI;
}

/** Filtro One-Euro (Casiez et al., CHI 2012): suaviza el temblor cuando el
 *  punto está casi quieto y casi no agrega retraso en movimientos rápidos. */
export class OneEuro {
  constructor(minCutoff = 1.5, beta = 0.02, dCutoff = 1.0) {
    Object.assign(this, { minCutoff, beta, dCutoff });
    this.reset();
  }
  reset() {
    this.x = null;
  }
  static alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  filtrar(x, t) {
    if (this.x === null) {
      this.x = x; this.dx = 0; this.t = t;
      return x;
    }
    const dt = Math.max(t - this.t, 1e-3);
    const dx = (x - this.x) / dt;
    const ad = OneEuro.alpha(this.dCutoff, dt);
    this.dx = ad * dx + (1 - ad) * this.dx;
    const a = OneEuro.alpha(this.minCutoff + this.beta * Math.abs(this.dx), dt);
    this.x = a * x + (1 - a) * this.x;
    this.t = t;
    return this.x;
  }
}

/** Convierte landmarks de MediaPipe en ángulos para el lado elegido. */
export class CalculadorAngulos {
  constructor(lado = "right", { visMin = 0.5, suavizado = true } = {}) {
    this.idx = IDX[lado];
    this.visMin = visMin;
    this.suavizado = suavizado;
    this.filtros = {};
    for (const k of Object.keys(this.idx)) this.filtros[k] = [new OneEuro(), new OneEuro()];
  }

  reset() {
    for (const [fx, fy] of Object.values(this.filtros)) { fx.reset(); fy.reset(); }
  }

  /** lms: 33 landmarks normalizados; w,h: tamaño en píxeles; t: segundos. */
  calcular(lms, w, h, t) {
    if (!lms) {
      this.reset();
      return null;
    }
    const p = {};
    for (const [k, i] of Object.entries(this.idx)) {
      const l = lms[i];
      let x = l.x * w, y = l.y * h;
      if (this.suavizado) {
        x = this.filtros[k][0].filtrar(x, t);
        y = this.filtros[k][1].filtrar(y, t);
      }
      p[k] = { x, y, v: l.visibility ?? 1 };
    }
    const { shoulder: H, elbow: C, wrist: M, hip: CA, knee: R, ankle: T, foot: P } = p;
    const def = {
      rodilla: [() => angulo(CA, R, T), [CA, R, T]],
      cadera: [() => angulo(H, CA, R), [H, CA, R]],
      codo: [() => angulo(H, C, M), [H, C, M]],
      hombro: [() => angulo(CA, H, C), [CA, H, C]],
      tobillo: [() => angulo(R, T, P), [R, T, P]],
      torso: [() => torsoHorizontal(H, CA), [H, CA]],
    };
    const angulos = {};
    for (const [k, [fn, pts]] of Object.entries(def)) {
      angulos[k] = Math.min(...pts.map((q) => q.v)) >= this.visMin ? fn() : null;
    }
    const vis = Math.min(...Object.values(p).map((q) => q.v));
    const todos = lms.map((l) => ({ x: l.x * w, y: l.y * h, v: l.visibility ?? 1 }));
    return { angulos, puntos: p, todos, vis };
  }
}
