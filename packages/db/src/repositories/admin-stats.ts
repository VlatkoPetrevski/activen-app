import type { AdminRawStats } from "@activen/contracts";
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "../client.js";

/**
 * Platform statistics for the operators' dashboard: counts only, read with a handful of
 * aggregate queries (no personal data leaves the database except coach display names in the
 * top-coaches list). "Active" means the person did something the database records: signed in,
 * synced or uploaded an activity, rated a session, wrote, planned or logged a morning.
 */
export class AdminStatsRepository {
  constructor(private readonly db: Db) {}

  private async rows<T>(query: SQL): Promise<T[]> {
    const result = await this.db.execute(query);
    return result.rows as T[];
  }

  private async one<T>(query: SQL): Promise<T> {
    const [row] = await this.rows<T>(query);
    if (!row) throw new Error("aggregate query returned no row");
    return row;
  }

  /** Everything a user did, with when (the activity signal for "active" and retention). */
  private static readonly EVENTS = sql`
    events as (
      select user_id, created_at as at from sessions
      union all select user_id, last_used_at from sessions
      union all select user_id, received_at from source_activities
      union all select athlete_id, created_at from activity_feedback
      union all select author_id, created_at from comments where author_id is not null
      union all select created_by, created_at from plan_entries where created_by is not null
      union all select user_id, updated_at from daily_wellness
    )`;

