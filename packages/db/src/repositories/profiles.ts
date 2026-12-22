import {
  personalProblems,
  type PersonalProfile,
  type Vendor,
  type VendorProfile,
} from "@activen/domain";
import { eq, sql } from "drizzle-orm";
import type { Db } from "../client.js";
import { ValidationError } from "../errors.js";
import { userProfiles, vendorProfiles } from "../schema.js";

const EMPTY: PersonalProfile = {
  givenName: null,
  familyName: null,
  sex: null,
  heightCm: null,
  weightKg: null,
};

const oneDecimal = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);

/** Personal data, the profile photo key, and what connected apps report about the athlete. */
export class ProfilesRepository {
  constructor(private readonly db: Db) {}

  async get(userId: string): Promise<PersonalProfile & { avatarKey: string | null }> {
    const [row] = await this.db.select().from(userProfiles).where(eq(userProfiles.userId, userId));
    if (!row) return { ...EMPTY, avatarKey: null };
    return {
      givenName: row.givenName,
      familyName: row.familyName,
      sex: row.sex,
      heightCm: oneDecimal(row.heightCm),
      weightKg: oneDecimal(row.weightKg),
      avatarKey: row.avatarKey,
    };
  }

  /** Partial update; `null` clears a field (the vendor value then shows again). */
  async save(userId: string, patch: Partial<PersonalProfile>): Promise<PersonalProfile> {
    const clean: Partial<PersonalProfile> = { ...patch };
    for (const k of ["givenName", "familyName"] as const) {
      const v = clean[k];
      if (typeof v === "string") clean[k] = v.trim() || null;
    }
    for (const k of ["heightCm", "weightKg"] as const) {
      const v = clean[k];
      if (typeof v === "number") clean[k] = oneDecimal(v);
    }
    const problems = personalProblems(clean);
    if (problems.length > 0) throw new ValidationError(`Invalid ${problems.join(", ")}`);
    await this.db
      .insert(userProfiles)
      .values({ userId, ...clean })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: { ...clean, updatedAt: sql`now()` },
      });
    const { avatarKey: _ignored, ...profile } = await this.get(userId);
    return profile;
  }

  /** Sets (or clears) the photo; returns the previous key so its file can be deleted. */
  async setAvatar(userId: string, key: string | null): Promise<string | null> {
    const before = (await this.get(userId)).avatarKey;
    await this.db
      .insert(userProfiles)
      .values({ userId, avatarKey: key })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: { avatarKey: key, updatedAt: sql`now()` },
      });
    return before;
  }

  async vendorProfiles(userId: string): Promise<VendorProfile[]> {
    const rows = await this.db
      .select()
      .from(vendorProfiles)
      .where(eq(vendorProfiles.userId, userId));
    return rows
      .filter((r): r is typeof r & { vendor: Exclude<Vendor, "manual"> } => r.vendor !== "manual")
      .map((r) => ({
        vendor: r.vendor,
        givenName: r.givenName,
        familyName: r.familyName,
        birthDate: r.birthDate,
        sex: r.sex,
        heightCm: oneDecimal(r.heightCm),
        weightKg: oneDecimal(r.weightKg),
        maxHeartRate: r.maxHeartRate,
        restingHeartRate: r.restingHeartRate,
      }));
  }

  /**
   * Stores what an app reports. Implausible values are dropped (a 0 kg weight is "unknown"),
   * so vendor data can never fail a sync.
   */
  async saveVendorProfile(userId: string, p: VendorProfile): Promise<void> {
    const within = (v: number | null, lo: number, hi: number) =>
      v !== null && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
    const text = (v: string | null) => (v && v.trim() ? v.trim().slice(0, 60) : null);
    const values = {
      givenName: text(p.givenName),
      familyName: text(p.familyName),
      birthDate:
        p.birthDate && personalProblems({ birthDate: p.birthDate }).length === 0
          ? p.birthDate
          : null,
      sex: p.sex,
      heightCm: within(p.heightCm, 100, 250),
      weightKg: within(p.weightKg, 30, 250),
      maxHeartRate: within(p.maxHeartRate, 100, 250),
      restingHeartRate: within(p.restingHeartRate, 25, 120),
    };
    await this.db
      .insert(vendorProfiles)
      .values({ userId, vendor: p.vendor, ...values })
      .onConflictDoUpdate({
        target: [vendorProfiles.userId, vendorProfiles.vendor],
        set: { ...values, fetchedAt: sql`now()` },
      });
  }

  async deleteVendorProfile(userId: string, vendor: Vendor): Promise<void> {
    await this.db
      .delete(vendorProfiles)
      .where(sql`${vendorProfiles.userId} = ${userId} and ${vendorProfiles.vendor} = ${vendor}`);
  }
}
