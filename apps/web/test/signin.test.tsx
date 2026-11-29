import type { IdentityDto, SignInResponse } from "@activen/contracts";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ApiError } from "../src/api/api.js";
import { DemoApi } from "../src/api/demo.js";
import { App } from "../src/app/App.js";
import { routes } from "../src/app/routes.js";

/**
 * The demo data behind the real sign-in flows (password and email link), answering like the
 * server: one 401 for every failed password, the same answer for any address on sign-up/forgot.
 */
class FlowApi extends DemoApi {
  override readonly mode = "http" as unknown as "demo";
  sent: string[] = [];
  registered: Parameters<DemoApi["registerWithPassword"]>[0][] = [];
  forgot: string[] = [];
  resets: { token: string; password: string }[] = [];
  override providers = async () => ({ google: false, apple: false, email: true, password: true });
  override startEmailSignIn = async (email: string) => {
    this.sent.push(email);
  };
  override verifyEmailLink = async (token: string): Promise<IdentityDto[]> => {
    if (token !== "link-token") throw new ApiError(401, "invalid", "invalid");
    return [];
  };
  private async signedIn(persona: "athlete" | "coach", created: boolean): Promise<SignInResponse> {
    await this.signInDemo(persona);
    const me = await this.me();
    return {
      tokenType: "Bearer",
      accessToken: "x",
      expiresIn: 900,
      refreshExpiresAt: "",
      user: me.user,
      created,
    };
  }
  override verifyEmailSignIn = async (token: string): Promise<SignInResponse> => {
    if (token !== "good-token") throw new ApiError(401, "invalid", "invalid");
    return this.signedIn("athlete", true);
  };
  override signInWithPassword = async (email: string, password: string) => {
    if (email !== "vlatko@example.com" || password !== "planinski trk vo maj")
      throw new ApiError(401, "Authentication failed", "invalid_credentials");
    return this.signedIn("athlete", false);
  };
  override registerWithPassword: DemoApi["registerWithPassword"] = async (input) => {
    this.registered.push(input);
  };
  override confirmRegistration = async (token: string) => {
    if (token !== "confirm-token") throw new ApiError(401, "invalid", "invalid");
    return this.signedIn("athlete", true);
  };
  override forgotPassword = async (email: string) => {
    this.forgot.push(email);
  };
  override resetPassword = async (token: string, password: string) => {
    if (token !== "reset-token") throw new ApiError(401, "invalid", "invalid");
    this.resets.push({ token, password });
    return this.signedIn("athlete", false);
  };
}

function start(path: string) {
  window.history.pushState(null, "", path);
  localStorage.setItem("activen.locale", "mk");
  const api = new FlowApi(() => "mk");
  render(<App api={api} routing="browser" routes={routes} />);
  return { api, user: userEvent.setup() };
}

