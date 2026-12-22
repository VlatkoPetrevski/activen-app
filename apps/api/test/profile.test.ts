import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanWebp, InvalidImageError } from "../src/me/webp.js";
import { signIn, startHarness, type Harness } from "./harness.js";

/** Profile › personal data (own values over vendor ones), photo, password change. */
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(() => h.close());

/** A minimal lossless WebP: RIFF header, VP8L chunk with a 2×3 canvas, plus an EXIF chunk. */
function webp(extra: { id: string; data: number[] }[] = [], w = 2, hgt = 3): Buffer {
  const bits = (w - 1) | ((hgt - 1) << 14);
  const vp8l = [
    0x2f,
    bits & 0xff,
    (bits >> 8) & 0xff,
    (bits >> 16) & 0xff,
    (bits >> 24) & 0xff,
    0,
    0,
  ];
  const chunks = [{ id: "VP8L", data: vp8l }, ...extra];
  const parts: number[] = [];
  for (const c of chunks) {
    parts.push(...Buffer.from(c.id, "ascii"));
    const len = Buffer.alloc(4);
    len.writeUInt32LE(c.data.length);
    parts.push(...len, ...c.data);
    if (c.data.length % 2) parts.push(0);
  }
  const head = Buffer.alloc(12);
  head.write("RIFF", 0, "ascii");
  head.writeUInt32LE(4 + parts.length, 4);
  head.write("WEBP", 8, "ascii");
  return Buffer.concat([head, Buffer.from(parts)]);
}

describe("cleanWebp", () => {
  it("drops metadata chunks and keeps the image", () => {
    const gps = [...Buffer.from("GPS 41.99N 21.43E")];
    const out = cleanWebp(
      webp([
        { id: "EXIF", data: gps },
        { id: "XMP ", data: [1, 2] },
      ]),
    );
    const text = Buffer.from(out).toString("latin1");
    expect(text).toContain("VP8L");
    expect(text).not.toContain("EXIF");
    expect(text).not.toContain("GPS");
    expect(text).not.toContain("XMP");
    expect(Buffer.from(out).readUInt32LE(4)).toBe(out.length - 8);
  });
  it("refuses non-WebP, animated and oversized images", () => {
    expect(() => cleanWebp(Buffer.from("\x89PNG\r\n\x1a\n0000000000000"))).toThrow(
      InvalidImageError,
    );
    expect(() => cleanWebp(webp([{ id: "ANIM", data: [0, 0, 0, 0, 0, 0] }]))).toThrow(
      InvalidImageError,
    );
    expect(() => cleanWebp(webp([], 2000, 10))).toThrow(InvalidImageError);
  });
});

describe("profile", () => {
  it("fills gaps from a connected app and lets own values win", async () => {
    const a = await signIn(h);
    await h.repos.profiles.saveVendorProfile(a.id, {
      vendor: "polar",
      givenName: "Vlatko",
      familyName: "P",
      birthDate: "1985-05-05",
      sex: "male",
      heightCm: 182,
      weightKg: 78.4,
      maxHeartRate: null,
      restingHeartRate: null,
    });
    const before = await h.http().get("/v1/me/profile").set(a.auth).expect(200);
    expect(before.body).toMatchObject({
      givenName: { value: "Vlatko", source: "polar" },
      heightCm: { value: 182, source: "polar" },
      birthDate: { value: "1985-05-05", source: "polar" },
      avatar: null,
      hasPassword: false,
    });
    const after = await h
      .http()
      .patch("/v1/me/profile")
      .set(a.auth)
      .send({ weightKg: 76.5, birthDate: "1985-05-06", displayName: "Влатко" })
      .expect(200);
    expect(after.body.weightKg).toEqual({ value: 76.5, source: "own" });
    expect(after.body.birthDate).toEqual({ value: "1985-05-06", source: "own" });
    const me = await h.http().get("/v1/me").set(a.auth).expect(200);
    expect(me.body.user.displayName).toBe("Влатко");
    const cleared = await h
      .http()
      .patch("/v1/me/profile")
      .set(a.auth)
      .send({ weightKg: null })
      .expect(200);
    expect(cleared.body.weightKg).toEqual({ value: 78.4, source: "polar" });
  });

  it("refuses implausible data and unknown fields", async () => {
    const a = await signIn(h);
    await h.http().patch("/v1/me/profile").set(a.auth).send({ heightCm: 20 }).expect(422);
    await h.http().patch("/v1/me/profile").set(a.auth).send({ shoe: 44 }).expect(422);
  });

  it("stores the photo without metadata, serves it, replaces and removes it", async () => {
    const a = await signIn(h);
    await h.http().get("/v1/me/avatar").set(a.auth).expect(404);
    const exif = { id: "EXIF", data: [...Buffer.from("camera")] };
    const res = await h
      .http()
      .put("/v1/me/avatar")
      .set(a.auth)
      .attach("photo", webp([exif]), { filename: "me.webp", contentType: "image/webp" })
      .expect(200);
    expect(res.body.avatar).toMatch(/^[0-9a-f]{16}$/);
    const img = await h
      .http()
      .get("/v1/me/avatar")
      .set(a.auth)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(img.headers["content-type"]).toBe("image/webp");
    expect((img.body as Buffer).toString("latin1")).not.toContain("camera");
    const first = (await h.repos.profiles.get(a.id)).avatarKey;
    await h
      .http()
      .put("/v1/me/avatar")
      .set(a.auth)
      .attach("photo", webp([], 4, 4), { filename: "me.webp" })
      .expect(200);
    expect(await h.files.get(first ?? "")).toBeNull(); // the old file is gone
    const removed = await h.http().delete("/v1/me/avatar").set(a.auth).expect(200);
    expect(removed.body.avatar).toBeNull();
    await h
      .http()
      .put("/v1/me/avatar")
      .set(a.auth)
      .attach("photo", Buffer.from("GIF89a-not-webp-at-all"), { filename: "x.gif" })
      .expect(422);
  });
});

describe("password change", () => {
  const NEW = "zimsko trcanje po vodno";
  it("sets a first password after a recent sign-in, then needs the current one", async () => {
    const a = await signIn(h);
    await h.http().post("/v1/me/password").set(a.auth).send({ password: NEW }).expect(204);
    expect((await h.http().get("/v1/me/profile").set(a.auth)).body.hasPassword).toBe(true);
    await h
      .http()
      .post("/v1/me/password")
      .set(a.auth)
      .send({ password: `${NEW}!` })
      .expect(401);
    await h
      .http()
      .post("/v1/me/password")
      .set(a.auth)
      .send({ current: "wrong one entirely", password: `${NEW}!` })
      .expect(401);
    await h
      .http()
      .post("/v1/me/password")
      .set(a.auth)
      .send({ current: NEW, password: "password" })
      .expect(422);
    await h
      .http()
      .post("/v1/me/password")
      .set(a.auth)
      .send({ current: NEW, password: `${NEW}!` })
      .expect(204);
    await h
      .http()
      .post("/v1/auth/password")
      .send({ email: a.email, password: `${NEW}!`, client: "native" })
      .expect(200);
  });

  it("signs out the other devices but keeps this one", async () => {
    const a = await signIn(h);
    const other = await signIn(h, a.email);
    await h.http().post("/v1/me/password").set(a.auth).send({ password: NEW }).expect(204);
    await h.http().get("/v1/me").set(a.auth).expect(200);
    await h.http().get("/v1/me").set(other.auth).expect(401);
  });
});
