import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { asAthlete, nav, start } from "../support/app.js";

/** Sign-in security in the profile: passkeys, two-step sign-in and the security log (demo). */
beforeEach(() => {
  window.location.hash = "";
});

describe("sign-in security", () => {
  it("adds a passkey, turns on two steps, keeps the last passkey and logs every change", async () => {
    const { user } = start();
    await asAthlete(user);
    await nav(user, "Профил");
    await user.click(await screen.findByRole("button", { name: /^Безбедност при најава/ }));
    const section = await screen.findByRole("region", { name: "Безбедност при најава" });
    expect(await within(section).findByText("Сè уште немаш passkey.")).toBeInTheDocument();
    const twoStep = within(section).getByRole("checkbox", { name: /два чекора/ });
    expect(twoStep).toBeDisabled();

    await user.click(within(section).getByRole("button", { name: "Додај passkey на овој уред" }));
    expect(await within(section).findByText("Passkey е додаден.")).toBeInTheDocument();
    expect(await within(section).findByText("Passkey")).toBeInTheDocument();

    await user.click(within(section).getByRole("checkbox", { name: /два чекора/ }));
    expect(
      await within(section).findByText("Најавата во два чекора е вклучена."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(within(section).getByRole("checkbox", { name: /два чекора/ })).toBeChecked(),
    );

    // The last passkey cannot go while two steps are on.
    await user.click(within(section).getByRole("button", { name: "Отстрани „Passkey“" }));
    expect(await within(section).findByRole("alert")).toHaveTextContent(
      "Последниот passkey не може да се отстрани",
    );

    // Rename it.
    await user.click(within(section).getByRole("button", { name: "Преименувај „Passkey“" }));
    const name = within(section).getByRole("textbox", { name: "Име на passkey" });
    await user.clear(name);
    await user.type(name, "Мој телефон{Enter}");
    expect(await within(section).findByText("Мој телефон")).toBeInTheDocument();

    const events = within(section)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(events[0]).toMatch(/^Вклучена најава во два чекора/);
    expect(events[1]).toMatch(/^Додаден passkey „Passkey“/);
    expect(events.some((e) => e?.startsWith("Најава · Google"))).toBe(true);
  });
});
