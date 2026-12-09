export type Person = {
  id: string;
  label: string;
  timeZone: string;
  awakeStartMin: number;
  awakeEndMin: number;
  workStartMin: number;
  workEndMin: number;
};

export type UtcRange = { startMs: number; endMs: number };

export type OverlapMode = "work" | "awake";

export type OverlapResult = {
  ranges: UtcRange[];
  personRanges: Array<{ personId: string; ranges: UtcRange[] }>;
};

export type CityOption = { label: string; timeZone: string };

/** Curated city → IANA list for the picker. */
export const CITY_OPTIONS: CityOption[] = [
  { label: "New York", timeZone: "America/New_York" },
  { label: "Los Angeles", timeZone: "America/Los_Angeles" },
  { label: "Chicago", timeZone: "America/Chicago" },
  { label: "Denver", timeZone: "America/Denver" },
  { label: "Toronto", timeZone: "America/Toronto" },
  { label: "São Paulo", timeZone: "America/Sao_Paulo" },
  { label: "London", timeZone: "Europe/London" },
  { label: "Paris", timeZone: "Europe/Paris" },
  { label: "Berlin", timeZone: "Europe/Berlin" },
  { label: "Madrid", timeZone: "Europe/Madrid" },
  { label: "Rome", timeZone: "Europe/Rome" },
  { label: "Amsterdam", timeZone: "Europe/Amsterdam" },
  { label: "Zurich", timeZone: "Europe/Zurich" },
  { label: "Stockholm", timeZone: "Europe/Stockholm" },
  { label: "Istanbul", timeZone: "Europe/Istanbul" },
  { label: "Dubai", timeZone: "Asia/Dubai" },
  { label: "Mumbai", timeZone: "Asia/Kolkata" },
  { label: "Singapore", timeZone: "Asia/Singapore" },
  { label: "Hong Kong", timeZone: "Asia/Hong_Kong" },
  { label: "Shanghai", timeZone: "Asia/Shanghai" },
  { label: "Tokyo", timeZone: "Asia/Tokyo" },
  { label: "Seoul", timeZone: "Asia/Seoul" },
  { label: "Sydney", timeZone: "Australia/Sydney" },
  { label: "Melbourne", timeZone: "Australia/Melbourne" },
  { label: "Auckland", timeZone: "Pacific/Auckland" },
  { label: "Honolulu", timeZone: "Pacific/Honolulu" },
  { label: "Anchorage", timeZone: "America/Anchorage" },
  { label: "Mexico City", timeZone: "America/Mexico_City" },
  { label: "Buenos Aires", timeZone: "America/Argentina/Buenos_Aires" },
  { label: "Cairo", timeZone: "Africa/Cairo" },
  { label: "Johannesburg", timeZone: "Africa/Johannesburg" },
  { label: "Nairobi", timeZone: "Africa/Nairobi" },
  { label: "Lagos", timeZone: "Africa/Lagos" },
  { label: "Moscow", timeZone: "Europe/Moscow" },
  { label: "Bangkok", timeZone: "Asia/Bangkok" },
  { label: "Jakarta", timeZone: "Asia/Jakarta" },
  { label: "Taipei", timeZone: "Asia/Taipei" },
  { label: "UTC", timeZone: "UTC" },
];

export function isValidTimeZone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function clampDurationMin(n: number): number {
  if (n === 15 || n === 30 || n === 60) {
    return n;
  }
  if (!Number.isFinite(n) || n <= 0) {
    return 30;
  }
  if (n < 22) {
    return 15;
  }
  if (n < 45) {
    return 30;
  }
  return 60;
}

/** Parse YYYY-MM-DD; returns null if invalid. */
export function parseYmd(dateYmd: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd.trim());
  if (!m) {
    return null;
  }
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) {
    return null;
  }
  return { y, m: mo, d };
}

const partsFmtCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = partsFmtCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsFmtCache.set(timeZone, fmt);
  }
  return fmt;
}

function zonedParts(ms: number, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const parts = partsFormatter(timeZone).formatToParts(new Date(ms));
  const map = new Map(parts.map((p) => [p.type, p.value]));
  return {
    year: Number(map.get("year")),
    month: Number(map.get("month")),
    day: Number(map.get("day")),
    hour: Number(map.get("hour")),
    minute: Number(map.get("minute")),
    second: Number(map.get("second")),
  };
}

/**
 * Find UTC ms for a local civil datetime in a time zone (handles DST).
 * Prefer resolveLocalCivilTime when you need gap detection.
 */
export function zonedLocalToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  return resolveLocalCivilTime(year, month, day, hour, minute, timeZone).utcMs;
}

