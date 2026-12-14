import "./style.css";
import { Chart, registerables } from "chart.js";
import { DISCIPLINAS, RANGOS, VERSION, ANGULOS, CLAVES, COLOR_ESTADO } from "./config.js";
import { DetectorPose } from "./pose.js";
import { CalculadorAngulos } from "./geometria.js";
import { dibujarOverlay } from "./overlay.js";
import { analizar, framesACSV, framesDesdeCSV, resumenParaExportar } from "./analisis.js";
import { estimarMedidas } from "./medidas.js";
import { generarReporteHTML } from "./reporte.js";
import { guardar, sello, esNativo } from "./exportar.js";

Chart.register(...registerables);
const $ = (s) => document.querySelector(s);

// ------------------------------------------------------------ ajustes

const PREF_KEY = "bikefit.prefs.v3.1";
const prefs = Object.assign(
  { disciplina: "ruta_recreativa", lado: "auto", modelo: matchMedia("(pointer:coarse)").matches ? "lite" : "full",
    fps: 30, vis: 0.5, suavizado: true, altura_cm: "", entrepierna_cm: "", sillin_actual_mm: "", biela_mm: "172.5", offset_cadera_mm: "" },
  JSON.parse(localStorage.getItem(PREF_KEY) || "{}"),
);
const guardarPrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch {} };

const ENLACES = [
  ["#sel-disciplina", "disciplina"], ["#sel-lado", "lado"], ["#sel-modelo", "modelo"], ["#sel-fps", "fps"],
  ["#in-vis", "vis"], ["#in-altura", "altura_cm"], ["#in-entrepierna", "entrepierna_cm"],
  ["#in-sillin", "sillin_actual_mm"], ["#sel-biela", "biela_mm"],
];

function iniciarAjustes() {
  $("#version").textContent = `v${VERSION}`;
  $("#sel-disciplina").innerHTML = Object.entries(DISCIPLINAS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  for (const [sel, k] of ENLACES) {
    const el = $(sel);
    el.value = prefs[k];
    el.addEventListener("change", () => {
      prefs[k] = el.type === "number" ? el.value : el.value;
      if (k === "sillin_actual_mm" || k === "biela_mm") prefs.offset_cadera_mm = prefs.offset_cadera_mm; // se mantiene
      guardarPrefs();
      if (k === "modelo") detector = null;
      if (ultimo && (k === "disciplina" || k.endsWith("_cm") || k.endsWith("_mm"))) reanalizar();
    });
  }
  const chk = $("#chk-suavizado");
  chk.checked = prefs.suavizado;
  chk.addEventListener("change", () => { prefs.suavizado = chk.checked; guardarPrefs(); });
  $("#btn-ajustes").addEventListener("click", () => $("#dlg-ajustes").showModal());
}

const ciclista = () => ({
  altura_cm: Number(prefs.altura_cm) || null,
  entrepierna_cm: Number(prefs.entrepierna_cm) || null,
  sillin_actual_mm: Number(prefs.sillin_actual_mm) || null,
  biela_mm: Number(prefs.biela_mm) || 172.5,
  offset_cadera_mm: Number(prefs.offset_cadera_mm) || null,
});

// ------------------------------------------------------------ estado UI

const estado = (t) => ($("#estado").textContent = t);
const progreso = (v) => { const p = $("#progreso"); p.hidden = v == null; if (v != null) p.value = v; };
const lienzo = $("#lienzo");
const ctx = lienzo.getContext("2d");
let detector = null;
let ultimo = null; // { frames, registros, res, medidas, fuente, video? }

async function obtenerDetector() {
  if (detector) return detector;
  detector = await DetectorPose.crear(prefs.modelo, { onEstado: estado });
  return detector;
}

function cambiarModo(modo) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("activo", b.dataset.modo === modo));
  for (const m of ["video", "camara", "csv"]) $(`#modo-${m}`).hidden = m !== modo;
}

// ------------------------------------------------------------ captura común

