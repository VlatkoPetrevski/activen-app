import "@fontsource-variable/inter";
import "@fontsource-variable/nunito";
import "../styles/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DemoApi } from "../api/demo.js";
import { HttpApi } from "../api/http.js";
import { App } from "../app/App.js";
import { finishDeepLink, parseDeepLink, prepareDeepLink } from "../demo/deepLink.js";
import { adminRoutes } from "./routes.js";

/**
 * The platform dashboard as its own app (admin.activen.app): a separate build and origin from
 * the athlete and coach app, which has no route, link or sign-in to it. Only operators sign in
 * here, and the API answers platform requests only from this origin (ADMIN_WEB_URL).
 */
const demo = import.meta.env.VITE_DEMO === "true";
const currentLocale = () => (document.documentElement.lang === "en" ? "en" : "mk");
const api = demo ? new DemoApi(currentLocale) : new HttpApi(import.meta.env.VITE_API_URL ?? "");

const root = document.getElementById("root");

async function start(element: HTMLElement) {
  // The demo can open one screen directly (screens.html): who, where, which section.
  const link = demo ? parseDeepLink(location.search, location.hash) : null;
  const initialPath = link ? await prepareDeepLink(link, api).catch(() => null) : null;
  createRoot(element).render(
    <StrictMode>
      <App
        api={api}
        routing={demo ? "memory" : "browser"}
        routes={adminRoutes}
        initialPath={initialPath ?? "/"}
      />
    </StrictMode>,
  );
  if (link) void finishDeepLink(link);
}

if (root) void start(root);
