/** Side of the stored profile photo in pixels (shown at up to 96 CSS px on 2–3× screens). */
export const AVATAR_SIDE = 256;

/** Where the square crop sits in the picture: zoom ≥ 1 and the center offset, −1…1 each way. */
export interface Crop {
  zoom: number;
  x: number;
  y: number;
}

export const CENTER: Crop = { zoom: 1, x: 0, y: 0 };

/**
 * The source rectangle for a square crop of a w×h picture: the largest square at zoom 1, smaller
 * as the zoom grows, moved by x/y within what the picture allows.
 */
export function cropRect(w: number, h: number, crop: Crop) {
  const side = Math.min(w, h) / Math.max(1, crop.zoom);
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const sx = ((w - side) / 2) * (1 + clamp(crop.x));
  const sy = ((h - side) / 2) * (1 + clamp(crop.y));
  return { sx, sy, side };
}

/** Opens a picture the person chose; EXIF orientation is applied by the browser. */
export async function loadPicture(file: Blob): Promise<ImageBitmap> {
  if (!file.type.startsWith("image/")) throw new Error("not_image");
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

/**
 * The cropped square drawn again at 256 px and saved as WebP. Re-drawing drops everything but
 * the pixels (camera, GPS and other metadata never leave the device); the server checks again.
 */
export async function renderAvatar(picture: ImageBitmap, crop: Crop): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIDE;
  canvas.height = AVATAR_SIDE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no_canvas");
  const { sx, sy, side } = cropRect(picture.width, picture.height, crop);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(picture, sx, sy, side, side, 0, 0, AVATAR_SIDE, AVATAR_SIDE);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.86),
  );
  // Very old browsers answer PNG instead of WebP; the server only accepts WebP.
  if (!blob || blob.type !== "image/webp") throw new Error("no_webp");
  return blob;
}