/** Procesa un cuadro: detecta, calcula ángulos, dibuja y devuelve el registro. */
function procesarCuadro(fuente, w, h, t, calc, idx) {
  const lms = detector.detectar(fuente, t * 1000);
  const r = calc.calcular(lms, w, h, t);
  ctx.drawImage(fuente, 0, 0, w, h);
  dibujarOverlay(ctx, r, RANGOS[prefs.disciplina], { lado: prefs.lado, titulo: DISCIPLINAS[prefs.disciplina], t });
  const f = { frame: idx, t, vis: r?.vis ?? null };
  for (const k of CLAVES) f[k] = r?.angulos[k] ?? null;
  return { f, r };
}

// ------------------------------------------------------------ modo video

const video = document.createElement("video");
video.muted = true;
video.playsInline = true;
video.preload = "auto";
let archivoVideo = null;
let cancelar = false;

$("#in-video").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  archivoVideo = file;
  if (video.src) URL.revokeObjectURL(video.src);
  video.src = URL.createObjectURL(file);
  e.target.closest(".archivo").classList.add("listo");
  e.target.closest(".archivo").querySelector("span").textContent = `🎞 ${file.name}`;
  $("#btn-analizar").disabled = false;
  video.addEventListener("loadeddata", () => {
    lienzo.width = video.videoWidth; lienzo.height = video.videoHeight;
    $("#escenario").hidden = false; $("#revisar").hidden = true;
    video.currentTime = Math.min(0.5, video.duration / 2);
  }, { once: true });
  video.addEventListener("seeked", () => ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height), { once: true });
  estado(`Video listo: ${file.name}. Pulsa “Analizar video”.`);
});

const esperarSeek = (t) => new Promise((ok) => {
  const h = () => { video.removeEventListener("seeked", h); ok(); };
  video.addEventListener("seeked", h);
  video.currentTime = t;
});

$("#btn-analizar").addEventListener("click", async () => {
  if (!archivoVideo) return;
  cancelar = false;
  $("#btn-analizar").disabled = true; $("#btn-cancelar").hidden = false;
  $("#resultados").hidden = true; $("#revisar").hidden = true;
  try {
    await obtenerDetector();
    detector.reiniciar();
    const w = video.videoWidth, h = video.videoHeight, dur = video.duration;
    lienzo.width = w; lienzo.height = h;
    const paso = 1 / Number(prefs.fps);
    const calc = new CalculadorAngulos(prefs.lado, { visMin: Number(prefs.vis), suavizado: prefs.suavizado });
    const frames = [], registros = [];
    const t0 = performance.now();
    let i = 0;
    for (let t = 0; t < dur - 0.01 && !cancelar; t += paso, i++) {
      await esperarSeek(t);
      const { f, r } = procesarCuadro(video, w, h, t, calc, i);
      frames.push(f);
      registros.push(r ? { t, p: r.puntos, todos: r.todos, angulos: r.angulos } : { t, p: null });
      if (i % 3 === 0) {
        progreso(t / dur);
        const vel = (i + 1) / ((performance.now() - t0) / 1000);
        estado(`Analizando… ${Math.round((100 * t) / dur)} % · ${vel.toFixed(1)} cuadros/s`);
        await new Promise(requestAnimationFrame);
      }
    }
    progreso(null);
    terminarCaptura({ frames, registros, fuente: archivoVideo.name, conVideo: true });
  } catch (e) {
    console.error(e);
    estado(`Error: ${e.message}`);
    progreso(null);
  } finally {
    $("#btn-analizar").disabled = false; $("#btn-cancelar").hidden = true;
  }
});
$("#btn-cancelar").addEventListener("click", () => { cancelar = true; estado("Deteniendo… se analiza lo procesado hasta ahora."); });

// ------------------------------------------------------------ modo cámara

const camVideo = document.createElement("video");
camVideo.muted = true; camVideo.playsInline = true;
let stream = null, camaraTrasera = true, enVivo = false, grabador = null, trozos = [], videoGrabado = null, wakeLock = null;

async function abrirCamara() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: camaraTrasera ? "environment" : "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  });
  camVideo.srcObject = stream;
  await camVideo.play();
  lienzo.width = camVideo.videoWidth; lienzo.height = camVideo.videoHeight;
}