describe("sign in with email and password", () => {
  it("signs in; a wrong password gets one plain message", async () => {
    const { user } = start("/plan");
    expect(await screen.findByRole("heading", { name: "Добредојде" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Најава" })).toHaveAttribute("aria-selected", "true");
    // Apple stays hidden until it is configured; Google is off on this server.
    expect(screen.queryByRole("button", { name: /Apple/ })).not.toBeInTheDocument();
    const email = await screen.findByLabelText("Е-пошта");
    expect(email).toHaveAttribute("autocomplete", "username");
    await user.type(email, "vlatko@example.com");
    const password = screen.getByLabelText("Лозинка");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    await user.type(password, "pogreshna lozinka");
    await user.click(screen.getByRole("button", { name: "Најави се" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Е-поштата или лозинката не се точни.",
    );
    // Show the password to check what was typed, then fix it.
    await user.click(screen.getByRole("button", { name: "Прикажи ја лозинката" }));
    expect(password).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Скриј ја лозинката" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.clear(password);
    await user.type(password, "planinski trk vo maj");
    await user.click(screen.getByRole("button", { name: "Најави се" }));
    // Back to where the person was going.
    expect(await screen.findByRole("heading", { level: 1, name: /План/ })).toBeInTheDocument();
  });

  it("creates an account: rules while typing, then a confirmation email", async () => {
    const { api, user } = start("/sign-in");
    await user.click(await screen.findByRole("tab", { name: "Нова сметка" }));
    await user.type(screen.getByLabelText("Име (по избор)"), "Ана");
    await user.type(screen.getByLabelText("Е-пошта"), "ana@example.com");
    const password = screen.getByLabelText("Лозинка");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByText(/Најмалку 10 знаци/)).toBeInTheDocument();
    await user.type(password, "lozinka");
    expect(screen.getByText("Уште 3 знаци")).toBeInTheDocument();
    await user.type(password, "123");
    expect(screen.getByText(/премногу честа/)).toBeInTheDocument();
    // Submitting a weak one sends nothing; the rules say what to change.
    await user.click(screen.getByRole("button", { name: "Отвори сметка" }));
    expect(api.registered).toHaveLength(0);
    expect(password).toHaveFocus();
    await user.clear(password);
    await user.type(password, "planinski trk vo maj");
    expect(screen.getByText("Добра лозинка")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Отвори сметка" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Провери ја е-поштата: пративме линк до ana@example.com",
    );
    expect(api.registered).toEqual([
      {
        email: "ana@example.com",
        password: "planinski trk vo maj",
        displayName: "Ана",
        coach: false,
        locale: "mk",
      },
    ]);
  });

  it("“Are you a coach?” switches to coach mode; a coach sign-up starts as a coach", async () => {
    const { api, user } = start("/sign-in");
    // Wide and narrow placements are both in the document (CSS shows one).
    await user.click((await screen.findAllByRole("link", { name: /Тренер си\?/ }))[0]!);
    expect(await screen.findByRole("heading", { name: "Најава за тренери" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Спортист си\?/ }).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: "Нова сметка" }));
    await user.type(screen.getByLabelText("Е-пошта"), "trener@example.com");
    await user.type(screen.getByLabelText("Лозинка"), "planinski trk vo maj");
    await user.click(screen.getByRole("button", { name: "Отвори сметка" }));
    await screen.findByRole("status");
    expect(api.registered[0]).toMatchObject({ email: "trener@example.com", coach: true });
    // And back.
    await user.click(screen.getAllByRole("link", { name: /Спортист си\?/ })[0]!);
    expect(await screen.findByRole("heading", { name: "Добредојде" })).toBeInTheDocument();
  });

  it("opens the account from the emailed link and removes the token from the URL", async () => {
    start("/auth/confirm#token=confirm-token");
    expect(
      await screen.findByRole("heading", { name: "Добредојде во ActiveN" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("");
  });

  it("explains a used or expired sign-up link", async () => {
    start("/auth/confirm#token=old");
    expect(await screen.findByRole("alert")).toHaveTextContent("Линкот повеќе не важи");
  });

  it("forgot password: same answer for any address, carries the typed email over", async () => {
    const { api, user } = start("/sign-in");
    await user.type(await screen.findByLabelText("Е-пошта"), "vlatko@example.com");
    await user.click(screen.getByRole("link", { name: "Заборавена лозинка" }));
    expect(await screen.findByRole("heading", { name: "Заборавена лозинка" })).toBeInTheDocument();
    expect(screen.getByLabelText("Е-пошта")).toHaveValue("vlatko@example.com");
    await user.click(screen.getByRole("button", { name: "Прати линк" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Ако постои сметка за vlatko@example.com",
    );
    expect(api.forgot).toEqual(["vlatko@example.com"]);
    await user.click(screen.getByRole("link", { name: "Назад кон најава" }));
    expect(await screen.findByRole("heading", { name: "Добредојде" })).toBeInTheDocument();
  });

  it("sets a new password from the emailed link and signs in", async () => {
    const { api, user } = start("/auth/reset#token=reset-token");
    expect(await screen.findByRole("heading", { name: "Нова лозинка" })).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    expect(screen.getByText("По промената, сите други уреди се одјавуваат.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Нова лозинка"), "nova lozinka za trk");
    await user.click(screen.getByRole("button", { name: "Зачувај и најави се" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: /Влатко/ }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(api.resets).toEqual([{ token: "reset-token", password: "nova lozinka za trk" }]);
  });

  it("an expired reset link offers a new one", async () => {
    const { user } = start("/auth/reset#token=old");
    await user.type(await screen.findByLabelText("Нова лозинка"), "nova lozinka za trk");
    await user.click(screen.getByRole("button", { name: "Зачувај и најави се" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Линкот повеќе не важи");
    expect(screen.getByRole("link", { name: "Прати линк" })).toHaveAttribute(
      "href",
      "/auth/forgot",
    );
  });

  it("a reset page without a link says so", async () => {
    start("/auth/reset");
    expect(await screen.findByRole("alert")).toHaveTextContent("Линкот повеќе не важи");
    expect(screen.queryByLabelText("Нова лозинка")).not.toBeInTheDocument();
  });
});

describe("email-link sign-in (links already sent keep working)", () => {
  it("follows the link, removes the token from the URL and runs onboarding", async () => {
    const { user } = start("/auth/email#token=good-token");
    expect(
      await screen.findByRole("heading", { name: "Добредојде во ActiveN" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    const name = screen.getByLabelText("Како да те викаме?");
    await user.clear(name);
    await user.type(name, "Влатко");
    await user.click(screen.getByLabelText("Тренирам и спортисти (тренер)"));
    await user.click(screen.getByRole("button", { name: "Почни" }));
    expect(await screen.findByRole("heading", { name: "Спортисти" })).toBeInTheDocument();
  });

  it("explains an expired link", async () => {
    start("/auth/email#token=old-token");
    expect(await screen.findByText("Линкот повеќе не важи. Побарај нов.")).toBeInTheDocument();
  });

  it("shows progress for a signed-in athlete", async () => {
    const { user } = start("/auth/email#token=good-token");
    await user.click(await screen.findByRole("button", { name: "Почни" }));
    await user.click((await screen.findAllByRole("link", { name: "Напредок" }))[0]!);
    expect(
      await screen.findByRole("button", { name: /^Неделно растојание \(km\)/ }),
    ).toBeInTheDocument();
    window.history.pushState(null, "", "/does-not-exist");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(await screen.findByRole("heading", { name: "404" })).toBeInTheDocument();
  });

  it("answers a link without a token", async () => {
    start("/auth/email");
    expect(await screen.findByRole("alert")).toHaveTextContent("Линкот повеќе не важи");
    expect(screen.getByRole("link", { name: "Најави се во ActiveN" })).toBeInTheDocument();
  });
});

/** The add-email link is opened by a signed-in user. */
async function startSignedIn(path: string) {
  window.history.pushState(null, "", path);
  localStorage.setItem("activen.locale", "mk");
  const api = new FlowApi(() => "mk");
  await api.signInDemo("athlete");
  render(<App api={api} routing="browser" routes={routes} />);
}

describe("adding an email address to an account", () => {
  it("confirms a valid link and removes the token from the URL", async () => {
    await startSignedIn("/auth/link-email#token=link-token");
    expect(await screen.findByText("Е-поштата е додадена на твојата сметка.")).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    expect(screen.getByRole("link", { name: "Профил" })).toBeInTheDocument();
  });

  it("explains invalid and missing links", async () => {
    await startSignedIn("/auth/link-email#token=other-token");
    expect(await screen.findByText("Линкот повеќе не важи. Побарај нов.")).toBeInTheDocument();
  });

  it("explains a link without a token", async () => {
    await startSignedIn("/auth/link-email");
    expect(await screen.findByText("Линкот повеќе не важи. Побарај нов.")).toBeInTheDocument();
  });
});
