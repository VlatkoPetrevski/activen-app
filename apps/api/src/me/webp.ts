/**
 * Profile photos arrive as small WebP files (the browser crops and re-encodes them). Before one
 * is stored, its container is checked and rebuilt with only the image chunks: EXIF (camera, GPS),
 * XMP and ICC metadata are dropped, animations are refused. Pixels are never decoded here.
 */

export const MAX_AVATAR_BYTES = 300 * 1024;
export const MAX_AVATAR_SIDE = 1024;

export class InvalidImageError extends Error {
  constructor(reason: string) {
    super(`Invalid profile photo: ${reason}`);
    this.name = "InvalidImageError";
  }
}

const ascii = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));
const u32 = (b: Uint8Array, at: number) =>
  ((b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) | ((b[at + 2] ?? 0) << 16) | ((b[at + 3] ?? 0) << 24)) >>>
  0;
const u24 = (b: Uint8Array, at: number) =>
  (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) | ((b[at + 2] ?? 0) << 16);

/** Width and height of a still WebP image from its VP8X, VP8 or VP8L header. */
function dimensions(chunks: { id: string; data: Uint8Array }[]): { w: number; h: number } {
  const vp8x = chunks.find((c) => c.id === "VP8X");
  if (vp8x && vp8x.data.length >= 10) return { w: u24(vp8x.data, 4) + 1, h: u24(vp8x.data, 7) + 1 };
  const lossy = chunks.find((c) => c.id === "VP8 ");
  if (lossy && lossy.data.length >= 10) {
    const d = lossy.data;
    if (d[3] !== 0x9d || d[4] !== 0x01 || d[5] !== 0x2a) throw new InvalidImageError("bad VP8");
    return {
      w: ((d[6] ?? 0) | ((d[7] ?? 0) << 8)) & 0x3fff,
      h: ((d[8] ?? 0) | ((d[9] ?? 0) << 8)) & 0x3fff,
    };
  }
  const lossless = chunks.find((c) => c.id === "VP8L");
  if (lossless && lossless.data.length >= 5) {
    const d = lossless.data;
    if (d[0] !== 0x2f) throw new InvalidImageError("bad VP8L");
    const bits = u32(d, 1);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new InvalidImageError("no image data");
}

/** The WebP rebuilt without metadata; throws InvalidImageError for anything else. */
export function cleanWebp(input: Uint8Array): Uint8Array {
  if (input.length > MAX_AVATAR_BYTES) throw new InvalidImageError("too large");
  if (input.length < 20 || ascii(input, 0) !== "RIFF" || ascii(input, 8) !== "WEBP")
    throw new InvalidImageError("not a WebP image");
  const end = Math.min(input.length, 8 + u32(input, 4));
  const chunks: { id: string; data: Uint8Array }[] = [];
  for (let at = 12; at + 8 <= end;) {
    const id = ascii(input, at);
    const size = u32(input, at + 4);
    if (at + 8 + size > end) throw new InvalidImageError("truncated chunk");
    chunks.push({ id, data: input.slice(at + 8, at + 8 + size) });
    at += 8 + size + (size % 2);
  }
  if (chunks.some((c) => c.id === "ANIM" || c.id === "ANMF"))
    throw new InvalidImageError("animated");
  const { w, h } = dimensions(chunks);
  if (w < 1 || h < 1 || w > MAX_AVATAR_SIDE || h > MAX_AVATAR_SIDE)
    throw new InvalidImageError("dimensions");

  const kept = chunks
    .filter((c) => ["VP8X", "VP8 ", "VP8L", "ALPH"].includes(c.id))
    .map((c) => {
      if (c.id !== "VP8X") return c;
      const data = c.data.slice();
      data[0] = (data[0] ?? 0) & 0x10; // keep only the alpha flag: no ICC, EXIF, XMP, animation
      return { ...c, data };
    });
  const body = kept.reduce((n, c) => n + 8 + c.data.length + (c.data.length % 2), 4);
  const out = new Uint8Array(8 + body);
  const view = new DataView(out.buffer);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  view.setUint32(4, body, true);
  out.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  let at = 12;
  for (const c of kept) {
    for (let i = 0; i < 4; i++) out[at + i] = c.id.charCodeAt(i);
    view.setUint32(at + 4, c.data.length, true);
    out.set(c.data, at + 8);
    at += 8 + c.data.length + (c.data.length % 2);
  }
  return out;
}
