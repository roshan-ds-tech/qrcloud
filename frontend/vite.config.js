import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `npm run build` writes the finished site into ../public, which Vercel serves.
// `npm run dev` forwards /api calls to the live backend so the UI works locally.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: "../public", emptyOutDir: true },
  server: { proxy: { "/api": { target: "https://qrcloud-six.vercel.app", changeOrigin: true } } },
  preview: { proxy: { "/api": { target: "https://qrcloud-six.vercel.app", changeOrigin: true } } },
});
