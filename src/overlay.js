// Dibujo sobre el video: esqueleto coloreado por semáforo y una tarjeta
// compacta junto a cada articulación (valor + barra rojo-ámbar-verde).

import { AMBAR_PAD, TOLERANCIA_VERDE, COLOR_ESTADO, ORDEN_ESTADO, clasificar } from "./config.js";
import { CONEXIONES } from "./geometria.js";

const ETIQUETAS = { torso: "Torso", hombro: "Hombro", codo: "Codo", cadera: "Cadera", rodilla: "Rodilla", tobillo: "Tobillo" };

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
}

function barra(ctx, x, y, w, h, valor, [min, max], clave) {
  const pad = AMBAR_PAD[clave] ?? 5, margen = 8;
  const dmin = min - pad - margen, dmax = max + pad + margen;
  const X = (v) => x + ((v - dmin) / (dmax - dmin)) * w;
  ctx.fillStyle = COLOR_ESTADO.rojo; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = COLOR_ESTADO.ambar; ctx.fillRect(X(min - pad), y, X(max + pad) - X(min - pad), h);
  ctx.fillStyle = COLOR_ESTADO.verde;
  ctx.fillRect(X(min - TOLERANCIA_VERDE), y, X(max + TOLERANCIA_VERDE) - X(min - TOLERANCIA_VERDE), h);
  if (valor != null) {
    const xm = X(Math.min(dmax, Math.max(dmin, valor)));
    const t = Math.max(4, h);
    ctx.beginPath();
    ctx.moveTo(xm - t, y - t); ctx.lineTo(xm + t, y - t); ctx.lineTo(xm, y + 2); ctx.closePath();
    ctx.fillStyle = "#fff"; ctx.fill();
    ctx.strokeStyle = "#111"; ctx.lineWidth = 1; ctx.stroke();
  }
}

/**
 * ctx: contexto 2D del canvas (mismo tamaño en píxeles que el video).
 * res: salida de CalculadorAngulos.calcular() o null.
 * rangos: RANGOS[disciplina]. lado: "right"|"left" (lado filmado).
 */
