// Pruebas de la vista frontal con datos sintéticos de respuesta conocida.
import { analizarFrontal, registrosACSVFrontal, registrosDesdeCSVFrontal, esCSVFrontal, clasificarFrontal, METRICAS_FRONTAL } from "../src/frontal.js";

let ok = 0;
const cerca = (a, b, tol, msg) => { if (!(Math.abs(a - b) <= tol)) throw new Error(`${msg}: ${a} vs ${b} (±${tol})`); ok++; console.log(`✓ ${msg}: ${a}`); };
const igual = (a, b, msg) => { if (a !== b) throw new Error(`${msg}: ${a} vs ${b}`); ok++; console.log(`✓ ${msg}: ${a}`); };

/** Ciclista sintético visto de frente. escala real 2 mm/px (pierna 430 mm = 215 px).
 *  klt: recorrido lateral de rodilla (mm, pico a pico), ktt: inclinación (°),
 *  pelvis: balanceo pico a pico (°), hombros: inclinación fija (°). */
function sintetico({ klt = [20, 20], ktt = [0, 0], pelvis = 6, hombros = 0, hlt = 10, rpm = 80, seg = 20, fps = 30, ruido = 0, desfaseBajo = 0 } = {}) {
  const mmpx = 2, regs = [];
  const f = rpm / 60;
  let semilla = 7;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return (semilla / 2147483647 - 0.5) * 2 * ruido; };
  for (let i = 0; i < seg * fps; i++) {
    const t = i / fps;
    const p = { a: {}, b: {} };
    for (const [s, sign, fase, k] of [["a", -1, 0, 0], ["b", 1, Math.PI, 1]]) {
      const ph = 2 * Math.PI * f * t + fase;
      const hx = 500 + sign * 80 + (hlt / mmpx / 2) * Math.sin(ph);
      const hy = 400 + desfaseBajo * sign;
      // la rodilla sube y baja 60 px; x se mueve con amplitud klt/2 y una inclinación ktt
      const subida = 30 * Math.cos(ph);          // + = más abajo
      const lateral = (klt[k] / mmpx / 2) * Math.sin(ph);
      const tilt = -subida * Math.tan((ktt[k] * Math.PI) / 180); // más afuera cuando sube si ktt>0
      const kx = 500 + sign * 90 + sign * (lateral + tilt) + azar();
      const ky = 560 + subida + azar();
      p[s] = {
        cadera: { x: hx, y: hy, v: 1 }, rodilla: { x: kx, y: ky, v: 1 },
        tobillo: { x: 500 + sign * 90, y: ky + 215 * (0.92 + 0.08 * Math.cos(ph)), v: 1 },
        talon: { x: 500 + sign * 90, y: ky + 230, v: 1 }, pie: { x: 500 + sign * 90, y: ky + 240, v: 1 },
        hombro: { x: 500 + sign * 150, y: 150 + sign * 300 * Math.tan((hombros * Math.PI) / 180) / 2, v: 1 },
      };
    }
    const pel = (pelvis / 2) * Math.sin(2 * Math.PI * f * t) + (desfaseBajo ? (Math.atan2(2 * desfaseBajo, 160) * 180) / Math.PI : 0);
    // la línea de caderas se inclina: se aplica sobre y
    p.b.cadera.y += 80 * Math.tan((pel * Math.PI) / 180); p.a.cadera.y -= 80 * Math.tan((pel * Math.PI) / 180);
    const ang = (u, v) => (Math.atan2(v.y - u.y, v.x - u.x) * 180) / Math.PI;
    regs.push({ t, p, ok: true, vis: 1, pelvis: ang(p.a.cadera, p.b.cadera), hombros: ang(p.a.hombro, p.b.hombro) });
  }
  return regs;
}

