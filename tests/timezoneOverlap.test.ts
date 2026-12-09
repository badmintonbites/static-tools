import { describe, expect, it } from "vitest";
import {
  CITY_OPTIONS,
  clampDurationMin,
  clampStartToOverlap,
  defaultPeople,
  findOverlap,
  formatInviteText,
  intervalIntersection,
  isValidTimeZone,
  localDayUtcRange,
  localWindowToUtcRanges,
  minutesToHm,
  parseYmd,
  todayYmd,
  zonedLocalToUtcMs,
} from "../src/lib/timezoneOverlap";

describe("parseYmd and clamps", () => {
  it("parses and rejects bad dates", () => {
    expect(parseYmd("2024-01-02")).toEqual({ y: 2024, m: 1, d: 2 });
    expect(parseYmd("nope")).toBeNull();
    expect(parseYmd("2024-13-01")).toBeNull();
  });

  it("clamps duration to 15/30/60", () => {
    expect(clampDurationMin(15)).toBe(15);
    expect(clampDurationMin(30)).toBe(30);
    expect(clampDurationMin(60)).toBe(60);
    expect(clampDurationMin(Number.NaN)).toBe(30);
    expect(clampDurationMin(10)).toBe(15);
    expect(clampDurationMin(40)).toBe(30);
    expect(clampDurationMin(50)).toBe(60);
  });
});

describe("minutesToHm", () => {
  it("wraps negative and overflow", () => {
    expect(minutesToHm(-30)).toEqual({ h: 23, m: 30 });
    expect(minutesToHm(25 * 60)).toEqual({ h: 1, m: 0 });
  });
});

describe("localDayUtcRange", () => {
  it("throws on bad date or zone", () => {
    expect(() => localDayUtcRange("bad", "UTC")).toThrow(/Invalid date/);
    expect(() => localDayUtcRange("2024-01-01", "Nope")).toThrow(/Unknown/);
  });

  it("returns positive span for UTC day", () => {
    const r = localDayUtcRange("2024-01-01", "UTC");
    expect(r.endMs - r.startMs).toBe(24 * 3600_000);
  });
});

describe("localWindowToUtcRanges", () => {
  it("throws on bad inputs and empty equal window", () => {
    expect(() =>
      localWindowToUtcRanges("bad", "UTC", 0, 60),
    ).toThrow(/Invalid date/);
    expect(() =>
      localWindowToUtcRanges("2024-01-01", "Nope", 0, 60),
    ).toThrow(/Unknown/);
    expect(localWindowToUtcRanges("2024-01-01", "UTC", 60, 60)).toEqual([]);
  });

  it("handles same-day window", () => {
    const r = localWindowToUtcRanges("2024-01-01", "UTC", 9 * 60, 17 * 60);
    expect(r).toHaveLength(1);
    expect(r[0]!.endMs - r[0]!.startMs).toBe(8 * 3600_000);
  });
});

describe("findOverlap modes", () => {
  it("returns empty for no people and uses awake mode", () => {
    expect(findOverlap([], "2024-06-12", "work")).toEqual({
      ranges: [],
      personRanges: [],
    });
    const people = defaultPeople();
    const awake = findOverlap(people, "2024-06-12", "awake");
    expect(awake.personRanges).toHaveLength(3);
  });
});

describe("clampStartToOverlap edges", () => {
  it("returns start when no overlap and snaps to longest short range", () => {
    expect(clampStartToOverlap(42, 30, [])).toBe(42);
    const short = [{ startMs: 0, endMs: 60_000 }];
    expect(clampStartToOverlap(0, 30, short)).toBe(0);
    const two = [
      { startMs: 0, endMs: 10_000 },
      { startMs: 100_000, endMs: 200_000 },
    ];
    expect(clampStartToOverlap(0, 30, two)).toBe(100_000);
  });
});

describe("intervalIntersection empty input", () => {
  it("returns empty for empty list", () => {
    expect(intervalIntersection([])).toEqual([]);
  });
});

describe("zonedLocalToUtcMs DST spring", () => {
  it("maps local civil time after US spring forward", () => {
    // 2024-03-10 03:30 America/New_York should exist after 2am skip
    const ms = zonedLocalToUtcMs(2024, 3, 10, 3, 30, "America/New_York");
    expect(Number.isFinite(ms)).toBe(true);
  });
});

describe("todayYmd and cities", () => {
  it("returns YYYY-MM-DD and has curated cities", () => {
    expect(todayYmd("UTC")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(CITY_OPTIONS.length).toBeGreaterThan(30);
    expect(isValidTimeZone(CITY_OPTIONS[0]!.timeZone)).toBe(true);
  });
});

describe("formatInviteText duration clamp", () => {
  it("normalizes odd durations in invite", () => {
    const text = formatInviteText({
      people: defaultPeople().slice(0, 1),
      dateYmd: "2024-01-01",
      startMs: Date.UTC(2024, 0, 1, 12, 0, 0),
      durationMin: 12,
    });
    expect(text).toContain("15 min");
  });
});
