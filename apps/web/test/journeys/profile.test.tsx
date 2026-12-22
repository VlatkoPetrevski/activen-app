import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/api/api.js";
import { asAthlete, nav, rowOf, start } from "../support/app.js";

/** Profile: name, preferences, heart-rate zones, roles, sign-in methods, devices, deletion. */
beforeEach(() => {
  window.location.hash = "";
});

const openProfile = (user: Parameters<typeof nav>[0]) => nav(user, /^Профил \S+$/);
const ERROR = "Нешто тргна наопаку. Обиди се повторно.";

describe("profile account", () => {
  it("renames, saves only real changes, and takes on the coach role", async () => {
    const { user, api } = start();
    const save = vi.spyOn(api, "savePersonal");
    await asAthlete(user);
    await openProfile(user);
    const personal = await screen.findByRole("button", { name: /^Лични податоци/ });
    await user.click(personal);
    const input = await screen.findByRole("textbox", { name: "Име за приказ" });
    // Nothing changed: nothing is sent.
    await user.click(screen.getByRole("button", { name: "Зачувај" }));
    expect(save).not.toHaveBeenCalled();
    await user.clear(input);
    await user.type(input, "Влатко П.");
    await user.click(screen.getByRole("button", { name: "Зачувај" }));
    expect(save).toHaveBeenLastCalledWith({ displayName: "Влатко П." });
    expect(await screen.findByRole("heading", { name: "Влатко П." })).toBeInTheDocument();

    const addRole = vi.spyOn(api, "addRole");
    await user.click(screen.getByRole("button", { name: /^Улоги/ }));
    await user.click(screen.getByRole("checkbox", { name: "Тренирам и спортисти" }));
    expect(addRole).toHaveBeenCalledWith("coach");
    expect(await screen.findAllByRole("link", { name: "Тренерски приказ" })).not.toHaveLength(0);
  });

  it("fills personal data from the watch, keeps own values first and clears back to the app's", async () => {
    const { user, api } = start();
    const save = vi.spyOn(api, "savePersonal");
    await asAthlete(user);
    await openProfile(user);
    await user.click(await screen.findByRole("button", { name: /^Лични податоци/ }));
    // The demo watch (Garmin) reports height and weight: shown as placeholders, marked "од Garmin".
    const weight = await screen.findByRole("textbox", { name: /^Тежина/ });
    await waitFor(() => expect(weight).toHaveAttribute("placeholder", "73.4"));
    expect(screen.getAllByText("од Garmin").length).toBeGreaterThanOrEqual(3);
    await user.type(weight, "71,5");
    await user.selectOptions(screen.getByRole("combobox", { name: /^Пол/ }), "male");
    await user.click(screen.getByRole("button", { name: "Зачувај" }));
    expect(save).toHaveBeenLastCalledWith({ sex: "male", weightKg: 71.5 });
    expect(await screen.findByText("Зачувано.")).toBeInTheDocument();
    await waitFor(() => expect(weight).toHaveValue("71.5"));
    await user.clear(weight);
    await user.click(screen.getByRole("button", { name: "Зачувај" }));
    expect(save).toHaveBeenLastCalledWith({ weightKg: null });
    await waitFor(() => expect(weight).toHaveAttribute("placeholder", "73.4"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Зачувај" })).toBeEnabled());
    // Implausible values are refused with the reason.
    const height = screen.getByRole("textbox", { name: /^Висина/ });
    await user.type(height, "20");
    await user.click(screen.getByRole("button", { name: "Зачувај" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/висина 100–250 cm/);
  });

  it("changes the password with the current one, or sets a first one", async () => {
    const { user, api } = start();
    const change = vi.spyOn(api, "changePassword");
    await asAthlete(user);
    await openProfile(user);
    const section = await screen.findByRole("button", { name: /^Лозинка/ });
    await waitFor(() => expect(rowOf(section)).toHaveTextContent("Не е поставена"));
    await user.click(section);
    expect(screen.queryByLabelText("Сегашна лозинка")).toBeNull();
    await user.type(screen.getByLabelText("Нова лозинка"), "zimsko trcanje po vodno");
    await user.type(screen.getByLabelText("Повтори ја новата лозинка"), "zimsko trcanje");
    await user.click(screen.getByRole("button", { name: "Постави лозинка" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("не се исти");
    expect(change).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Повтори ја новата лозинка"), " po vodno");
    await user.click(screen.getByRole("button", { name: "Постави лозинка" }));
    expect(change).toHaveBeenLastCalledWith({ password: "zimsko trcanje po vodno" });
    expect(await screen.findByText("Лозинката е зачувана.")).toBeInTheDocument();
    // Now there is one: changing it needs the current password.
    expect(await screen.findByLabelText("Сегашна лозинка")).toBeInTheDocument();
    await waitFor(() => expect(rowOf(section)).toHaveTextContent("Поставена"));
  });

  it("never offers to remove the last sign-in method", async () => {
    const { user } = start();
    await asAthlete(user);
    await openProfile(user);
    await user.click(await screen.findByRole("button", { name: /^Начини за најава/ }));
    // Only one method: it cannot be removed, so there is no button.
    expect(screen.queryByRole("button", { name: "Отстрани" })).toBeNull();
  });

  it("signs other devices out and deletes the account only after typing DELETE", async () => {
    const { user, api } = start();
    const now = new Date().toISOString();
    api.sessions = async () => [
      {
        id: "s-1",
        createdAt: now,
        lastUsedAt: now,
        expiresAt: now,
        userAgent: null,
        current: true,
      },
      {
        id: "s-2",
        createdAt: now,
        lastUsedAt: now,
        expiresAt: now,
        userAgent: "Firefox on Linux",
        current: false,
      },
    ];
    const revoke = vi.spyOn(api, "revokeSession");
    const revokeOthers = vi.spyOn(api, "revokeOtherSessions");
    await asAthlete(user);
    await openProfile(user);
    await user.click(await screen.findByRole("button", { name: /^Најавени уреди/ }));
    expect(await screen.findByText("Овој уред")).toBeInTheDocument();
    expect(screen.getByText(/Firefox on Linux/)).toBeInTheDocument();
    const devices = screen.getByText("Овој уред").closest(".list")!;
    await user.click(within(devices as HTMLElement).getByRole("button", { name: "Одјави се" }));
    expect(revoke).toHaveBeenCalledWith("s-2");
    await user.click(screen.getByRole("button", { name: "Одјави ги другите уреди" }));
    expect(revokeOthers).toHaveBeenCalled();

    // A failing action shows the localized error.
    api.revokeOtherSessions = () => Promise.reject(new ApiError(500, "Internal Server Error"));
    await user.click(screen.getByRole("button", { name: "Одјави ги другите уреди" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ERROR);
    expect(screen.queryByText("Internal Server Error")).toBeNull();

    const remove = screen.getByRole("button", { name: "Избриши" });
    expect(remove).toBeDisabled();
    await user.type(screen.getByLabelText("DELETE"), "delete");
    expect(remove).toBeDisabled();
    await user.clear(screen.getByLabelText("DELETE"));
    await user.type(screen.getByLabelText("DELETE"), "DELETE");
    await user.click(remove);
    expect(await screen.findByRole("heading", { name: "Добредојде" })).toBeInTheDocument();
  });
});

describe("profile preferences", () => {
  it("shows the zones from the watch on one scale, and own zones the Garmin way", async () => {
    const { user, api } = start();
    const update = vi.spyOn(api, "updateSettings");
    const saveZones = vi.spyOn(api, "saveHrZones");
    await asAthlete(user);
    await openProfile(user);
    const section = await screen.findByRole("button", { name: /^HR зони/ });
    // The demo watch (Garmin) sent its zones; five rows by physiology, with ranges.
    await waitFor(() => expect(rowOf(section)).toHaveTextContent("Од Garmin"));
    await user.click(section);
    for (const name of ["Recovery", "Aerobic base", "Tempo", "Threshold", "VO2max"])
      expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.getByText("129–144")).toBeInTheDocument();
    expect(screen.getByText("168+")).toBeInTheDocument();
    // One scale with the watch's resting and max heart rate (from Garmin, editable).
    const scale = screen.getByRole("figure", { name: /Зони на скалата на пулсот/ });
    expect(scale).toHaveAccessibleName(/Z2 129–144 bpm.*RHR 48.*max HR 186/);
    expect(screen.getByLabelText("max HR (bpm)")).toHaveAttribute("placeholder", "186");
    expect(screen.getByLabelText("RHR (bpm)")).toHaveAttribute("placeholder", "48");
    // Always one app.
    await user.selectOptions(screen.getByRole("combobox", { name: "Апликација" }), "polar");
    expect(update).toHaveBeenLastCalledWith({ hrZones: { mode: "vendor", vendor: "polar" } });
    expect(await screen.findByText(/Избраната апликација нема испратено зони/)).toBeInTheDocument();

    // Own zones: % of max HR (Garmin's default), then % of heart-rate reserve.
    await waitFor(() => expect(screen.getByRole("button", { name: "Свои" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Свои" }));
    expect(update).toHaveBeenLastCalledWith({ hrZones: { mode: "manual" } });
    await user.click(await screen.findByRole("button", { name: "% max HR" }));
    await user.click(screen.getByRole("button", { name: "Garmin стандард" }));
    expect(screen.getByLabelText("Почеток на зона 2 (% max HR)")).toHaveValue("60");
    expect(screen.getByText("112 bpm")).toBeInTheDocument(); // 60 % of 186
    await user.click(screen.getByRole("button", { name: "% HRR" }));
    const z3 = screen.getByLabelText("Почеток на зона 3 (% HRR)");
    // Switching the basis keeps the same zones, shown in the new unit.
    expect(screen.getByLabelText("Почеток на зона 2 (% HRR)")).toHaveValue("46");
    await user.clear(z3);
    await user.type(z3, "40");
    await user.click(screen.getByRole("button", { name: "Зачувај зони" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/растат/);
    await user.click(screen.getByRole("button", { name: "Garmin стандард" }));
    await user.click(screen.getByRole("button", { name: "Зачувај зони" }));
    // 48 + 60 % × (186 − 48) = 131 …
    expect(saveZones).toHaveBeenLastCalledWith([131, 145, 158, 172], {
      basis: "hrr",
      values: [60, 70, 80, 90],
    });
    expect(await screen.findByText("Зоните се зачувани и важат од денес.")).toBeInTheDocument();
    await waitFor(() => expect(rowOf(section)).toHaveTextContent("Рачно · % HRR"));

    // %LTHR needs a threshold heart rate first.
    await user.click(screen.getByRole("button", { name: "% LTHR" }));
    expect(screen.getByRole("status")).toHaveTextContent("Внеси LTHR");
    const lthr = screen.getByLabelText("LTHR (bpm)");
    update.mockClear();
    await user.type(lthr, "300");
    await user.tab();
    expect(update).not.toHaveBeenCalled();
    await user.clear(lthr);
    await user.type(lthr, "170");
    await user.tab();
    expect(update).toHaveBeenLastCalledWith({ lthr: 170 });
  });

  it("switches the color scheme at once and saves it with the settings", async () => {
    const { user, api } = start();
    const update = vi.spyOn(api, "updateSettings");
    await asAthlete(user);
    await openProfile(user);
    const section = await screen.findByRole("button", { name: /^Изглед и јазик/ });
    await user.click(section);
    const group = screen.getByRole("group", { name: "Шема на бои" });
    expect(within(group).getByRole("radio", { name: /^Авто/ })).toBeChecked();
    await user.click(within(group).getByRole("radio", { name: /^Сонце/ }));
    expect(document.documentElement.dataset.theme).toBe("sun");
    expect(update).toHaveBeenLastCalledWith({ appearance: "sun" });
    await waitFor(() => expect(rowOf(section)).toHaveTextContent(/^.*Сонце · MK/));
    await user.click(within(group).getByRole("radio", { name: /^Темна/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("turns the morning email on at a chosen time and sets the sleep need", async () => {
    const { user, api } = start();
    const update = vi.spyOn(api, "updateSettings");
    await asAthlete(user);
    await openProfile(user);
    const section = await screen.findByRole("button", { name: /^Известувања/ });
    expect(rowOf(section)).toHaveTextContent("Е-пошта исклучена");
    await user.click(section);
    await user.click(screen.getByRole("checkbox", { name: "Утрински брифинг по е-пошта" }));
    expect(update).toHaveBeenLastCalledWith({ briefingReminder: { enabled: true, time: "07:00" } });
    await waitFor(() => expect(rowOf(section)).toHaveTextContent("Е-пошта во 07:00"));
    const time = screen.getByLabelText("Време");
    await waitFor(() => expect(time).toBeEnabled());
    await user.clear(time);
    await user.type(time, "06:15");
    await user.tab();
    expect(update).toHaveBeenLastCalledWith({ briefingReminder: { enabled: true, time: "06:15" } });
    const need = screen.getByLabelText("Потреба од сон (часови)");
    await user.clear(need);
    await user.type(need, "3");
    await user.tab();
    expect(update).not.toHaveBeenCalledWith({ sleepNeedMinutes: 180 });
    await user.clear(need);
    await user.type(need, "7.5");
    await user.tab();
    expect(update).toHaveBeenLastCalledWith({ sleepNeedMinutes: 450 });
  });

  it("changes the time zone and moves data sources both ways", async () => {
    const { user, api } = start();
    const update = vi.spyOn(api, "updateSettings");
    await asAthlete(user);
    await openProfile(user);
    await user.click(await screen.findByRole("button", { name: /^Изглед и јазик/ }));
    await user.selectOptions(screen.getByLabelText("Временска зона"), "Europe/Berlin");
    expect(update).toHaveBeenLastCalledWith({ timeZone: "Europe/Berlin" });
    const sources = screen.getByRole("button", { name: /^Интеграции/ });
    await user.click(sources);
    const first = /Главен: (\S+)/.exec(rowOf(sources).textContent ?? "")![1]!;
    const down = screen.getByRole("button", { name: `Надолу: ${first}` });
    await waitFor(() => expect(down).toBeEnabled()); // the time zone is still saving
    await user.click(down);
    await waitFor(() => expect(rowOf(sources).textContent).not.toContain(`Главен: ${first}`));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: `Нагоре: ${first}` })).toBeEnabled(),
    );
  });
});

describe("coach-tab format settings", () => {
  it("rolls the units back and explains when saving fails", async () => {
    const { user, api } = start();
    await asAthlete(user);
    await nav(user, "Тренер");
    await user.click(await screen.findByRole("button", { name: /Поставки/ }));
    const dialog = await screen.findByRole("dialog", { name: "Поставки за соработката" });
    api.updateSettings = () => Promise.reject(new Error("offline"));
    const us = within(dialog).getByRole("button", { name: "US (mi, °F)" });
    await user.click(us);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(ERROR);
    expect(us).toHaveAttribute("aria-pressed", "false");
  });
});