export function dibujarOverlay(ctx, res, rangos, { lado = "right", titulo = "", t = 0 } = {}) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const s = Math.min(2.2, Math.max(0.55, Math.min(W, H) / 720));
  const fuente = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

  // Encabezado
  ctx.font = `600 ${Math.round(15 * s)}px ${fuente}`;
  ctx.fillStyle = "rgba(0,0,0,.55)";
  const txt = `${titulo}  ·  ${t.toFixed(1)} s`;
  const tw = ctx.measureText(txt).width;
  rr(ctx, 8 * s, 8 * s, tw + 20 * s, 26 * s, 8 * s); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.textBaseline = "middle";
  ctx.fillText(txt, 18 * s, 21 * s);

  if (!res) {
    ctx.font = `600 ${Math.round(15 * s)}px ${fuente}`;
    ctx.fillStyle = "#ff6b6b";
    ctx.fillText("Sin detección del ciclista", 18 * s, 50 * s);
    return;
  }
  const { angulos, puntos: p, todos } = res;
  const est = (k) => clasificar(angulos[k], rangos[k], k)[0];
  const lw = Math.max(2, 4 * s);

  // Esqueleto tenue de fondo
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(230,230,230,.55)"; ctx.lineWidth = lw / 2;
  for (const [a, b] of CONEXIONES) {
    if (todos[a].v > 0.3 && todos[b].v > 0.3) {
      ctx.beginPath(); ctx.moveTo(todos[a].x, todos[a].y); ctx.lineTo(todos[b].x, todos[b].y); ctx.stroke();
    }
  }

  // Segmentos clave coloreados por estado
  const brazo = [est("hombro"), est("codo")].sort((a, b) => ORDEN_ESTADO[b] - ORDEN_ESTADO[a])[0];
  const segs = [
    ["hip", "knee", est("rodilla")], ["knee", "ankle", est("rodilla")], ["ankle", "foot", est("tobillo")],
    ["shoulder", "hip", est("torso")], ["shoulder", "elbow", brazo], ["elbow", "wrist", brazo],
  ];
  for (const [a, b, e] of segs) {
    ctx.beginPath(); ctx.moveTo(p[a].x, p[a].y); ctx.lineTo(p[b].x, p[b].y);
    ctx.strokeStyle = "#000"; ctx.lineWidth = lw + 3; ctx.stroke();
    ctx.strokeStyle = COLOR_ESTADO[e]; ctx.lineWidth = lw; ctx.stroke();
  }
  for (const k of ["shoulder", "elbow", "wrist", "hip", "knee", "ankle", "foot"]) {
    ctx.beginPath(); ctx.arc(p[k].x, p[k].y, lw + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = "#fff"; ctx.fill(); ctx.strokeStyle = "#000"; ctx.lineWidth = 1; ctx.stroke();
  }

  // Tarjetas (del lado contrario al filmado, apiladas sin superponerse)
  const cw = 150 * s, ch = 60 * s, sep = 6 * s;
  const torsoPt = { x: p.hip.x + 0.35 * (p.shoulder.x - p.hip.x), y: p.hip.y + 0.35 * (p.shoulder.y - p.hip.y) };
  const tarjetas = [
    ["torso", torsoPt], ["hombro", p.shoulder], ["codo", p.elbow],
    ["cadera", p.hip], ["rodilla", p.knee], ["tobillo", p.ankle],
  ];
  // Tarjetas detrás de la espalda: si las manos están a la derecha de la
  // cadera, el ciclista mira a la derecha y las tarjetas van a la izquierda.
  const aIzq = p.wrist && p.hip ? p.wrist.x > p.hip.x : lado === "right";
  const orden = tarjetas.map((t, i) => i).sort((a, b) => tarjetas[a][1].y - tarjetas[b][1].y);
  const ys = {};
  let prev = null;
  for (const i of orden) {
    let y = tarjetas[i][1].y - ch / 2;
    if (prev !== null) y = Math.max(y, prev + ch + sep);
    ys[i] = prev = y;
  }
  const yMin = Math.min(...Object.values(ys)), yMax = Math.max(...Object.values(ys)) + ch;
  let desp = 0;
  if (yMax > H - 6) desp = H - 6 - yMax;
  if (yMin + desp < 40 * s) desp = 40 * s - yMin;

  tarjetas.forEach(([clave, pt], i) => {
    let x = aIzq ? pt.x - cw - 16 * s : pt.x + 16 * s;
    x = Math.max(6, Math.min(x, W - cw - 6));
    const y = ys[i] + desp;
    const v = angulos[clave], rango = rangos[clave];
    const e = clasificar(v, rango, clave)[0];
    ctx.fillStyle = "rgba(18,24,38,.78)";
    rr(ctx, x, y, cw, ch, 12 * s); ctx.fill();
    ctx.strokeStyle = COLOR_ESTADO[e]; ctx.lineWidth = Math.max(1.5, 2 * s); ctx.stroke();
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#cfd6e4"; ctx.font = `500 ${Math.round(12 * s)}px ${fuente}`;
    ctx.fillText(ETIQUETAS[clave], x + 10 * s, y + 17 * s);
    ctx.fillStyle = "#fff"; ctx.font = `700 ${Math.round(20 * s)}px ${fuente}`;
    ctx.fillText(v != null ? `${v.toFixed(1)}°` : "--", x + 10 * s, y + 39 * s);
    if (rango) barra(ctx, x + 10 * s, y + ch - 13 * s, cw - 20 * s, Math.max(4, 6 * s), v, rango, clave);
    else {
      ctx.fillStyle = "#9aa3b2"; ctx.font = `${Math.round(10 * s)}px ${fuente}`;
      ctx.fillText("sin rango p/ disciplina", x + 10 * s, y + ch - 8 * s);
    }
  });
}
