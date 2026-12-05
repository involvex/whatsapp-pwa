import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");
const uiRoot = resolve(repoRoot, "packages/ui");

export default defineConfig({
  root: uiRoot,
  base: "./",
  // Listen on LAN so Expo Android URL mode can reach the PWA from a device/emulator
  server: {
    host: true,
    port: 5173,
    proxy: {
      // Same-origin access to the Baileys gateway (avoids private-network blocks in some browsers)
      "/gateway": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
        ws: true,
        rewrite: (p) => p.replace(/^\/gateway/, "") || "/",
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "pwa-192.png", "pwa-512.png"],
      manifest: {
        name: "whatsapp-pwa",
        short_name: "whatsapp-pwa",
        start_url: "/",
        display: "standalone",
        theme_color: "#111b21",
        background_color: "#0b141a",
        icons: [
          {
            src: "favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
          {
            src: "pwa-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "pwa-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
      },
    }),
  ],
  build: {
    outDir: resolve(repoRoot, "dist/web"),
    emptyOutDir: true,
  },
});
