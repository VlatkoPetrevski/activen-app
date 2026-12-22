import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as AvatarModule from "../../src/lib/avatar.js";
import { asAthlete, nav, start } from "../support/app.js";

/** Profile › photo: choose, frame in the circle, save; shown in the header; removed again. */
vi.mock("../../src/lib/avatar.js", async (importOriginal) => {
  const real = await importOriginal<typeof AvatarModule>();
  return {
    ...real,
    loadPicture: vi.fn(async (file: Blob) => {
      if (!file.type.startsWith("image/")) throw new Error("not_image");
      return { width: 800, height: 600 } as ImageBitmap;
    }),
    renderAvatar: vi.fn(async () => new Blob(["webp"], { type: "image/webp" })),
  };
});

const original = URL.createObjectURL;
beforeEach(() => {
  window.location.hash = "";
  URL.createObjectURL = vi.fn(() => "blob:me");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = original;
});

describe("profile photo", () => {
  it("frames, saves, shows and removes the photo", async () => {
    const { user, api } = start();
    const upload = vi.spyOn(api, "uploadAvatar");
    const avatar = await import("../../src/lib/avatar.js");
    await asAthlete(user);
    await nav(user, /^Профил \S+$/);
    await screen.findByRole("button", { name: "Додај слика" });
    const input = document.querySelector<HTMLInputElement>(".profile-photo input[type=file]")!;

    // Not a picture: explained, nothing opens.
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("не може да се отвори како слика");

    await user.click(screen.getByRole("button", { name: "Додај слика" }));
    fireEvent.change(input, {
      target: { files: [new File(["x"], "me.jpg", { type: "image/jpeg" })] },
    });
    const dialog = await screen.findByRole("dialog", { name: "Слика на профилот" });
    const preview = screen.getByRole("img", { name: /Изглед на сликата/ });
    preview.focus();
    await user.keyboard("{ArrowLeft}{ArrowDown}");
    fireEvent.pointerDown(preview, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(preview, { clientX: 40, clientY: 30, pointerId: 1 });
    fireEvent.pointerUp(preview, { pointerId: 1 });
    fireEvent.change(screen.getByRole("slider", { name: "Зум" }), { target: { value: "2" } });
    await user.click(screen.getByRole("button", { name: "Зачувај слика" }));
    expect(await screen.findByText("Сликата е зачувана.")).toBeInTheDocument();
    expect(upload).toHaveBeenCalledTimes(1);
    const crop = vi.mocked(avatar.renderAvatar).mock.calls[0]![1];
    expect(crop.zoom).toBe(2);
    expect(dialog).not.toHaveAttribute("open");
    await waitFor(() =>
      expect(document.querySelector(".profile-photo img.avatar")).toHaveAttribute("src", "blob:me"),
    );

    // Cancel leaves the photo as it was.
    fireEvent.change(input, {
      target: { files: [new File(["x"], "b.jpg", { type: "image/jpeg" })] },
    });
    await screen.findByRole("dialog", { name: "Слика на профилот" });
    await user.click(screen.getByRole("button", { name: "Откажи" }));
    expect(upload).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Отстрани слика" }));
    expect(await screen.findByText("Сликата е отстранета.")).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector(".profile-photo img.avatar")).toBeNull());
  });

  it("explains when the photo could not be saved", async () => {
    const { user, api } = start();
    vi.spyOn(api, "uploadAvatar").mockRejectedValue(new Error("422"));
    await asAthlete(user);
    await nav(user, /^Профил \S+$/);
    await screen.findByRole("button", { name: "Додај слика" });
    const input = document.querySelector<HTMLInputElement>(".profile-photo input[type=file]")!;
    fireEvent.change(input, {
      target: { files: [new File(["x"], "me.jpg", { type: "image/jpeg" })] },
    });
    await user.click(await screen.findByRole("button", { name: "Зачувај слика" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Сликата не се зачува");
  });
});
