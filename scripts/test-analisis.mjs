// Pruebas automáticas (npm test): corren en GitHub antes de compilar.
//   node scripts/test-analisis.mjs                 → pruebas con datos sintéticos
//   node scripts/test-analisis.mjs datos.csv [py.json] → analiza un CSV (y compara con Python)
import fs from "node:fs";
import assert from "node:assert/strict";
import { analizar, framesDesdeCSV, framesACSV, resumenParaExportar } from "../src/analisis.js";
import { estimarMedidas, ajustarCirculo } from "../src/medidas.js";
import { estimarSillin } from "../src/sillin.js";
import { clasificar } from "../src/config.js";

const [csv, jsonPy] = process.argv.slice(2);
if (csv) {
  const res = resumenParaExportar(analizar(framesDesdeCSV(fs.readFileSync(csv, "utf8"))));
  console.log(`ciclos ${res.num_ciclos_detectados} · pedaleo ${res.num_frames_pedaleo_real}`);
  for (const [col, e] of Object.entries(res.evaluacion)) console.log(col.padEnd(26), e.valor_medido ?? "-", e.estado ?? "-");
  if (jsonPy) {
    const py = JSON.parse(fs.readFileSync(jsonPy, "utf8"));
    console.log(`Python: ciclos ${py.num_ciclos_detectados}`);
  }
  process.exit(0);
}

let ok = 0;
const prueba = (nombre, fn) => { fn(); ok++; console.log("✓", nombre); };

// Pedaleo sintético: 60 s a 30 fps, 80 rpm, rodilla 70°-145°, sin detección 2 s
const frames = [];
for (let i = 0; i < 1800; i++) {
  const t = i / 30, a = t * 2 * Math.PI * (80 / 60);
  const sinDet = t > 30 && t < 32;
  frames.push({
    frame: i, t,
    rodilla: sinDet ? null : 107.5 + 37.5 * Math.cos(a),
    cadera: sinDet ? null : 90 + 23 * Math.cos(a + Math.PI),
    codo: 155 + Math.sin(a), hombro: 85 + Math.sin(a), tobillo: 95 + 5 * Math.cos(a), torso: 48 + 0.5 * Math.sin(a),
  });
}

prueba("clasificación semáforo", () => {
  assert.deepEqual(clasificar(146, [140, 148], "rodilla"), ["verde", null]);
  assert.deepEqual(clasificar(136, [140, 148], "rodilla"), ["ambar", "bajo"]);
  assert.deepEqual(clasificar(160, [140, 148], "rodilla"), ["rojo", "alto"]);
});

const res = analizar(frames, { disciplina: "ruta_recreativa", ciclista: { altura_cm: 175 } });
prueba("detecta las pedaladas (80 rpm × 60 s ≈ 80)", () => assert.ok(Math.abs(res.num_ciclos_detectados - 78) <= 3, String(res.num_ciclos_detectados)));
prueba("rodilla medida en la extensión máxima (145°)", () => assert.ok(Math.abs(res.evaluacion.angulo_rodilla.valor_medido - 145) < 0.6));
prueba("cadera medida en su punto más cerrado (67°)", () => assert.ok(Math.abs(res.evaluacion.angulo_cadera.valor_medido - 67) < 0.6));
prueba("sin avisos con datos buenos", () => assert.equal(res.advertencias.length, 0, res.advertencias.join(" | ")));
prueba("sillín bien cuando la rodilla está en rango", () => assert.equal(res.ajuste_sillin.ajuste_mm, 0));

prueba("sillín: subir si la rodilla queda muy flexionada", () => {
  const s = estimarSillin({ altura_cm: 175 }, 135, [140, 148]);
  assert.ok(s.ajuste_mm > 10 && s.ajuste_mm < 30, String(s.ajuste_mm));
});
prueba("sillín: bajar si la pierna queda muy estirada", () => assert.ok(estimarSillin({ altura_cm: 175 }, 155, [140, 148]).ajuste_mm < 0));

prueba("sillín: no sugiere cambios absurdos (>40 mm)", () => {
  const s = estimarSillin({ altura_cm: 175 }, 100, [140, 148]);
  assert.equal(s.revisar_toma, true);
});
prueba("torso de CSV antiguo (>90°) se corrige", () => {
  const f2 = frames.map((f) => ({ ...f, torso: 180 - f.torso }));
  assert.ok(Math.abs(analizar(f2).evaluacion.angulo_torso_horizontal.valor_medido - 48) < 1);
});
prueba("CSV ida y vuelta", () => {
  const back = framesDesdeCSV(framesACSV(frames));
  assert.equal(back.length, frames.length);
  assert.equal(back[950].rodilla, null);
});

prueba("círculo del pedal con atípicos (loop iterativo)", () => {
  const pts = [];
  for (let i = 0; i < 400; i++) { const a = i / 20; pts.push({ x: 300 + 80 * Math.cos(a), y: 500 + 80 * Math.sin(a) }); }
  for (let i = 0; i < 30; i++) pts.push({ x: 300 + Math.random() * 300, y: 200 + Math.random() * 100 });
  const c = ajustarCirculo(pts);
  assert.ok(Math.abs(c.r - 80) < 0.5 && Math.abs(c.cx - 300) < 0.5 && c.iteracion > 1, JSON.stringify(c));
});

prueba("medidas reales desde el video (escala por biela)", () => {
  const H = 1750, esc = 0.5, biela = 172.5, L1 = 0.245 * H / esc, L2 = 0.246 * H / esc;
  const bb = { x: 600, y: 800 }, hip = { x: 500, y: 800 - 700 / esc };
  const regs = [];
  for (let i = 0; i < 600; i++) {
    const a = i / 30 * 2 * Math.PI * 1.3, ped = { x: bb.x + biela / esc * Math.cos(a), y: bb.y + biela / esc * Math.sin(a) };
    const ank = { x: ped.x - 40, y: ped.y - 50 }, dx = ank.x - hip.x, dy = ank.y - hip.y, d = Math.min(Math.hypot(dx, dy), L1 + L2 - 1);
    const g = Math.atan2(dy, dx), b = Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d));
    const knee = { x: hip.x + L1 * Math.cos(g - b), y: hip.y + L1 * Math.sin(g - b) };
    regs.push({ t: i / 30, p: { hip, knee, ankle: ank, heel: { x: ped.x - 0.7 * 360, y: ped.y }, foot: { x: ped.x + 0.3 * 360, y: ped.y },
      shoulder: { x: hip.x + 800, y: hip.y - 600 }, elbow: { x: hip.x + 1100, y: hip.y - 300 }, wrist: { x: hip.x + 1300, y: hip.y - 200 } } });
  }
  const m = estimarMedidas(regs, { altura_cm: 175, biela_mm: 172.5 });
  assert.equal(m.fuente_escala, "biela");
  assert.ok(Math.abs(m.escala_mm_por_px - 0.5) < 0.01);
  assert.ok(Math.abs(m.segmentos_mm.muslo - 429) <= 3 && Math.abs(m.estatura_estimada_cm - 175) <= 1);
});

console.log(`\n${ok} pruebas OK`);
