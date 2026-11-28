import { describe, expect, it } from "vitest";
import { regionOfTimeZone } from "../src/regions.js";

describe("regionOfTimeZone", () => {
  it("maps known zones to country and continent", () => {
    expect(regionOfTimeZone("Europe/Skopje")).toEqual({ country: "MK", continent: "europe" });
    expect(regionOfTimeZone("America/Chicago")).toEqual({ country: "US", continent: "americas" });
    expect(regionOfTimeZone("Australia/Perth")).toEqual({ country: "AU", continent: "oceania" });
  });

  it("puts transcontinental countries where people expect them", () => {
    expect(regionOfTimeZone("Asia/Istanbul").continent).toBe("europe");
    expect(regionOfTimeZone("Asia/Nicosia").continent).toBe("europe");
    expect(regionOfTimeZone("Pacific/Honolulu").continent).toBe("americas");
  });

  it("keeps the continent of an unknown zone and has no country for UTC or nothing", () => {
    expect(regionOfTimeZone("Europe/Andorra")).toEqual({ country: null, continent: "europe" });
    expect(regionOfTimeZone("UTC")).toEqual({ country: null, continent: "other" });
    expect(regionOfTimeZone(null)).toEqual({ country: null, continent: "other" });
    expect(regionOfTimeZone("  Europe/Skopje ")).toEqual({ country: "MK", continent: "europe" });
  });
});
