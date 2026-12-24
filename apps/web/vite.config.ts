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

/**
 * Colour schemes (Profile › Appearance). The CSS is written once, with dark rules in
 * `@media (prefers-color-scheme: dark)`. This build step makes each such block apply when the
 * person follows the device (no `data-theme` on <html>) and copies it for an explicit
 * `data-theme="dark"`. "light" and "contrast" simply never match the dark rules.
 */
interface CssRule {
  selectors: string[];
}
interface CssMedia {
  params: string;
  clone(): CssMedia;
  walkRules(fn: (rule: CssRule) => void): void;
  after(nodes: unknown): void;
  nodes: unknown[];
}
const themed = (selector: string, scope: string) =>
  selector.startsWith(":root") ? scope + selector.slice(5) : `${scope} ${selector}`;
const themeScopes = {
  postcssPlugin: "activen-theme-scopes",
  Once(root: { walkAtRules(name: string, fn: (at: CssMedia) => void): void }) {
    const blocks: CssMedia[] = [];
    root.walkAtRules("media", (at) => {
      if (/prefers-color-scheme:\s*dark/.test(at.params)) blocks.push(at);
    });
    for (const at of blocks) {
      const explicit = at.clone();
      at.walkRules((r) => {
        r.selectors = r.selectors.map((s) => themed(s, ":root:not([data-theme])"));
      });
      explicit.walkRules((r) => {
        r.selectors = r.selectors.map((s) => themed(s, ':root[data-theme="dark"]'));
      });
      at.after(explicit.nodes);
    }
  },
};

export default defineConfig(({ mode }) => ({
  base: mode === "demo" || mode === "admin-demo" ? "./" : "/",
  // The demo builds run on sample data. Set here, not in an .env file (those stay out of git),
  // so a clean clone builds the same demo.
  ...((mode === "demo" || mode === "admin-demo") && {
    define: { "import.meta.env.VITE_DEMO": JSON.stringify("true") },
  }),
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
  // A PostCSS plugin object; Vite's types expect the postcss package's own plugin type.
  css: { postcss: { plugins: [themeScopes as never] } },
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
    // The demo also ships phone.html (the app in a phone-sized frame) and screens.html (every
    // screen in a list, to open and test one by one).
    ...(mode === "demo" && {
      rollupOptions: {
        input: { main: "index.html", phone: "phone.html", screens: "screens.html" },
      },
    }),
    ...(ADMIN_MODES.has(mode) && {
      outDir: "dist-admin",
      rollupOptions: {
        input: {
          admin: "admin.html",
          ...(mode === "admin-demo" && { screens: "admin-screens.html" }),
        },
      },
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