$("#btn-cam").addEventListener("click", async () => {
  try {
    await obtenerDetector();
    await abrirCamara();
  } catch (e) {
    estado(`No se pudo abrir la cámara: ${e.message}. Revisa los permisos de cámara.`);
    return;
  }
  detector.reiniciar();
  $("#escenario").hidden = false; $("#revisar").hidden = true; $("#resultados").hidden = true;
  $("#btn-cam").hidden = true; $("#btn-cam-stop").hidden = false; $("#btn-cam-girar").hidden = false;
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}

  videoGrabado = null; trozos = [];
  if ($("#chk-grabar").checked && window.MediaRecorder && lienzo.captureStream) {
    const tipo = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    grabador = new MediaRecorder(lienzo.captureStream(30), tipo ? { mimeType: tipo, videoBitsPerSecond: 6e6 } : undefined);
    grabador.ondataavailable = (e) => e.data.size && trozos.push(e.data);
    grabador.start(1000);
  }

  const calc = new CalculadorAngulos(prefs.lado, { visMin: Number(prefs.vis), suavizado: prefs.suavizado });
  const frames = [], registros = [];
  const t0 = performance.now();
  let i = 0;
  enVivo = true;
  estado("En vivo: pedalea de perfil a la cámara. Pulsa “Detener y analizar” al terminar (15-30 s es ideal).");
  const bucle = () => {
    if (!enVivo) return;
    if (camVideo.readyState >= 2) {
      const t = (performance.now() - t0) / 1000;
      if (lienzo.width !== camVideo.videoWidth) { lienzo.width = camVideo.videoWidth; lienzo.height = camVideo.videoHeight; }
      const { f, r } = procesarCuadro(camVideo, lienzo.width, lienzo.height, t, calc, i++);
      frames.push(f);
      registros.push(r ? { t, p: r.puntos, angulos: r.angulos } : { t, p: null });
    }
    camVideo.requestVideoFrameCallback ? camVideo.requestVideoFrameCallback(bucle) : requestAnimationFrame(bucle);
  };
  bucle();

  $("#btn-cam-stop").onclick = async () => {
    enVivo = false;
    wakeLock?.release?.(); wakeLock = null;
    if (grabador && grabador.state !== "inactive") {
      await new Promise((ok) => { grabador.onstop = ok; grabador.stop(); });
      videoGrabado = new Blob(trozos, { type: grabador.mimeType || "video/webm" });
    }
    stream?.getTracks().forEach((t) => t.stop());
    $("#btn-cam").hidden = false; $("#btn-cam-stop").hidden = true; $("#btn-cam-girar").hidden = true;
    terminarCaptura({ frames, registros, fuente: "cámara en vivo", conVideo: false });
  };
});
$("#btn-cam-girar").addEventListener("click", async () => { camaraTrasera = !camaraTrasera; try { await abrirCamara(); } catch (e) { estado(e.message); } });

// ------------------------------------------------------------ modo CSV

$("#in-csv").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const frames = framesDesdeCSV(await file.text());
    $("#escenario").hidden = true;
    terminarCaptura({ frames, registros: null, fuente: file.name, conVideo: false });
  } catch (err) {
    estado(`No se pudo leer el CSV: ${err.message}`);
  }
});

// ------------------------------------------------------------ análisis

function calcularMedidas(registros, res) {
  if (!registros) return null;
  const masc = res._mascara;
  const usar = registros.filter((r, i) => r.p && (masc ? masc[i] : true));
  return estimarMedidas(usar.length >= 30 ? usar : registros.filter((r) => r.p), ciclista());
}

function terminarCaptura({ frames, registros, fuente, conVideo }) {
  ultimo = { frames, registros, fuente, conVideo };
  reanalizar();
  if (conVideo) prepararRevision();
}

function reanalizar() {
  if (!ultimo) return;
  try {
    const res = analizar(ultimo.frames, { disciplina: prefs.disciplina, fuente: ultimo.fuente, ciclista: ciclista() });
    ultimo.res = res;
    ultimo.medidas = calcularMedidas(ultimo.registros, res);
    mostrarResultados(res, ultimo.medidas);
    estado(`Listo: ${res.num_ciclos_detectados} pedaladas analizadas.`);
  } catch (e) {
    console.error(e);
    $("#resultados").hidden = true;
    estado(`No se pudo analizar: ${e.message}`);
  }
}

