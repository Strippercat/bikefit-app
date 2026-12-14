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

/** Ángulo entre dos líneas (a1→a2 y b1→b2), en grados (0-180). */
export function anguloEntreLineas(a1, a2, b1, b2) {
  const ux = a2.x - a1.x, uy = a2.y - a1.y, vx = b2.x - b1.x, vy = b2.y - b1.y;
  const d = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  if (!d) return null;
  return (Math.acos(Math.min(1, Math.max(-1, (ux * vx + uy * vy) / d))) * 180) / Math.PI;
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
  /** lado: "right", "left" o "auto". En "auto" se usa la pierna que la cámara
   *  ve mejor (mayor visibilidad acumulada de cadera, rodilla y tobillo): el
   *  lado lejano queda tapado por la bici y MediaPipe le da baja visibilidad. */
  constructor(lado = "auto", { visMin = 0.5, suavizado = true } = {}) {
    this.auto = lado === "auto";
    this.lado = this.auto ? "right" : lado;
    this.visAcum = { left: 0, right: 0 };
    this.visMin = visMin;
    this.suavizado = suavizado;
    this.filtros = {};
    for (const s of ["left", "right"]) {
      this.filtros[s] = {};
      for (const k of Object.keys(IDX[s])) this.filtros[s][k] = [new OneEuro(), new OneEuro()];
    }
  }

  get idx() { return IDX[this.lado]; }

  reset() {
    for (const s of Object.values(this.filtros)) for (const [fx, fy] of Object.values(s)) { fx.reset(); fy.reset(); }
  }

  actualizarLado(lms) {
    if (!this.auto) return;
    for (const s of ["left", "right"]) {
      const i = IDX[s];
      this.visAcum[s] += (lms[i.hip].visibility ?? 1) + (lms[i.knee].visibility ?? 1) + (lms[i.ankle].visibility ?? 1);
    }
    const nuevo = this.visAcum.left > this.visAcum.right ? "left" : "right";
    if (nuevo !== this.lado) { this.lado = nuevo; this.reset(); }
  }

  /** lms: 33 landmarks normalizados; w,h: tamaño en píxeles; t: segundos. */
  calcular(lms, w, h, t) {
    if (!lms) {
      this.reset();
      return null;
    }
    this.actualizarLado(lms);
    const p = {};
    const filtros = this.filtros[this.lado];
    for (const [k, i] of Object.entries(this.idx)) {
      const l = lms[i];
      let x = l.x * w, y = l.y * h;
      if (this.suavizado) {
        x = filtros[k][0].filtrar(x, t);
        y = filtros[k][1].filtrar(y, t);
      }
      p[k] = { x, y, v: l.visibility ?? 1 };
    }
    const { shoulder: H, elbow: C, wrist: M, hip: CA, knee: R, ankle: T, foot: P } = p;
    const def = {
      rodilla: [() => angulo(CA, R, T), [CA, R, T]],
      cadera: [() => angulo(H, CA, R), [H, CA, R]],
      codo: [() => angulo(H, C, M), [H, C, M]],
      hombro: [() => angulo(CA, H, C), [CA, H, C]],
      // Definición Retul (Scoz et al. 2021): entre la línea rodilla-tobillo y la
      // línea talón-pie. Pie horizontal con pierna vertical = 90°.
      tobillo: [() => anguloEntreLineas(T, R, p.heel, P), [R, T, p.heel, P]],
      torso: [() => torsoHorizontal(H, CA), [H, CA]],
    };
    const angulos = {};
    for (const [k, [fn, pts]] of Object.entries(def)) {
      angulos[k] = Math.min(...pts.map((q) => q.v)) >= this.visMin ? fn() : null;
    }
    const vis = Math.min(...Object.values(p).map((q) => q.v));
    const todos = lms.map((l) => ({ x: l.x * w, y: l.y * h, v: l.visibility ?? 1 }));
    return { angulos, puntos: p, todos, vis, lado: this.lado };
  }
}