/**
 * Resolve local civil time to UTC. On spring-forward gaps (non-existent
 * local times), maps forward to the first valid local minute after the gap.
 */
export function resolveLocalCivilTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): { utcMs: number; wasGap: boolean } {
  let guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (let i = 0; i < 3; i += 1) {
    const p = zonedParts(guess, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const target = Date.UTC(year, month - 1, day, hour, minute, 0);
    const delta = target - asUtc;
    if (delta === 0) {
      break;
    }
    guess += delta;
  }
  const check = zonedParts(guess, timeZone);
  const matches =
    check.year === year &&
    check.month === month &&
    check.day === day &&
    check.hour === hour &&
    check.minute === minute;
  if (matches) {
    return { utcMs: guess, wasGap: false };
  }
  // Spring-forward gap: iterative correction already landed on the next
  // real local minute (e.g. 02:30 → 03:30 after the fold).
  return { utcMs: guess, wasGap: true };
}

/** UTC range covering the local calendar day [00:00, 24:00) in the zone. */
export function localDayUtcRange(
  dateYmd: string,
  timeZone: string,
): UtcRange {
  const parsed = parseYmd(dateYmd);
  if (!parsed) {
    throw new Error("Invalid date. Use YYYY-MM-DD.");
  }
  if (!isValidTimeZone(timeZone)) {
    throw new Error(`Unknown time zone: ${timeZone}`);
  }
  const startMs = zonedLocalToUtcMs(parsed.y, parsed.m, parsed.d, 0, 0, timeZone);
  // Next local midnight
  const next = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d + 1));
  const endMs = zonedLocalToUtcMs(
    next.getUTCFullYear(),
    next.getUTCMonth() + 1,
    next.getUTCDate(),
    0,
    0,
    timeZone,
  );
  return { startMs, endMs };
}

export function minutesToHm(totalMin: number): { h: number; m: number } {
  const wrapped = ((totalMin % 1440) + 1440) % 1440;
  return { h: Math.floor(wrapped / 60), m: wrapped % 60 };
}

/**
 * Local minute-of-day window(s) on a date → UTC ranges.
 * Supports overnight windows (start > end) as two segments or crossing midnight.
 */
export function localWindowToUtcRanges(
  dateYmd: string,
  timeZone: string,
  startMin: number,
  endMin: number,
): UtcRange[] {
  const parsed = parseYmd(dateYmd);
  if (!parsed) {
    throw new Error("Invalid date. Use YYYY-MM-DD.");
  }
  if (!isValidTimeZone(timeZone)) {
    throw new Error(`Unknown time zone: ${timeZone}`);
  }
  const day = localDayUtcRange(dateYmd, timeZone);
  const start = minutesToHm(startMin);
  const end = minutesToHm(endMin);
  const startMs = zonedLocalToUtcMs(
    parsed.y,
    parsed.m,
    parsed.d,
    start.h,
    start.m,
    timeZone,
  );
  if (startMin === endMin) {
    return [];
  }
  if (startMin < endMin) {
    const endMs = zonedLocalToUtcMs(
      parsed.y,
      parsed.m,
      parsed.d,
      end.h,
      end.m,
      timeZone,
    );
    return [{ startMs, endMs }];
  }
  // Overnight: start → midnight, and midnight → end (same civil date end side)
  const endMs = zonedLocalToUtcMs(
    parsed.y,
    parsed.m,
    parsed.d,
    end.h,
    end.m,
    timeZone,
  );
  return [
    { startMs, endMs: day.endMs },
    { startMs: day.startMs, endMs },
  ];
}

export function intervalIntersection(rangesList: UtcRange[][]): UtcRange[] {
  if (rangesList.length === 0) {
    return [];
  }
  let acc = rangesList[0]!.map((r) => ({ ...r }));
  for (let i = 1; i < rangesList.length; i += 1) {
    const next: UtcRange[] = [];
    for (const a of acc) {
      for (const b of rangesList[i]!) {
        const startMs = Math.max(a.startMs, b.startMs);
        const endMs = Math.min(a.endMs, b.endMs);
        if (startMs < endMs) {
          next.push({ startMs, endMs });
        }
      }
    }
    acc = next;
    if (acc.length === 0) {
      return [];
    }
  }
  return acc;
}

function personWindowRanges(
  person: Person,
  dateYmd: string,
  mode: OverlapMode,
): UtcRange[] {
  if (mode === "work") {
    return localWindowToUtcRanges(
      dateYmd,
      person.timeZone,
      person.workStartMin,
      person.workEndMin,
    );
  }
  return localWindowToUtcRanges(
    dateYmd,
    person.timeZone,
    person.awakeStartMin,
    person.awakeEndMin,
  );
}

