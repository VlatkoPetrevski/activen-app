/**
 * Where users are, for platform statistics, without asking for or storing a location: the
 * country is read from the IANA time zone the athlete already sets for "today" and reminders.
 * A time zone shared by several countries (rare in practice) maps to its main one.
 */

export type Continent = "europe" | "americas" | "asia" | "africa" | "oceania" | "other";

/** ISO 3166-1 alpha-2 country of common IANA zones (Europe and the main zones elsewhere). */
const ZONE_COUNTRY: Record<string, string> = {
  // Balkans and neighbours first: the first markets.
  "Europe/Skopje": "MK",
  "Europe/Belgrade": "RS",
  "Europe/Sofia": "BG",
  "Europe/Athens": "GR",
  "Europe/Tirane": "AL",
  "Europe/Zagreb": "HR",
  "Europe/Ljubljana": "SI",
  "Europe/Sarajevo": "BA",
  "Europe/Podgorica": "ME",
  "Europe/Bucharest": "RO",
  "Europe/Budapest": "HU",
  "Europe/Istanbul": "TR",
  "Asia/Istanbul": "TR",
  // Rest of Europe.
  "Europe/Vienna": "AT",
  "Europe/Berlin": "DE",
  "Europe/Zurich": "CH",
  "Europe/Paris": "FR",
  "Europe/Brussels": "BE",
  "Europe/Amsterdam": "NL",
  "Europe/Luxembourg": "LU",
  "Europe/London": "GB",
  "Europe/Dublin": "IE",
  "Europe/Lisbon": "PT",
  "Europe/Madrid": "ES",
  "Europe/Rome": "IT",
  "Europe/Malta": "MT",
  "Europe/Prague": "CZ",
  "Europe/Bratislava": "SK",
  "Europe/Warsaw": "PL",
  "Europe/Copenhagen": "DK",
  "Europe/Stockholm": "SE",
  "Europe/Oslo": "NO",
  "Europe/Helsinki": "FI",
  "Europe/Tallinn": "EE",
  "Europe/Riga": "LV",
  "Europe/Vilnius": "LT",
  "Europe/Kyiv": "UA",
  "Europe/Kiev": "UA",
  "Europe/Chisinau": "MD",
  "Europe/Minsk": "BY",
  "Europe/Moscow": "RU",
  "Asia/Nicosia": "CY",
  "Europe/Nicosia": "CY",
  "Atlantic/Reykjavik": "IS",
  // Americas.
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Phoenix": "US",
  "America/Los_Angeles": "US",
  "America/Anchorage": "US",
  "Pacific/Honolulu": "US",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/Edmonton": "CA",
  "America/Winnipeg": "CA",
  "America/Halifax": "CA",
  "America/Mexico_City": "MX",
  "America/Bogota": "CO",
  "America/Lima": "PE",
  "America/Santiago": "CL",
  "America/Argentina/Buenos_Aires": "AR",
  "America/Sao_Paulo": "BR",
  // Asia, Africa, Oceania.
  "Asia/Dubai": "AE",
  "Asia/Jerusalem": "IL",
  "Asia/Kolkata": "IN",
  "Asia/Singapore": "SG",
  "Asia/Hong_Kong": "HK",
  "Asia/Shanghai": "CN",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Bangkok": "TH",
  "Africa/Cairo": "EG",
  "Africa/Johannesburg": "ZA",
  "Africa/Nairobi": "KE",
  "Africa/Casablanca": "MA",
  "Africa/Lagos": "NG",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Australia/Brisbane": "AU",
  "Australia/Perth": "AU",
  "Pacific/Auckland": "NZ",
};

const CONTINENT_OF_PREFIX: Record<string, Continent> = {
  Europe: "europe",
  America: "americas",
  Asia: "asia",
  Africa: "africa",
  Australia: "oceania",
  Pacific: "oceania",
  Atlantic: "europe",
};

/** Countries whose main zone sits under another continent's prefix. */
const CONTINENT_OF_COUNTRY: Record<string, Continent> = {
  TR: "europe",
  CY: "europe",
  IS: "europe",
  US: "americas",
};

export interface Region {
  /** ISO 3166-1 alpha-2, or null when the zone is unknown or not a country (e.g. UTC). */
  country: string | null;
  continent: Continent;
}

/** Country and continent of an IANA time zone; unknown zones still get their continent. */
export function regionOfTimeZone(timeZone: string | null | undefined): Region {
  const zone = (timeZone ?? "").trim();
  const country = ZONE_COUNTRY[zone] ?? null;
  const prefix = zone.split("/")[0] ?? "";
  const continent =
    (country && CONTINENT_OF_COUNTRY[country]) || CONTINENT_OF_PREFIX[prefix] || "other";
  return { country, continent };
}

/** Countries ActiveN started in (shown first in statistics). */
export const HOME_MARKETS: readonly string[] = [
  "MK",
  "RS",
  "BG",
  "GR",
  "AL",
  "HR",
  "SI",
  "BA",
  "ME",
];
