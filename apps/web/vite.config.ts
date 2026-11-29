/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/**
 * `vite` / `vite build`: the real app against the API (dev server proxies /v1 to localhost:3000).
 * `vite build --mode demo`: a self-contained demo with sample data (no server), in-memory routing
 * and relative asset paths so it can be hosted on any path or embedded.
 */
/**
 * `vite build --mode admin` / `--mode admin-demo`: the platform dashboard as its own app
 * (admin.html → index.html in dist-admin), deployed on its own origin (admin.activen.app).
 */
const ADMIN_MODES = new Set(["admin", "admin-demo"]);

export default defineConfig(({ mode }) => ({
  base: mode === "demo" || mode === "admin-demo" ? "./" : "/",
  plugins: [
    react(),
    ADMIN_MODES.has(mode) && {
      name: "admin-entry-as-index",
      enforce: "post" as const,
      generateBundle(_: unknown, bundle: Record<string, { fileName: string }>) {
        const page = bundle["admin.html"];
        if (page) page.fileName = "index.html";
      },
    },
    VitePWA({
      disable: mode === "demo" || ADMIN_MODES.has(mode),
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "ActiveN",
        short_name: "ActiveN",
        description: "Training plan, analysis and coach workplace",
        theme_color: "#B5482B",
        background_color: "#FBF7F2",
        display: "standalone",
        start_url: "/",
        icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }],
      },
      workbox: {
        // App shell only; API responses are never cached by the service worker (personal data).
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/v1\//, /^\/\.well-known\//, /^\/docs/],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      "/v1": "http://localhost:3000",
      "/.well-known": "http://localhost:3000",
    },
  },
  build: {
    sourcemap: mode !== "demo" && mode !== "admin-demo",
    target: "es2022",
    // The demo also ships phone.html: the same app in a phone-sized frame.
    ...(mode === "demo" && {
      rollupOptions: { input: { main: "index.html", phone: "phone.html" } },
    }),
    ...(ADMIN_MODES.has(mode) && {
      outDir: "dist-admin",
      rollupOptions: { input: { admin: "admin.html" } },
    }),
  },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{ts,tsx}"],
    setupFiles: ["test/setup.ts"],
    // Whole user journeys in jsdom: give them room when packages test in parallel (pnpm verify).
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/main.tsx", "src/vite-env.d.ts"],
      thresholds: { lines: 90, functions: 88, branches: 75, statements: 90 },
    },
  },
}));