  async read(now: Date = new Date()): Promise<AdminRawStats> {
    const at = now.toISOString();
    const ts = sql`${at}::timestamptz`;
    const live = sql`u.deleted_at is null`;
    const hasRole = (role: string) =>
      sql`exists (select 1 from user_roles r where r.user_id = u.id and r.role = ${role})`;

    const totals = await this.one<AdminRawStats["totals"]>(sql`
      with ${AdminStatsRepository.EVENTS},
      live as (select u.id from users u where ${live})
      select
        (select count(*) from live)::int as "users",
        (select count(*) from users u where ${live} and ${hasRole("athlete")})::int as "athletes",
        (select count(*) from users u where ${live} and ${hasRole("coach")})::int as "coaches",
        (select count(*) from users u where ${live} and ${hasRole("admin")})::int as "admins",
        (select count(*) from users u where ${live}
           and u.created_at > ${ts} - interval '7 days')::int as "newUsers7",
        (select count(*) from users u where ${live}
           and u.created_at > ${ts} - interval '30 days')::int as "newUsers30",
        (select count(distinct e.user_id) from events e join live on live.id = e.user_id
           where e.at > ${ts} - interval '1 day' and e.at <= ${ts})::int as "active1",
        (select count(distinct e.user_id) from events e join live on live.id = e.user_id
           where e.at > ${ts} - interval '7 days' and e.at <= ${ts})::int as "active7",
        (select count(distinct e.user_id) from events e join live on live.id = e.user_id
           where e.at > ${ts} - interval '30 days' and e.at <= ${ts})::int as "active30"
    `);

    // Weeks start on Monday (date_trunc('week')), the last one is the current week.
    const weeks = await this.rows<AdminRawStats["weeks"][number]>(sql`
      with ${AdminStatsRepository.EVENTS},
      w as (
        select generate_series(
          date_trunc('week', ${ts}) - interval '11 weeks', date_trunc('week', ${ts}), interval '1 week'
        ) as start
      )
      select
        to_char(w.start, 'YYYY-MM-DD') as "weekStart",
        (select count(*) from users u where ${live} and ${hasRole("athlete")}
           and u.created_at >= w.start and u.created_at < w.start + interval '1 week')::int
           as "newAthletes",
        (select count(*) from users u where ${live} and ${hasRole("coach")}
           and u.created_at >= w.start and u.created_at < w.start + interval '1 week')::int
           as "newCoaches",
        (select count(*) from users u where ${live}
           and u.created_at < least(w.start + interval '1 week', ${ts}))::int as "users",
        (select count(distinct e.user_id) from events e join users u on u.id = e.user_id and ${live}
           where e.at >= w.start and e.at < w.start + interval '1 week')::int as "activeUsers",
        -- Several sources can record the same session: one per athlete and start minute.
        (select count(distinct (a.user_id, a.start_time_in_seconds / 60)) from source_activities a
           where not a.deleted and a.calendar_date >= w.start::date
             and a.calendar_date < (w.start + interval '1 week')::date)::int as "activities",
        (select coalesce(sum(d.m), 0) from (
           select max(a.distance_in_meters) as m from source_activities a
           where not a.deleted and a.calendar_date >= w.start::date
             and a.calendar_date < (w.start + interval '1 week')::date
           group by a.user_id, a.start_time_in_seconds / 60) d)::float8 as "distanceInMeters"
      from w order by w.start
    `);

    const cohorts = await this.rows<{
      month: string;
      size: number;
      a1: number;
      a2: number;
      a3: number;
    }>(sql`
      with ${AdminStatsRepository.EVENTS},
      c as (
        select u.id, date_trunc('month', u.created_at) as m from users u
        where ${live} and u.created_at >= date_trunc('month', ${ts}) - interval '5 months'
      ),
      am as (select distinct user_id, date_trunc('month', at) as m from events)
      select to_char(c.m, 'YYYY-MM-DD') as "month", count(*)::int as "size",
        count(*) filter (where exists (select 1 from am where am.user_id = c.id
          and am.m = c.m + interval '1 month'))::int as "a1",
        count(*) filter (where exists (select 1 from am where am.user_id = c.id
          and am.m = c.m + interval '2 months'))::int as "a2",
        count(*) filter (where exists (select 1 from am where am.user_id = c.id
          and am.m = c.m + interval '3 months'))::int as "a3"
      from c group by c.m order by c.m
    `);

    const zones = await this.rows<AdminRawStats["zones"][number]>(sql`
      select coalesce(s.time_zone, '') as "timeZone", count(*)::int as "users",
        count(*) filter (where ${hasRole("athlete")})::int as "athletes",
        count(*) filter (where ${hasRole("coach")})::int as "coaches",
        count(*) filter (where u.created_at > ${ts} - interval '30 days')::int as "newUsers30"
      from users u left join athlete_settings s on s.user_id = u.id
      where ${live} group by 1
    `);

    const locales = await this.rows<AdminRawStats["locales"][number]>(sql`
      select s.locale as "locale", count(*)::int as "users"
      from users u left join athlete_settings s on s.user_id = u.id
      where ${live} group by 1
    `);
    const units = await this.rows<AdminRawStats["units"][number]>(sql`
      select coalesce(s.unit_system, 'metric') as "unit", count(*)::int as "users"
      from users u left join athlete_settings s on s.user_id = u.id
      where ${live} group by 1 order by 2 desc
    `);
    const providers = await this.rows<AdminRawStats["providers"][number]>(sql`
      select i.provider as "provider", count(distinct i.user_id)::int as "users"
      from auth_identities i join users u on u.id = i.user_id and ${live} group by 1
    `);
    const connections = await this.rows<AdminRawStats["connections"][number]>(sql`
      select c.vendor as "vendor",
        count(*) filter (where c.status <> 'revoked')::int as "connections",
        count(*) filter (where c.status = 'error')::int as "errors"
      from vendor_connections c join users u on u.id = c.user_id and ${live} group by 1
    `);
    const activitiesByVendor30 = await this.rows<AdminRawStats["activitiesByVendor30"][number]>(sql`
      select a.vendor as "vendor", count(*)::int as "count" from source_activities a
      where not a.deleted and a.calendar_date > (${ts} - interval '30 days')::date
      group by 1
    `);
    const activityTypes30 = await this.rows<AdminRawStats["activityTypes30"][number]>(sql`
      select a.activity_type as "activityType", count(*)::int as "count",
        coalesce(sum(a.duration_in_seconds), 0)::int as "durationInSeconds"
      from source_activities a
      where not a.deleted and a.calendar_date > (${ts} - interval '30 days')::date
      group by 1
    `);
    const activities = await this.one<AdminRawStats["activities"]>(sql`
      select
        (select count(*) from source_activities where not deleted)::int as "total",
        count(*)::int as "last30",
        coalesce(sum(a.distance_in_meters), 0)::float8 as "distance30InMeters",
        coalesce(sum(a.duration_in_seconds), 0)::int as "duration30InSeconds",
        count(*) filter (where exists (select 1 from activity_feedback f
          where f.activity_id = a.id and f.perceived_effort is not null))::int as "rated30"
      from source_activities a
      where not a.deleted and a.calendar_date > (${ts} - interval '30 days')::date
    `);

    const teamSizes = await this.rows<AdminRawStats["teamSizes"][number]>(sql`
      with t as (
        select u.id, (select count(*) from coach_athletes l
          where l.coach_id = u.id and l.status = 'active')::int as n
        from users u where ${live} and ${hasRole("coach")}
      )
      select n as "athletes", count(*)::int as "coaches" from t group by n order by n
    `);
    const topCoaches = await this.rows<AdminRawStats["topCoaches"][number]>(sql`
      select u.display_name as "name", count(*)::int as "athletes"
      from coach_athletes l join users u on u.id = l.coach_id and ${live}
      where l.status = 'active' group by u.id, u.display_name
      order by 2 desc, 1 limit 10
    `);
    const coaching = await this.one<AdminRawStats["coaching"]>(sql`
      select
        count(*) filter (where status = 'active')::int as "activeLinks",
        count(*) filter (where status = 'invited')::int as "pendingInvites",
        count(distinct athlete_id) filter (where status = 'active')::int as "athletesWithCoach",
        (select count(*) from plan_entries p where p.deleted_at is null and p.kind = 'workout'
          and p.created_at > ${ts} - interval '30 days')::int as "plannedSessions30",
        (select count(*) from comments c
          where c.created_at > ${ts} - interval '30 days')::int as "comments30"
      from coach_athletes
    `);
    const engagement = await this.one<AdminRawStats["engagement"]>(sql`
      select
        (select count(*) from athlete_goals)::int as "goals",
        (select count(distinct (user_id, calendar_date)) from daily_wellness
          where calendar_date > (${ts} - interval '30 days')::date)::int as "wellnessDays30",
        (select count(*) from athlete_settings where briefing_reminder)::int as "briefingReminders",
        (select count(*) from athlete_settings where hr_zone_mode = 'manual')::int as "manualZones"
    `);
    const syncEvents7 = await this.rows<AdminRawStats["syncEvents7"][number]>(sql`
      select status as "status", count(*)::int as "count" from sync_events
      where received_at > ${ts} - interval '7 days' group by 1 order by 2 desc
    `);

    return {
      now: at,
      totals,
      weeks,
      cohorts: cohorts.map((c) => ({
        month: c.month,
        size: c.size,
        active: [c.a1, c.a2, c.a3],
      })),
      zones,
      locales,
      units,
      providers,
      connections,
      activitiesByVendor30,
      activityTypes30,
      activities,
      teamSizes,
      topCoaches,
      coaching,
      engagement,
      syncEvents7,
    };
  }

  /**
   * Makes exactly the listed accounts admins (by email, case-insensitive), so the hosting
   * configuration is the one place that decides. Returns how many accounts are admins now.
   */
  async syncAdmins(emails: readonly string[]): Promise<number> {
    const list = emails.map((e) => e.trim().toLowerCase()).filter((e) => e && !e.includes(","));
    // One text parameter split in SQL (emails have no commas).
    const listed = sql`string_to_array(${list.join(",")}, ',')`;
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`
        delete from user_roles r using users u
        where r.user_id = u.id and r.role = 'admin'
          and not (lower(coalesce(u.email, '')) = any(${listed}))
      `);
      if (list.length)
        await tx.execute(sql`
          insert into user_roles (user_id, role)
          select u.id, 'admin' from users u
          where u.deleted_at is null and lower(u.email) = any(${listed})
          on conflict do nothing
        `);
      const result = await tx.execute(
        sql`select count(*)::int as n from user_roles where role = 'admin'`,
      );
      return (result.rows[0] as { n: number } | undefined)?.n ?? 0;
    });
  }
}
