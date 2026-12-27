import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative base: the export must load from a gateway subpath or a content-addressed name with no rewrites.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022", assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