const H = { altura_cm: 430 / 0.246 / 10 }; // pierna 430 mm → escala exacta
// 1) Valores conocidos
let r = analizarFrontal(sintetico({ klt: [20, 30], ktt: [3, -4], pelvis: 6, hombros: 4, hlt: 12 }), { vista: "frente", ciclista: H });
cerca(r.num_ciclos_detectados, 25, 2, "pedaladas detectadas (80 rpm, 20 s)");
cerca(r.escala_mm_por_px, 2.0, 0.12, "escala mm/px desde la pierna");
cerca(r.piernas.derecha.rodilla_lateral, 20, 3, "KLT pierna a (de frente = derecha)");
cerca(r.piernas.izquierda.rodilla_lateral, 30, 3, "KLT pierna b (izquierda)");
cerca(r.piernas.derecha.rodilla_inclinacion, 3, 1.2, "KTT +3° (se abre al subir)");
cerca(r.piernas.izquierda.rodilla_inclinacion, -4, 1.2, "KTT -4° (se cierra al subir)");
cerca(r.piernas.derecha.cadera_lateral, 12, 2, "HLT 12 mm");
cerca(r.evaluacion.pelvis.valor, 6, 1, "balanceo de pelvis 6°");
cerca(r.evaluacion.hombros.valor, 4, 0.6, "inclinación de hombros 4°");
igual(r.evaluacion.rodilla_inclinacion.valores.izquierda.estado, "ambar", "KTT -4° = ámbar (2° fuera)");
const r8 = analizarFrontal(sintetico({ ktt: [0, -8] }), { vista: "frente", ciclista: H });
igual(r8.evaluacion.rodilla_inclinacion.valores.izquierda.estado, "rojo", "KTT -8° = rojo");
igual(r.evaluacion.hombros.estado, "ambar", "hombros 4° = ámbar");
// 2) Desde atrás se invierten los lados
r = analizarFrontal(sintetico({ klt: [20, 30] }), { vista: "atras", ciclista: H });
cerca(r.piernas.izquierda.rodilla_lateral, 20, 3, "desde atrás: pierna a = izquierda");
// 3) Asimetría y cadera baja → avisos
r = analizarFrontal(sintetico({ klt: [15, 45], desfaseBajo: 4 }), { vista: "frente", ciclista: H });
igual(r.advertencias.some((a) => a.includes("se mueven distinto")), true, "aviso de asimetría de rodillas");
igual(r.advertencias.some((a) => a.includes("más baja")), true, "aviso de cadera más baja");
// 4) Ruido de detección (±2 px) no rompe el resultado
r = analizarFrontal(sintetico({ klt: [20, 20], ruido: 2 }), { vista: "frente", ciclista: H });
cerca(r.piernas.derecha.rodilla_lateral, 20, 3, "KLT con ruido ±2 px");
// 5) CSV ida y vuelta
const regs = sintetico({ klt: [20, 30] });
const csv = registrosACSVFrontal(regs, "frente");
igual(esCSVFrontal(csv), true, "se reconoce el CSV frontal");
const back = registrosDesdeCSVFrontal(csv);
const r2 = analizarFrontal(back.registros, { vista: back.vista, ciclista: H });
cerca(r2.piernas.izquierda.rodilla_lateral, 30, 3, "CSV ida y vuelta");
// 5b) Una toma de perfil elegida como frontal se detecta
const perfil = sintetico({}).map((r) => { const q = structuredClone(r); q.p.b.cadera.x = q.p.a.cadera.x + 20; return q; });
const rp = analizarFrontal(perfil, { vista: "frente", ciclista: H });
igual(rp.parece_de_perfil && rp.advertencias[0].startsWith("Parece una toma DE PERFIL"), true, "avisa si la toma parece de perfil");
igual(analizarFrontal(sintetico({}), { vista: "frente", ciclista: H }).parece_de_perfil, false, "toma frontal no da falso aviso");
// 5c) Inclinación simétrica (típica de perspectiva) → aviso; asimétrica → no
igual(analizarFrontal(sintetico({ ktt: [12, 14] }), { vista: "frente", ciclista: H }).advertencias.some((a) => a.includes("perspectiva")), true, "aviso de perspectiva si ambas rodillas se abren igual");
igual(analizarFrontal(sintetico({ ktt: [12, -6] }), { vista: "frente", ciclista: H }).advertencias.some((a) => a.includes("perspectiva")), false, "sin aviso de perspectiva si es asimétrico");
// 6) Clasificación con rango de un solo lado
igual(clasificarFrontal(2, METRICAS_FRONTAL.rodilla_lateral), "verde", "poco movimiento lateral = verde");
igual(clasificarFrontal(50, METRICAS_FRONTAL.rodilla_lateral), "rojo", "50 mm = rojo");
console.log(`\n${ok} pruebas frontales OK`);
