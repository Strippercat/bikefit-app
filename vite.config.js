import { defineConfig } from "vite";

// base relativa: sirve igual en GitHub Pages (subcarpeta), en Capacitor y en local.
export default defineConfig({
  base: "./",
  build: { target: "es2022", outDir: "dist", assetsInlineLimit: 0, chunkSizeWarningLimit: 2000 },
  server: { host: true },
});
