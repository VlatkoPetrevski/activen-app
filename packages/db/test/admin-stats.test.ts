import { adminOverview } from "@activen/contracts";
import { describe, expect, it } from "vitest";
import { seedDemoData } from "../src/demo-seed.js";
import { createUser, useDatabase } from "./helpers.js";

const { database, repos } = useDatabase();

const zone = (userId: string, timeZone: string, locale: string | null = "mk") =>
  database().pool.query(
    `insert into athlete_settings (user_id, time_zone, locale, source_priority)
     values ($1, $2, $3, '{garmin}')
     on conflict (user_id) do update set time_zone = $2, locale = $3`,
    [userId, timeZone, locale],
  );

describe("admin statistics", () => {
  it("counts users, roles, regions, coaching and activity without listing people", async () => {
    // Accounts are created now, so the statistics are read now too.
    const now = new Date(Date.now() + 60_000);
    const today = now.toISOString().slice(0, 10);
    const monday = new Date(now);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const athletes = [];
    for (const [i, tz] of [
      "Europe/Skopje",
      "Europe/Skopje",
      "Europe/Skopje",
      "Europe/Belgrade",
      "America/Chicago",
    ].entries()) {
      const u = await createUser(repos(), `Спортист ${i}`);
      await zone(u.id, tz, i === 4 ? "en" : "mk");
      athletes.push(u);
    }
    const coach = await createUser(repos(), "Тренерка", ["coach"]);
    await zone(coach.id, "Europe/Skopje");
    for (const a of athletes.slice(0, 3)) {
      const link = await repos().coaching.invite(coach.id, a.id);
      await repos().coaching.accept(link.id, a.id, ["activities"]);
    }
    await repos().coaching.invite(coach.id, athletes[3]!.id);
    const seeded = await seedDemoData(repos(), athletes[0]!.id, { today });

    const raw = await repos().adminStats.read(now);
    expect(raw.totals).toMatchObject({ users: 6, athletes: 5, coaches: 1, admins: 0 });
    expect(raw.totals.newUsers7).toBe(6);
    // Only the athlete with synced, rated and planned sessions did something (no sign-ins here).
    expect(raw.totals.active30).toBe(1);
    expect(raw.weeks).toHaveLength(12);
    expect(raw.weeks.at(-1)!.weekStart).toBe(monday.toISOString().slice(0, 10));
    expect(raw.weeks.reduce((s, w) => s + w.activities, 0)).toBeGreaterThan(10);
    expect(raw.activities.total).toBe(seeded.activities);
    expect(raw.activities.rated30).toBeGreaterThan(0);
    expect(raw.coaching).toMatchObject({ activeLinks: 3, pendingInvites: 1, athletesWithCoach: 3 });
    expect(raw.coaching.plannedSessions30).toBeGreaterThan(0);
    expect(raw.teamSizes).toEqual([{ athletes: 3, coaches: 1 }]);
    expect(raw.topCoaches).toEqual([{ name: "Тренерка", athletes: 3 }]);
    expect(raw.providers).toEqual([{ provider: "google", users: 6 }]);

    const dto = adminOverview(raw);
    // Skopje has 4 people; Belgrade and Chicago (one each) fold into "other".
    expect(dto.regions.map((r) => [r.country, r.users])).toEqual([
      ["MK", 4],
      [null, 2],
    ]);
    expect(dto.continents).toEqual([
      { continent: "europe", users: 5 },
      { continent: "americas", users: 1 },
    ]);
    expect(dto.locales).toEqual([
      { locale: "mk", users: 5 },
      { locale: "en", users: 1 },
    ]);
    expect(dto.coaching).toMatchObject({
      coaches: 1,
      activeCoaches: 1,
      averageAthletesPerCoach: 3,
    });
    expect(dto.coaching.distribution.find((d) => d.bucket === "2-5")?.coaches).toBe(1);
    expect(dto.activities.byGroup30[0]?.group).toBe("running");
    // One cohort (this month), too young for retention.
    expect(dto.cohorts).toEqual([
      { month: `${today.slice(0, 7)}-01`, size: 6, retained: [null, null, null] },
    ]);
  });

  it("makes exactly the configured emails admins", async () => {
    const a = await createUser(repos(), "Админ");
    const b = await createUser(repos(), "Друг");
    expect(await repos().adminStats.syncAdmins([` ${a.email!.toUpperCase()} `])).toBe(1);
    expect(await repos().users.roles(a.id)).toContain("admin");
    expect(await repos().users.roles(b.id)).not.toContain("admin");
    // Removed from the list: no longer an admin.
    expect(await repos().adminStats.syncAdmins([b.email!])).toBe(1);
    expect(await repos().users.roles(a.id)).not.toContain("admin");
    expect(await repos().users.roles(b.id)).toContain("admin");
    expect(await repos().adminStats.syncAdmins([])).toBe(0);
  });

  it("works on an empty platform", async () => {
    const raw = await repos().adminStats.read(new Date("2026-11-19T12:00:00Z"));
    expect(raw.totals.users).toBe(0);
    const dto = adminOverview(raw);
    expect(dto.regions).toEqual([]);
    expect(dto.coaching.averageAthletesPerCoach).toBeNull();
    expect(dto.activities.rated30).toBeNull();
  });
});
