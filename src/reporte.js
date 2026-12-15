// Reporte HTML autocontenido (se abre con doble clic, se imprime a PDF).

import { TOLERANCIA_VERDE } from "./config.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ETQ = { verde: "✓ Dentro de rango", ambar: "⚠ Cerca del límite", rojo: "✗ Fuera de rango" };
const COL = { verde: "#1e7e34", ambar: "#a87900", rojo: "#b02a2a" };
const SOL = { evidencia: "Basado en estudios", referencia: "Referencia de fitters/3D", orientativo: "Orientativo" };

export function generarReporteHTML(res, medidas, imagenes = {}) {
  const fecha = new Date(res.generado).toLocaleString("es");
  const filasEval = Object.values(res.evaluacion).map((e) => !e.aplica
    ? `<tr><td>${esc(e.nombre)}</td><td colspan="4" class="n">${esc(e.nota)}</td></tr>`
    : `<tr><td><b>${esc(e.nombre)}</b><div class="n">${esc(e.momento_de_medicion)}</div></td>
        <td>${e.valor_medido}°${e.flexion_equivalente != null ? `<div class="n">${e.flexion_equivalente}° de flexión</div>` : ""}</td>
        <td>${e.rango_recomendado_min}°–${e.rango_recomendado_max}°</td>
        <td style="color:${COL[e.estado]};font-weight:700">${ETQ[e.estado] ?? e.estado}${e.override_manual ? " (forzado)" : ""}</td>
        <td>${esc(e.nota ?? "")}<div class="n">${SOL[e.solidez] ?? ""} · ${esc(e.fuente ?? "")}</div></td></tr>`).join("");

  const filasRes = Object.values(res.resumen_global).filter(Boolean).map((r) =>
    `<tr><td>${esc(r.nombre)}</td><td>${r.promedio}°</td><td>${r.minimo}°</td><td>${r.maximo}°</td><td>${r.rango_movimiento}°</td><td>${r.desviacion_estandar}°</td></tr>`).join("");

  const s = res.ajuste_sillin;
  const bloqueSillin = s ? `<h2>Altura del sillín</h2><div class="t"><p style="font-size:16px">${esc(s.texto)}</p></div>` : "";

  let bloqueMedidas = "";
  if (medidas?.segmentos_mm) {
    const m = medidas.segmentos_mm, e = medidas.segmentos_esperados_mm || {};
    const fila = (n, k) => m[k] ? `<tr><td>${n}</td><td>${m[k]} mm</td><td>${e[k] ? e[k] + " mm" : "-"}</td></tr>` : "";
    bloqueMedidas = `<h2>Medidas desde el video</h2><div class="t">
      <p class="n">Escala: ${medidas.escala_mm_por_px} mm/px (por ${medidas.fuente_escala === "biela" ? "círculo del pedal = largo de biela" : "estatura"})${medidas.circulo_pedal ? ` · círculo del pedal: error ${medidas.circulo_pedal.error_px}px, ${medidas.circulo_pedal.iteraciones} iteraciones` : ""}</p>
      <table><tr><th>Segmento</th><th>Medido</th><th>Esperado por estatura</th></tr>
      ${fila("Muslo (cadera-rodilla)", "muslo")}${fila("Pierna (rodilla-tobillo)", "pierna")}${fila("Torso (hombro-cadera)", "torso")}${fila("Brazo", "brazo")}${fila("Antebrazo", "antebrazo")}${fila("Pie (talón-punta)", "pie")}</table>
      ${medidas.estatura_estimada_cm ? `<p>Estatura estimada desde el video: <b>${medidas.estatura_estimada_cm} cm</b></p>` : ""}
      ${medidas.sillin ? `<p>Altura de sillín estimada desde el video: <b>${medidas.sillin.altura_estimada_mm} ± ${medidas.sillin.incertidumbre_mm} mm</b> (eje pedalier → parte superior del sillín)</p>` : ""}
      ${(medidas.avisos || []).map((a) => `<div class="av">⚠ ${esc(a)}</div>`).join("")}</div>`;
  }

  const img = (k, t) => imagenes[k] ? `<h2>${t}</h2><div class="t"><img src="${imagenes[k]}"></div>` : "";

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reporte Bike Fit</title><style>
body{font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:980px;margin:0 auto;padding:28px;color:#1b2230;background:#fff}
h1{margin:0 0 4px}h2{margin-top:28px;font-size:17px;border-bottom:2px solid #e3e8f0;padding-bottom:6px}
.n{color:#6b7484;font-size:12px}.t{border:1px solid #e3e8f0;border-radius:10px;padding:14px;margin-top:8px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:7px 8px;border-bottom:1px solid #eef1f6;text-align:left;vertical-align:top}
th{font-size:11px;text-transform:uppercase;color:#6b7484}img{max-width:100%}
.av{background:#fff6dd;border:1px solid #e0b23c;border-radius:8px;padding:8px 12px;margin:8px 0}
@media print{body{padding:0}}</style></head><body>
<h1>🚴 Reporte de Bike Fit</h1>
<div class="n">${esc(fecha)} · ${esc(res.disciplina_nombre)} · ${res.num_ciclos_detectados} pedaladas analizadas${res.ciclista?.altura_cm ? ` · ciclista de ${res.ciclista.altura_cm} cm` : ""}${res.fuente ? " · " + esc(res.fuente) : ""}</div>
${(res.advertencias || []).map((a) => `<div class="av">⚠ ${esc(a)}</div>`).join("")}
<h2>Evaluación</h2><div class="t"><table><tr><th>Ángulo</th><th>Medido</th><th>Rango</th><th>Estado</th><th>Nota y fuente</th></tr>${filasEval}</table></div>
${bloqueSillin}${bloqueMedidas}
${img("rodilla", "Rodilla y pedaladas detectadas")}${img("todos", "Todos los ángulos")}
<h2>Resumen</h2><div class="t"><table><tr><th>Ángulo</th><th>Promedio</th><th>Mín</th><th>Máx</th><th>Rango</th><th>Variabilidad</th></tr>${filasRes}</table></div>
<p class="n" style="margin-top:24px">Ángulos medidos en movimiento con video 2D (MediaPipe Pose). Zona verde con tolerancia de medición ±${TOLERANCIA_VERDE}°. Rangos basados en literatura de biomecánica del ciclismo; son orientativos y no reemplazan la evaluación de un profesional. Generado con Bike Fit ${esc(res.version_programa)}.</p>
</body></html>`;
}

/** Reporte de la vista frontal. */
export function generarReporteFrontalHTML(res, imagenes = {}) {
  const fecha = new Date(res.generado).toLocaleString("es");
  const u = (e) => (e.unidad === "°" ? "°" : " mm");
  const filas = Object.values(res.evaluacion).map((e) => {
    if (e.porPierna) {
      return ["derecha", "izquierda"].map((l, i) => {
        const v = e.valores[l];
        return `<tr>${i === 0 ? `<td rowspan="2"><b>${esc(e.nombre)}</b><div class="n">${esc(e.momento)}</div></td>` : ""}
          <td>${l === "derecha" ? "Derecha" : "Izquierda"}</td><td>${v.valor ?? "--"}${v.valor != null ? u(e) : ""}</td>
          ${i === 0 ? `<td rowspan="2">${esc(e.referencia)}</td>` : ""}
          <td style="color:${COL[v.estado] ?? "#666"};font-weight:700">${ETQ[v.estado] ?? "Sin datos"}</td>
          <td>${esc(v.nota ?? "")}${i === 0 ? `<div class="n">${SOL[e.solidez] ?? ""} · ${esc(e.fuente)}</div>` : ""}</td></tr>`;
      }).join("");
    }
    return `<tr><td><b>${esc(e.nombre)}</b><div class="n">${esc(e.momento)}</div></td><td>-</td><td>${e.valor ?? "--"}${e.valor != null ? u(e) : ""}</td>
      <td>${esc(e.referencia)}</td><td style="color:${COL[e.estado] ?? "#666"};font-weight:700">${ETQ[e.estado] ?? "Sin datos"}</td>
      <td>${esc(e.nota ?? "")}<div class="n">${SOL[e.solidez] ?? ""} · ${esc(e.fuente)}</div></td></tr>`;
  }).join("");
  const al = (l) => { const v = res.piernas[l].alineacion_mm; return v == null ? "--" : v === 0 ? "alineada" : `${Math.abs(v)} mm por ${v > 0 ? "fuera" : "dentro"} del tobillo`; };
  const img = imagenes.frontal ? `<h2>Movimiento lateral de las rodillas</h2><div class="t"><img src="${imagenes.frontal}"></div>` : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reporte Bike Fit · vista frontal</title><style>
body{font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:980px;margin:0 auto;padding:28px;color:#1b2230;background:#fff}
h1{margin:0 0 4px}h2{margin-top:28px;font-size:17px;border-bottom:2px solid #e3e8f0;padding-bottom:6px}
.n{color:#6b7484;font-size:12px}.t{border:1px solid #e3e8f0;border-radius:10px;padding:14px;margin-top:8px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:7px 8px;border-bottom:1px solid #eef1f6;text-align:left;vertical-align:top}
th{font-size:11px;text-transform:uppercase;color:#6b7484}img{max-width:100%}
.av{background:#fff6dd;border:1px solid #e0b23c;border-radius:8px;padding:8px 12px;margin:8px 0}
@media print{body{padding:0}}</style></head><body>
<h1>🚴 Reporte de Bike Fit · vista frontal</h1>
<div class="n">${esc(fecha)} · ${res.vista === "frente" ? "filmado de frente" : "filmado desde atrás"} · ${res.num_ciclos_detectados} pedaladas analizadas${res.ciclista?.altura_cm ? ` · ciclista de ${res.ciclista.altura_cm} cm` : ""}${res.fuente ? " · " + esc(res.fuente) : ""}</div>
${(res.advertencias || []).map((a) => `<div class="av">⚠ ${esc(a)}</div>`).join("")}
<h2>Evaluación</h2><div class="t"><table><tr><th>Medida</th><th>Pierna</th><th>Medido</th><th>Referencia</th><th>Estado</th><th>Nota y fuente</th></tr>${filas}</table></div>
<h2>Rodilla sobre el pie (fase de fuerza)</h2><div class="t"><p>Derecha: <b>${al("derecha")}</b> · Izquierda: <b>${al("izquierda")}</b></p>
<p class="n">Informativo: ayuda a decidir la posición lateral de las calas, cuñas o separadores de pedal. No hay un rango publicado.</p></div>
${img}
<p class="n" style="margin-top:24px">Medido con video 2D (MediaPipe Pose). Escala ${res.escala_mm_por_px} mm/px tomada del largo de la pierna${res.escala_por_estatura ? " según la estatura" : " suponiendo 175 cm de estatura"}: las medidas en mm son aproximadas. Rangos de la base de datos de Retul publicados por Scoz et al. 2021; balanceo de pelvis según adultos sanos (BMC Musculoskelet Disord 2021). Son orientativos y no reemplazan la evaluación de un profesional. Generado con Bike Fit ${esc(res.version_programa ?? "")}.</p>
</body></html>`;
}
