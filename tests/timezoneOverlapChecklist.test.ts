/**
 * Upfront adversarial checklist for Multi-Time-Zone Overlap Finder.
 */
import { describe, expect, it } from "vitest";
import {
  clampStartToOverlap,
  findOverlap,
  formatInviteText,
  formatLocalTime,
  intervalIntersection,
  isValidTimeZone,
  localWindowToUtcRanges,
  type Person,
} from "../src/lib/timezoneOverlap";

function person(
  id: string,
  label: string,
  timeZone: string,
  workStartMin: number,
  workEndMin: number,
  awakeStartMin = 8 * 60,
  awakeEndMin = 22 * 60,
): Person {
  return {
    id,
    label,
    timeZone,
    workStartMin,
    workEndMin,
    awakeStartMin,
    awakeEndMin,
  };
}

describe("checklist: IANA validation", () => {
  it("accepts America/New_York and rejects garbage", () => {
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
});

describe("checklist: same instant across cities incl DST week", () => {
  it("formats a known UTC instant differently in NY London Tokyo", () => {
    // 2024-03-15 15:00 UTC — NY EDT-ish period after US spring forward (Mar 10 2024)
    const utc = Date.UTC(2024, 2, 15, 15, 0, 0);
    const ny = formatLocalTime(utc, "America/New_York", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "America/New_York",
    });
    const lon = formatLocalTime(utc, "Europe/London", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Europe/London",
    });
    const tyo = formatLocalTime(utc, "Asia/Tokyo", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Tokyo",
    });
    expect(ny).not.toBe(tyo);
    expect(lon).not.toBe(tyo);
    // Tokyo is UTC+9 → 00:00 next calendar day locally for 15:00 UTC
    expect(tyo).toMatch(/00:00|24:00/);
  });
});

describe("checklist: work window intersection", () => {
  it("finds overlap for three standard 9–5 cities", () => {
    const people = [
      person("1", "NY", "America/New_York", 9 * 60, 17 * 60),
      person("2", "London", "Europe/London", 9 * 60, 17 * 60),
      person("3", "Berlin", "Europe/Berlin", 9 * 60, 17 * 60),
    ];
    const result = findOverlap(people, "2024-06-12", "work");
    expect(result.ranges.length).toBeGreaterThan(0);
    expect(result.ranges[0]!.endMs).toBeGreaterThan(result.ranges[0]!.startMs);
  });

  it("returns empty intersection when windows cannot meet", () => {
    const people = [
      person("1", "NY", "America/New_York", 9 * 60, 10 * 60),
      person("2", "Tokyo", "Asia/Tokyo", 9 * 60, 10 * 60),
    ];
    const result = findOverlap(people, "2024-06-12", "work");
    expect(result.ranges).toEqual([]);
  });
});

describe("checklist: overnight awake window", () => {
  it("splits overnight 22:00–06:00 into two UTC ranges", () => {
    const ranges = localWindowToUtcRanges(
      "2024-06-12",
      "America/New_York",
      22 * 60,
      6 * 60,
    );
    expect(ranges.length).toBe(2);
    expect(ranges[0]!.endMs).toBeGreaterThan(ranges[0]!.startMs);
    expect(ranges[1]!.endMs).toBeGreaterThan(ranges[1]!.startMs);
  });
});

describe("checklist: invite text", () => {
  it("includes each label and local times", () => {
    const people = [
      person("1", "Ada", "America/New_York", 9 * 60, 17 * 60),
      person("2", "Bea", "Europe/London", 9 * 60, 17 * 60),
    ];
    const startMs = Date.UTC(2024, 5, 12, 14, 0, 0);
    const text = formatInviteText({
      people,
      dateYmd: "2024-06-12",
      startMs,
      durationMin: 30,
    });
    expect(text).toContain("Ada");
    expect(text).toContain("Bea");
    expect(text).toContain("America/New_York");
    expect(text).toContain("Europe/London");
    expect(text).toContain("30 min");
  });
});

describe("checklist: clamp slider into overlap", () => {
  it("clamps start inside an overlap long enough for duration", () => {
    const overlap = [
      { startMs: 1_000_000, endMs: 1_000_000 + 2 * 3600_000 },
    ];
    expect(clampStartToOverlap(0, 30, overlap)).toBe(1_000_000);
    expect(
      clampStartToOverlap(1_000_000 + 3 * 3600_000, 30, overlap),
    ).toBe(1_000_000 + 2 * 3600_000 - 30 * 60_000);
    const mid = 1_000_000 + 30 * 60_000;
    expect(clampStartToOverlap(mid, 30, overlap)).toBe(mid);
  });

  it("considers later ranges when start falls past an earlier short or early window", () => {
    const hour = 3_600_000;
    const overlap = [
      { startMs: 0, endMs: hour },
      { startMs: 3 * hour, endMs: 5 * hour },
    ];
    // Inside second range: must stay there, not snap to first-range maxStart
    const insideSecond = 3 * hour + 30 * 60_000;
    expect(clampStartToOverlap(insideSecond, 30, overlap)).toBe(insideSecond);
    // Between ranges: snap to nearest valid start that fits duration
    const between = 2 * hour;
    const clamped = clampStartToOverlap(between, 30, overlap);
    expect(
      clamped === hour - 30 * 60_000 || clamped === 3 * hour,
    ).toBe(true);
  });
});

describe("checklist: default people first paint", () => {
  it("default trio has non-empty work overlap on a midweek date", async () => {
    const { defaultPeople } = await import("../src/lib/timezoneOverlap");
    const result = findOverlap(defaultPeople(), "2024-06-12", "work");
    expect(result.ranges.length).toBeGreaterThan(0);
  });
});

describe("checklist: invite includes local date on day roll", () => {
  it("shows a calendar date when local end crosses midnight", () => {
    const people = [
      person("1", "Tokyo", "Asia/Tokyo", 9 * 60, 17 * 60),
    ];
    // 2024-06-12 16:00 UTC → Tokyo 01:00 next day for a 60m meeting ending 02:00
    const startMs = Date.UTC(2024, 5, 12, 16, 0, 0);
    const text = formatInviteText({
      people,
      dateYmd: "2024-06-12",
      startMs,
      durationMin: 60,
    });
    expect(text).toMatch(/Jun|6\/|2024/);
  });
});

describe("checklist: DST spring-forward gap", () => {
  it("maps a non-existent local time to a valid UTC instant", async () => {
    const { zonedLocalToUtcMs, resolveLocalCivilTime } = await import(
      "../src/lib/timezoneOverlap"
    );
    // US spring forward 2024-03-10: 02:30 does not exist in America/New_York
    const resolved = resolveLocalCivilTime(
      2024,
      3,
      10,
      2,
      30,
      "America/New_York",
    );
    expect(resolved.wasGap).toBe(true);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(resolved.utcMs));
    const map = new Map(parts.map((p) => [p.type, p.value]));
    const hour = Number(map.get("hour"));
    expect(hour === 3 || hour === 1).toBe(true);
    void zonedLocalToUtcMs;
  });
});

describe("checklist: interval intersection helper", () => {
  it("returns empty for disjoint pairs", () => {
    expect(
      intervalIntersection([
        [{ startMs: 0, endMs: 10 }],
        [{ startMs: 20, endMs: 30 }],
      ]),
    ).toEqual([]);
  });
});
