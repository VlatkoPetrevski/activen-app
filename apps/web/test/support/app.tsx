import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DemoApi } from "../../src/api/demo.js";
import { adminRoutes } from "../../src/admin/routes.js";
import { App } from "../../src/app/App.js";
import { routes } from "../../src/app/routes.js";

/**
 * Renders the whole app on the in-memory demo API (Macedonian, memory routing). Journeys drive
 * it like a user: by roles and visible names, never by CSS classes or component internals.
 */
export function start() {
  window.location.hash = "";
  localStorage.setItem("activen.locale", "mk");
  const api = new DemoApi(() => "mk");
  const user = userEvent.setup();
  render(<App api={api} routing="memory" routes={routes} />);
  return { api, user };
}

/** The platform app (admin.activen.app): its own routes on the same demo API. */
export function startAdmin() {
  window.location.hash = "";
  localStorage.setItem("activen.locale", "mk");
  const api = new DemoApi(() => "mk");
  const user = userEvent.setup();
  render(<App api={api} routing="memory" routes={adminRoutes} />);
  return { api, user };
}

type User = ReturnType<typeof start>["user"];

export async function asAthlete(user: User) {
  await user.click(await screen.findByRole("button", { name: "Пробај како спортист" }));
  await screen.findByRole("heading", { level: 1, name: /Влатко/ });
}

export async function asCoach(user: User) {
  await user.click(await screen.findByRole("button", { name: "Пробај како тренер" }));
  await screen.findByRole("heading", { name: "Бара внимание" });
}

/** Signs in to the platform app with the (simulated) passkey. */
export async function asAdmin(user: User) {
  await user.click(await screen.findByRole("button", { name: "Најави се со passkey" }));
  await screen.findByRole("heading", { level: 1, name: "Платформа ActiveN" });
}

/** Main navigation link (the shell renders it in the side bar and the bottom bar). */
export const nav = async (user: User, name: string | RegExp) =>
  user.click((await screen.findAllByRole("link", { name }))[0]!);

/** What a section's toggle shows: the content it is named by (aria-labelledby). */
export function rowOf(toggle: HTMLElement): HTMLElement {
  const id = toggle.getAttribute("aria-labelledby");
  return (id && document.getElementById(id)) || toggle;
}
