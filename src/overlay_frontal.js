// Dibujo sobre el video en vista frontal: piernas, línea de caderas y de
// hombros, el rastro de cada rodilla (su "camino" en la última pedalada) y
// una tarjeta por pierna con el recorrido lateral en vivo.

import { COLOR_ESTADO } from "./config.js";
import { METRICAS_FRONTAL, clasificarFrontal, ladoDe } from "./frontal.js";

const FUENTE = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

/** Guarda el rastro reciente de las rodillas y una escala en vivo. */
export class RastroFrontal {
  constructor(alturaCm) {
    const H = Number(alturaCm) * 10;
    this.piernaMm = H > 1000 && H < 2300 ? 0.246 * H : 430;
    this.piernaPx = 0;
    this.puntos = { a: [], b: [] };
  }
  agregar(r, t) {
    if (!r?.ok) return;
    for (const s of ["a", "b"]) {
      const { rodilla: k, tobillo: a } = r.puntos[s];
      this.piernaPx = Math.max(this.piernaPx * 0.999, Math.hypot(k.x - a.x, k.y - a.y));
      const arr = this.puntos[s];
      arr.push({ x: k.x, y: k.y, t });
      while (arr.length && t - arr[0].t > 1.2) arr.shift();
    }
  }
  get escala() { return this.piernaPx > 0 ? this.piernaMm / this.piernaPx : null; }
  lateral(s) {
    const arr = this.puntos[s];
    if (arr.length < 8 || !this.escala) return null;
    const xs = arr.map((p) => p.x);
    return (Math.max(...xs) - Math.min(...xs)) * this.escala;
  }
}

export function dibujarOverlayFrontal(ctx, r, rastro, { titulo = "", t = 0, vista = "frente" } = {}) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const s = Math.min(2.2, Math.max(0.55, Math.min(W, H) / 720));
  ctx.font = `600 ${Math.round(15 * s)}px ${FUENTE}`;
  ctx.fillStyle = "rgba(0,0,0,.55)";
  const txt = `${titulo} · vista frontal (${vista === "frente" ? "de frente" : "desde atrás"}) · ${t.toFixed(1)} s`;
  rr(ctx, 8 * s, 8 * s, ctx.measureText(txt).width + 20 * s, 26 * s, 8 * s); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, 18 * s, 21 * s);
  if (!r) {
    ctx.fillStyle = "#ff6b6b"; ctx.fillText("Sin detección del ciclista", 18 * s, 50 * s);
    return;
  }
  const p = r.puntos, lw = Math.max(2, 4 * s);
  ctx.lineCap = "round";

  const linea = (pts, color, ancho = lw) => {
    ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.strokeStyle = "#000"; ctx.lineWidth = ancho + 3; ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = ancho; ctx.stroke();
  };
  const estLat = {};
  for (const sd of ["a", "b"]) estLat[sd] = clasificarFrontal(rastro?.lateral(sd), METRICAS_FRONTAL.rodilla_lateral);

  // Piernas
  for (const sd of ["a", "b"]) {
    const q = p[sd];
    const col = estLat[sd] === "na" ? "#e6e6e6" : COLOR_ESTADO[estLat[sd]];
    linea([q.cadera, q.rodilla, q.tobillo], col);
    linea([q.tobillo, q.pie], "#e6e6e6", lw * 0.7);
    // vertical de referencia bajo la cadera (la rodilla ideal sube y baja recta)
    ctx.setLineDash([6 * s, 6 * s]); ctx.strokeStyle = "rgba(255,255,255,.45)"; ctx.lineWidth = 1.5;
    const tr = rastro?.puntos[sd] ?? [];
    const xr = tr.length ? tr.reduce((m, k) => m + k.x, 0) / tr.length : q.rodilla.x; // centro del camino de la rodilla
    ctx.beginPath(); ctx.moveTo(xr, q.cadera.y); ctx.lineTo(xr, q.tobillo.y); ctx.stroke(); ctx.setLineDash([]);
  }
  // Rastro de las rodillas
  for (const sd of ["a", "b"]) {
    const arr = rastro?.puntos[sd] ?? [];
    if (arr.length < 2) continue;
    ctx.beginPath(); arr.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.strokeStyle = "#45c4d9"; ctx.lineWidth = Math.max(1.5, 2.5 * s); ctx.stroke();
  }
  // Caderas y hombros
  const ePel = clasificarFrontal(Math.abs(r.pelvis ?? NaN), { ...METRICAS_FRONTAL.pelvis, rango: [null, 5] });
  const eHom = clasificarFrontal(Math.abs(r.hombros ?? NaN), METRICAS_FRONTAL.hombros);
  linea([p.a.cadera, p.b.cadera], COLOR_ESTADO[ePel] ?? "#e6e6e6");
  linea([p.a.hombro, p.b.hombro], COLOR_ESTADO[eHom] ?? "#e6e6e6");
  for (const sd of ["a", "b"]) for (const k of ["hombro", "cadera", "rodilla", "tobillo"]) {
    ctx.beginPath(); ctx.arc(p[sd][k].x, p[sd][k].y, lw + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = "#000"; ctx.lineWidth = 1; ctx.stroke();
  }

  // Tarjetas
  const cw = 150 * s, ch = 54 * s;
  const tarjeta = (x, y, titulo_, valor, estado) => {
    x = Math.max(6, Math.min(x, W - cw - 6)); y = Math.max(40 * s, Math.min(y, H - ch - 6));
    ctx.fillStyle = "rgba(18,24,38,.8)"; rr(ctx, x, y, cw, ch, 12 * s); ctx.fill();
    ctx.strokeStyle = COLOR_ESTADO[estado] ?? "#9a9a9a"; ctx.lineWidth = Math.max(1.5, 2 * s); ctx.stroke();
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#cfd6e4"; ctx.font = `500 ${Math.round(12 * s)}px ${FUENTE}`; ctx.fillText(titulo_, x + 10 * s, y + 18 * s);
    ctx.fillStyle = "#fff"; ctx.font = `700 ${Math.round(19 * s)}px ${FUENTE}`; ctx.fillText(valor, x + 10 * s, y + 42 * s);
  };
  for (const sd of ["a", "b"]) {
    const v = rastro?.lateral(sd);
    const lado = ladoDe(sd, vista) === "derecha" ? "der." : "izq.";
    const k = p[sd].rodilla;
    const x = sd === "a" ? k.x - cw - 30 * s : k.x + 30 * s;
    tarjeta(x, k.y - ch / 2, `Rodilla ${lado} · lateral`, v != null ? `${Math.round(v)} mm` : "--", estLat[sd]);
  }
  // Hombros y pelvis en la esquina (no tapan las rodillas)
  tarjeta(8 * s, 42 * s, "Hombros · inclinación", r.hombros != null ? `${Math.abs(r.hombros).toFixed(1)}°` : "--", eHom);
  tarjeta(8 * s, 42 * s + ch + 6 * s, "Pelvis · inclinación", r.pelvis != null ? `${Math.abs(r.pelvis).toFixed(1)}°` : "--", ePel);
}