// ------------------------------------------------------------ resultados

const ETQ = { verde: "Dentro de rango", ambar: "Cerca del límite", rojo: "Fuera de rango" };
const SOL = { evidencia: "estudios", referencia: "referencia 3D/fitters", orientativo: "orientativo" };
let graficos = [];

function tarjetaSillin(res, med) {
  const s = res.ajuste_sillin;
  const partes = [];
  if (s) {
    const titulo = s.revisar_toma ? "Altura del sillín: revisa la toma ⚠" : s.dentro_de_rango ? "Altura del sillín: bien ✓" :
      `${s.ajuste_mm > 0 ? "Subir" : "Bajar"} el sillín ≈ ${Math.abs(s.ajuste_mm)} mm`;
    partes.push(`<div class="grande">${titulo}</div><div class="nota">${s.texto}</div>`);
  } else {
    partes.push(`<div class="grande">Altura del sillín</div><div class="nota">Ingresa la <b>estatura</b> en “Datos del ciclista” para calcular cuántos mm subir o bajar el sillín.</div>`);
  }
  if (med?.segmentos_mm) {
    const m = med.segmentos_mm, e = med.segmentos_esperados_mm || {};
    const cmp = (k) => (e[k] ? ` <span class="ayuda">(esperado ${e[k]})</span>` : "");
    partes.push(`<div class="meta" style="margin-top:10px"><b>Medidas desde el video</b> · escala ${med.escala_mm_por_px} mm/px por ${med.fuente_escala === "biela" ? "círculo del pedal (biela)" : "estatura"}${med.circulo_pedal ? ` · ajuste del círculo en ${med.circulo_pedal.iteraciones} iteraciones, error ${med.circulo_pedal.error_px}px` : ""}</div>
      <div class="meta">Muslo ${m.muslo ?? "-"} mm${cmp("muslo")} · Pierna ${m.pierna ?? "-"} mm${cmp("pierna")} · Torso ${m.torso ?? "-"} mm${cmp("torso")} · Brazo ${m.brazo ?? "-"} mm · Antebrazo ${m.antebrazo ?? "-"} mm</div>
      ${med.estatura_estimada_cm ? `<div class="meta">Estatura estimada desde el video: <b>${med.estatura_estimada_cm} cm</b></div>` : ""}
      ${med.sillin ? `<div class="meta">Altura de sillín medida en el video: <b>${med.sillin.altura_estimada_mm} ± ${med.sillin.incertidumbre_mm} mm</b> (eje pedalier → sillín)${med.sillin.offset_calibrado ? " · calibrado" : ""}</div>` : ""}
      ${med.sillin?.offset_calibrable_mm != null && !med.sillin.offset_calibrado ? `<button id="btn-calibrar" class="secundario" style="margin-top:8px">Calibrar con mi medida real (${med.sillin.sillin_actual_mm} mm)</button>` : ""}
      ${(med.avisos || []).map((a) => `<div class="nota">⚠ ${a}</div>`).join("")}`);
  } else if (med?.avisos?.length) {
    partes.push(`<div class="nota">${med.avisos.join(" ")}</div>`);
  }
  return `<div class="tarjeta sillin" style="grid-column:1/-1">${partes.join("")}</div>`;
}

