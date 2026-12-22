import { DEFAULT_ATHLETE_SETTINGS } from "@activen/domain";
import { describe, expect, it } from "vitest";
import { ValidationError } from "../src/errors.js";
import { createUser, useDatabase } from "./helpers.js";

const { repos } = useDatabase();

describe("profiles", () => {
  it("is empty until saved, saves partially, trims and rounds, clears with null", async () => {
    const u = await createUser(repos());
    expect(await repos().profiles.get(u.id)).toEqual({
      givenName: null,
      familyName: null,
      sex: null,
      heightCm: null,
      weightKg: null,
      avatarKey: null,
    });
    await repos().profiles.save(u.id, { givenName: "  Ана ", heightCm: 171.26 });
    const saved = await repos().profiles.save(u.id, { familyName: "Петрова", weightKg: 61.04 });
    expect(saved).toEqual({
      givenName: "Ана",
      familyName: "Петрова",
      sex: null,
      heightCm: 171.3,
      weightKg: 61,
    });
    expect((await repos().profiles.save(u.id, { heightCm: null })).heightCm).toBeNull();
    expect((await repos().profiles.save(u.id, { givenName: "   " })).givenName).toBeNull();
  });

  it("rejects implausible values", async () => {
    const u = await createUser(repos());
    await expect(repos().profiles.save(u.id, { heightCm: 20 })).rejects.toThrow(ValidationError);
    await expect(repos().profiles.save(u.id, { weightKg: 400 })).rejects.toThrow(ValidationError);
  });

  it("keeps the avatar key apart and returns the previous one", async () => {
    const u = await createUser(repos());
    expect(await repos().profiles.setAvatar(u.id, `${u.id}/${"a".repeat(64)}.web`)).toBeNull();
    await repos().profiles.save(u.id, { sex: "female" });
    expect(await repos().profiles.setAvatar(u.id, null)).toBe(`${u.id}/${"a".repeat(64)}.web`);
    expect((await repos().profiles.get(u.id)).sex).toBe("female");
  });

  it("stores vendor profiles per app, dropping implausible values", async () => {
    const u = await createUser(repos());
    const polar = {
      vendor: "polar" as const,
      givenName: "Ana",
      familyName: "",
      birthDate: "1990-04-02",
      sex: "female" as const,
      heightCm: 170,
      weightKg: 0,
      maxHeartRate: 191,
      restingHeartRate: 600,
    };
    await repos().profiles.saveVendorProfile(u.id, polar);
    await repos().profiles.saveVendorProfile(u.id, { ...polar, heightCm: 171 });
    expect(await repos().profiles.vendorProfiles(u.id)).toEqual([
      { ...polar, familyName: null, heightCm: 171, weightKg: null, restingHeartRate: null },
    ]);
    await repos().profiles.deleteVendorProfile(u.id, "polar");
    expect(await repos().profiles.vendorProfiles(u.id)).toEqual([]);
  });

  it("rejects resting HR and LTHR out of range in settings", async () => {
    const u = await createUser(repos());
    const base = { ...DEFAULT_ATHLETE_SETTINGS };
    await expect(repos().settings.save(u.id, { ...base, restingHeartRate: 10 })).rejects.toThrow(
      ValidationError,
    );
    await expect(repos().settings.save(u.id, { ...base, lthr: 250 })).rejects.toThrow(
      ValidationError,
    );
  });
});
