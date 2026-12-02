// Detector de pose: MediaPipe Pose Landmarker (Tasks Vision, WebAssembly).
// Corre 100% en el dispositivo (PC o Android): el video nunca sale del equipo.

import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { MODELOS, URL_MODELO } from "./config.js";

let fileset = null;

async function existe(url) {
  try {
    const r = await fetch(url, { method: "HEAD" });
    return r.ok && Number(r.headers.get("content-length") || 1) > 100000;
  } catch {
    return false;
  }
}

export class DetectorPose {
  static async crear(tipo = "full", { onEstado = () => {} } = {}) {
    // Gancho solo para pruebas automáticas (no se usa en uso normal)
    if (globalThis.__bikefitDetectorPrueba) return globalThis.__bikefitDetectorPrueba;
    onEstado("Cargando motor de detección…");
    fileset ??= await FilesetResolver.forVisionTasks(new URL("./wasm", document.baseURI).href);

    const local = new URL(`./models/${MODELOS[tipo]}`, document.baseURI).href;
    const modelo = (await existe(local)) ? local : URL_MODELO(tipo);
    onEstado(modelo === local ? "Cargando modelo de pose…" : "Descargando modelo de pose (solo la primera vez)…");

    const opciones = (delegate) => ({
      baseOptions: { modelAssetPath: modelo, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    let lm;
    try {
      lm = await PoseLandmarker.createFromOptions(fileset, opciones("GPU"));
    } catch (e) {
      console.warn("GPU no disponible, usando CPU", e);
      lm = await PoseLandmarker.createFromOptions(fileset, opciones("CPU"));
    }
    const d = new DetectorPose();
    d.lm = lm;
    d.ultimoTs = -1;
    d.tipo = tipo;
    return d;
  }

  /** fuente: <video>, <canvas> o ImageBitmap. tMs: tiempo en ms. */
  detectar(fuente, tMs) {
    const ts = Math.max(Math.round(tMs), this.ultimoTs + 1); // debe ser creciente
    this.ultimoTs = ts;
    const r = this.lm.detectForVideo(fuente, ts);
    return r.landmarks && r.landmarks.length ? r.landmarks[0] : null;
  }

  /** Para reiniciar la línea de tiempo (nuevo video). */
  reiniciar() {
    this.ultimoTs = -1;
  }

  cerrar() {
    this.lm?.close();
  }
}