function mostrarResultados(res, med) {
  $("#resultados").hidden = false;
  $("#res-disciplina").textContent = res.disciplina_nombre;
  $("#avisos").innerHTML = res.advertencias.map((a) => `<div class="aviso">⚠ ${a}</div>`).join("");

  const tarjetas = Object.values(res.evaluacion).map((e) => {
    if (!e.aplica) return `<div class="tarjeta"><div class="t-cab"><span class="nombre">${e.nombre}</span></div><div class="nota">${e.nota}</div></div>`;
    return `<div class="tarjeta ${e.estado}">
      <div class="t-cab"><span class="nombre">${e.nombre}</span><span class="chip ${e.solidez}">${SOL[e.solidez]}</span></div>
      <div class="valor">${e.valor_medido}°${e.flexion_equivalente != null ? ` <span class="ayuda">(${e.flexion_equivalente}° flexión)</span>` : ""}</div>
      <div class="estado-txt ${e.estado}-t">${ETQ[e.estado]}${e.override_manual ? " (forzado)" : ""}</div>
      <div class="meta">Rango ${e.rango_recomendado_min}°–${e.rango_recomendado_max}° · ${e.momento_de_medicion}</div>
      ${e.nota ? `<div class="nota">${e.nota}</div>` : ""}
      <div class="meta">Fuentes: ${e.fuente}</div></div>`;
  });
  $("#tarjetas").innerHTML = tarjetaSillin(res, med) + tarjetas.join("");
  $("#btn-calibrar")?.addEventListener("click", () => {
    prefs.offset_cadera_mm = String(med.sillin.offset_calibrable_mm);
    guardarPrefs();
    reanalizar();
    estado("Calibración guardada: las próximas sesiones usarán tu medida real como referencia.");
  });

  // Tablas
  $("#tabla-resumen").innerHTML = `<tr><th>Ángulo</th><th>Promedio</th><th>Mín</th><th>Máx</th><th>Rango</th><th>Variab.</th></tr>` +
    Object.values(res.resumen_global).filter(Boolean).map((r) =>
      `<tr><td>${r.nombre}</td><td>${r.promedio}°</td><td>${r.minimo}°</td><td>${r.maximo}°</td><td>${r.rango_movimiento}°</td><td>${r.desviacion_estandar}°</td></tr>`).join("");
  $("#tabla-consistencia").innerHTML = `<tr><th>Ángulo</th><th>Rango medio por pedalada</th><th>Variabilidad entre pedaladas</th></tr>` +
    Object.entries(res.consistencia_entre_ciclos).map(([col, c]) =>
      `<tr><td>${ANGULOS[CLAVES.find((k) => ANGULOS[k][0] === col)][1]}</td><td>${c.rango_promedio_por_ciclo}°</td><td>${c.variabilidad_entre_ciclos}°</td></tr>`).join("");
  $("#tabla-ciclos").innerHTML = `<tr><th>#</th><th>Duración</th>${CLAVES.map((k) => `<th>${k} min/máx</th>`).join("")}</tr>` +
    res.ciclos.map((c) => `<tr><td>${c.ciclo}</td><td>${c.duracion_s}s</td>${CLAVES.map((k) => `<td>${c[ANGULOS[k][0] + "_min"] ?? "-"} / ${c[ANGULOS[k][0] + "_max"] ?? "-"}</td>`).join("")}</tr>`).join("");

  // Gráficos
  graficos.forEach((g) => g.destroy());
  const s = res._serie;
  const etiquetas = s.t.map((t) => t.toFixed(1));
  const ev = res.evaluacion.angulo_rodilla;
  const banda = ev?.aplica ? [
    { label: "Rango mín.", data: s.t.map(() => ev.rango_recomendado_min), borderColor: COLOR_ESTADO.verde, borderDash: [6, 4], pointRadius: 0, borderWidth: 1 },
    { label: "Rango máx.", data: s.t.map(() => ev.rango_recomendado_max), borderColor: COLOR_ESTADO.verde, borderDash: [6, 4], pointRadius: 0, borderWidth: 1 },
  ] : [];
  const picos = new Set(res._picos);
  const base = { responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
    scales: { x: { ticks: { color: "#9aa6bd", maxTicksLimit: 10 }, grid: { color: "#222b3e" } }, y: { ticks: { color: "#9aa6bd" }, grid: { color: "#222b3e" } } },
    plugins: { legend: { labels: { color: "#cfd6e4", boxWidth: 12 } } } };
  graficos = [
    new Chart($("#graf-rodilla"), { type: "line", options: base, data: { labels: etiquetas, datasets: [
      { label: "Rodilla", data: s.rodilla, borderColor: "#4f8cff", pointRadius: s.t.map((_, i) => (picos.has(i) ? 3 : 0)), pointBackgroundColor: "#ff6b6b", borderWidth: 1.6, spanGaps: false },
      ...banda] } }),
    new Chart($("#graf-todos"), { type: "line", options: base, data: { labels: etiquetas, datasets: CLAVES.map((k, j) => ({
      label: ANGULOS[k][1], data: s[k], pointRadius: 0, borderWidth: 1.3,
      borderColor: ["#4f8cff", "#3cb45a", "#dcaa1e", "#c86bff", "#ff7b54", "#45c4d9"][j] })) } }),
  ];
  $("#btn-exp-video").hidden = !videoGrabado;
}

