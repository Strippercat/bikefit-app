// Copia los archivos WebAssembly de MediaPipe a public/wasm y, si se pide
// (DESCARGAR_MODELOS=1 o --modelos), descarga los modelos de pose a
// public/models para que la app funcione sin internet (APK / PWA offline).
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const origen = path.join(raiz, "node_modules/@mediapipe/tasks-vision/wasm");
const wasm = path.join(raiz, "public/wasm");
fs.mkdirSync(wasm, { recursive: true });
for (const f of fs.readdirSync(origen)) fs.copyFileSync(path.join(origen, f), path.join(wasm, f));
console.log(`wasm copiado (${fs.readdirSync(wasm).length} archivos)`);

if (process.env.DESCARGAR_MODELOS === "1" || process.argv.includes("--modelos")) {
  const dir = path.join(raiz, "public/models");
  fs.mkdirSync(dir, { recursive: true });
  for (const t of (process.env.MODELOS || "lite,full,heavy").split(",")) {
    const nombre = `pose_landmarker_${t}.task`;
    const destino = path.join(dir, nombre);
    if (fs.existsSync(destino) && fs.statSync(destino).size > 100000) continue;
    const url = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${t}/float16/latest/${nombre}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`No se pudo descargar ${url}: ${r.status}`);
    fs.writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
    console.log(`modelo ${t}: ${(fs.statSync(destino).size / 1e6).toFixed(1)} MB`);
  }
}
