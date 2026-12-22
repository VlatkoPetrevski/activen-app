import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPicture, renderAvatar } from "../src/lib/avatar.js";

afterEach(() => vi.restoreAllMocks());

function fakeCanvas(type: string | null) {
  const ctx = { drawImage: vi.fn(), imageSmoothingQuality: "low" };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    toBlob: (cb: (b: Blob | null) => void) => cb(type ? new Blob(["x"], { type }) : null),
  };
  const real = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) =>
    tag === "canvas" ? (canvas as unknown as HTMLCanvasElement) : real(tag),
  );
  return { ctx, canvas };
}

describe("profile photo", () => {
  it("draws the cropped square at 256 px and saves WebP", async () => {
    const { ctx, canvas } = fakeCanvas("image/webp");
    const picture = { width: 400, height: 300 } as ImageBitmap;
    const blob = await renderAvatar(picture, { zoom: 1, x: 0, y: 0 });
    expect(blob.type).toBe("image/webp");
    expect(canvas.width).toBe(256);
    expect(ctx.drawImage).toHaveBeenCalledWith(picture, 50, 0, 300, 300, 0, 0, 256, 256);
  });
  it("refuses browsers that cannot make WebP", async () => {
    fakeCanvas("image/png");
    await expect(
      renderAvatar({ width: 10, height: 10 } as ImageBitmap, { zoom: 1, x: 0, y: 0 }),
    ).rejects.toThrow("no_webp");
  });
  it("opens only pictures, with the camera's orientation applied", async () => {
    const open = vi.fn(async () => ({ width: 1, height: 1 }) as ImageBitmap);
    vi.stubGlobal("createImageBitmap", open);
    await loadPicture(new Blob(["x"], { type: "image/jpeg" }));
    expect(open).toHaveBeenCalledWith(expect.any(Blob), { imageOrientation: "from-image" });
    await expect(loadPicture(new Blob(["x"], { type: "text/plain" }))).rejects.toThrow("not_image");
  });
});