// ------------------------------------------------------------ revisión del video

function prepararRevision() {
  const regs = ultimo.registros;
  $("#revisar").hidden = false;
  const rango = $("#rango-t");
  rango.max = video.duration;
  const pintar = () => {
    const t = video.currentTime;
    let i = Math.round(t * Number(prefs.fps));
    i = Math.max(0, Math.min(regs.length - 1, i));
    const r = regs[i];
    ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height);
    dibujarOverlay(ctx, r?.p ? { angulos: r.angulos, puntos: r.p, todos: r.todos } : null, RANGOS[prefs.disciplina],
      { lado: prefs.lado, titulo: DISCIPLINAS[prefs.disciplina], t });
    const bb = ultimo.medidas?.sillin?.bb_px;
    if (bb) { // marca el eje pedalier encontrado
      ctx.beginPath(); ctx.arc(bb.x, bb.y, 8, 0, Math.PI * 2); ctx.strokeStyle = "#4f8cff"; ctx.lineWidth = 3; ctx.stroke();
      if (ultimo.medidas.circulo_pedal) {
        ctx.beginPath(); ctx.arc(bb.x, bb.y, ultimo.medidas.circulo_pedal.radio_px, 0, Math.PI * 2);
        ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
      }
    }
    $("#t-actual").textContent = `${t.toFixed(1)} s`;
    rango.value = t;
  };
  rango.oninput = () => { video.pause(); video.currentTime = Number(rango.value); };
  video.onseeked = pintar;
  let anim = null;
  const reproducir = () => { pintar(); if (!video.paused) anim = (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(reproducir) : requestAnimationFrame(reproducir)); };
  $("#btn-play").onclick = () => {
    if (video.paused) { video.play(); $("#btn-play").textContent = "⏸"; reproducir(); }
    else { video.pause(); $("#btn-play").textContent = "▶"; }
  };
  video.onended = () => ($("#btn-play").textContent = "▶");
  video.currentTime = 0;
}

// ------------------------------------------------------------ exportar

document.querySelectorAll("[data-exp]").forEach((b) => b.addEventListener("click", async () => {
  if (!ultimo?.res) return;
  const base = `bikefit_${sello()}`;
  try {
    const tipo = b.dataset.exp;
    if (tipo === "csv") await guardar(`${base}.csv`, framesACSV(ultimo.frames), "text/csv");
    if (tipo === "json") await guardar(`${base}.json`, JSON.stringify({ ...resumenParaExportar(ultimo.res), medidas: ultimo.medidas }, null, 2), "application/json");
    if (tipo === "html") {
      const imgs = { rodilla: graficos[0]?.toBase64Image(), todos: graficos[1]?.toBase64Image() };
      await guardar(`${base}_reporte.html`, generarReporteHTML(ultimo.res, ultimo.medidas, imgs), "text/html");
    }
    if (tipo === "video" && videoGrabado) await guardar(`${base}.${videoGrabado.type.includes("mp4") ? "mp4" : "webm"}`, videoGrabado);
  } catch (e) {
    if (!/cancel/i.test(e.message)) estado(`No se pudo exportar: ${e.message}`);
  }
}));

// ------------------------------------------------------------ inicio

document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => cambiarModo(b.dataset.modo)));
iniciarAjustes();
if (!navigator.mediaDevices?.getUserMedia) $('[data-modo="camara"]').disabled = true;
if ("serviceWorker" in navigator && !esNativo() && location.protocol === "https:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
estado("Elige un video o la cámara. Ingresa la estatura del ciclista para calcular el sillín.");