export function findOverlap(
  people: Person[],
  dateYmd: string,
  mode: OverlapMode,
): OverlapResult {
  if (people.length === 0) {
    return { ranges: [], personRanges: [] };
  }
  const personRanges = people.map((p) => ({
    personId: p.id,
    ranges: personWindowRanges(p, dateYmd, mode),
  }));
  const ranges = intervalIntersection(personRanges.map((p) => p.ranges));
  return { ranges, personRanges };
}

const localTimeFmtCache = new Map<string, Intl.DateTimeFormat>();

function localTimeFormatter(
  timeZone: string,
  optionsKey: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${timeZone}::${optionsKey}`;
  let fmt = localTimeFmtCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", { ...options, timeZone });
    localTimeFmtCache.set(key, fmt);
  }
  return fmt;
}

export function formatLocalTime(
  utcMs: number,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  },
): string {
  const optionsKey = JSON.stringify(options);
  return localTimeFormatter(timeZone, optionsKey, options).format(
    new Date(utcMs),
  );
}

function formatInviteLocal(
  utcMs: number,
  timeZone: string,
  includeDate: boolean,
): string {
  if (includeDate) {
    return formatLocalTime(utcMs, timeZone, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
  }
  return formatLocalTime(utcMs, timeZone);
}

function localYmd(utcMs: number, timeZone: string): string {
  const p = zonedParts(utcMs, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function formatInviteText(args: {
  people: Person[];
  dateYmd: string;
  startMs: number;
  durationMin: number;
}): string {
  const durationMin = clampDurationMin(args.durationMin);
  const endMs = args.startMs + durationMin * 60_000;
  const dateLabel = args.dateYmd;
  const lines = [
    `Meeting · ${dateLabel} · ${durationMin} min`,
    "",
  ];
  for (const p of args.people) {
    const startDay = localYmd(args.startMs, p.timeZone);
    const endDay = localYmd(endMs, p.timeZone);
    const rolls = startDay !== args.dateYmd || endDay !== args.dateYmd;
    const localStart = formatInviteLocal(args.startMs, p.timeZone, rolls);
    const localEnd = formatInviteLocal(endMs, p.timeZone, rolls);
    lines.push(`${p.label} (${p.timeZone}): ${localStart} – ${localEnd}`);
  }
  return lines.join("\n");
}

/**
 * Clamp a proposed start into an overlap range that fits the duration.
 * Considers every range; when outside all, snaps to the nearest valid start.
 */
export function clampStartToOverlap(
  startMs: number,
  durationMin: number,
  overlap: UtcRange[],
): number {
  const durationMs = clampDurationMin(durationMin) * 60_000;
  if (overlap.length === 0) {
    return startMs;
  }

  const viable = overlap.filter((r) => r.endMs - r.startMs >= durationMs);
  if (viable.length === 0) {
    let best = overlap[0]!;
    for (const r of overlap) {
      if (r.endMs - r.startMs > best.endMs - best.startMs) {
        best = r;
      }
    }
    return best.startMs;
  }

  for (const range of viable) {
    const maxStart = range.endMs - durationMs;
    if (startMs >= range.startMs && startMs <= maxStart) {
      return startMs;
    }
  }

  let bestStart = viable[0]!.startMs;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const range of viable) {
    const maxStart = range.endMs - durationMs;
    const candidates = [range.startMs, maxStart];
    for (const c of candidates) {
      const dist = Math.abs(c - startMs);
      if (dist < bestDist) {
        bestDist = dist;
        bestStart = c;
      }
    }
  }
  return bestStart;
}

export function defaultPeople(): Person[] {
  // NY + London + Berlin so default Work hours have a real shared window.
  return [
    {
      id: "p1",
      label: "New York",
      timeZone: "America/New_York",
      awakeStartMin: 8 * 60,
      awakeEndMin: 22 * 60,
      workStartMin: 9 * 60,
      workEndMin: 17 * 60,
    },
    {
      id: "p2",
      label: "London",
      timeZone: "Europe/London",
      awakeStartMin: 8 * 60,
      awakeEndMin: 22 * 60,
      workStartMin: 9 * 60,
      workEndMin: 17 * 60,
    },
    {
      id: "p3",
      label: "Berlin",
      timeZone: "Europe/Berlin",
      awakeStartMin: 8 * 60,
      awakeEndMin: 22 * 60,
      workStartMin: 9 * 60,
      workEndMin: 17 * 60,
    },
  ];
}

export function todayYmd(timeZone = "UTC"): string {
  const p = zonedParts(Date.now(), timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
