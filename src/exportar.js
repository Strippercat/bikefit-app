// Guardar / compartir archivos: en Android (Capacitor) usa el diálogo de
// compartir nativo (Drive, WhatsApp, Archivos…); en PC descarga el archivo.

import { Capacitor } from "@capacitor/core";

export const esNativo = () => Capacitor.isNativePlatform();

function blobABase64(blob) {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = mal;
    r.readAsDataURL(blob);
  });
}

export async function guardar(nombre, contenido, tipo = "text/plain") {
  const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo });
  if (esNativo()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");
    const data = await blobABase64(blob);
    const { uri } = await Filesystem.writeFile({ path: nombre, data, directory: Directory.Cache });
    await Share.share({ title: nombre, files: [uri], dialogTitle: "Guardar o compartir" });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: nombre });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function sello() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}`;
}
