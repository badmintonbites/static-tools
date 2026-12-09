import { normalizeNewlines } from "./unicode";

export type SubtitleKind = "srt" | "vtt" | "transcript";

export type Cue = {
  startMs: number;
  endMs: number;
  text: string;
  id?: string;
};

export type FormatMode = "strip" | "shift" | "convert" | "time-transcript";

export type FormatOptions = {
  mode: FormatMode;
  offset?: string;
  targetFormat?: "srt" | "vtt" | "txt";
  wpm?: number;
};

export type FormatResult = {
  text: string;
  meta: {
    kind: SubtitleKind;
    cueCount: number;
    mode: FormatMode;
    outputFormat: "srt" | "vtt" | "txt";
    offsetMs?: number;
    wpm?: number;
  };
  /** Set when shift mode receives an unparsable offset (no silent zero). */
  error?: string;
};

const MIN_CUE_MS = 1000;
const MAX_CUE_MS = 7000;
const DEFAULT_WPM = 160;

const TIME_ARROW = /-->/;

const CUE_TIME_LINE =
  /^((?:\d{1,3}:)?\d{1,2}:\d{2}[,.]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{1,2}:\d{2}[,.]\d{1,3})(.*)$/;

const MEDIA_EXT =
  /\.(mp3|mp4|m4a|wav|flac|ogg|aac|wma|mov|mkv|webm|avi|mpeg|mpg|m4v)$/i;

export function isRejectedMediaFilename(name: string): boolean {
  return MEDIA_EXT.test(name.trim());
}

function stripBom(input: string): string {
  return input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
}

function prepare(input: string): string {
  return normalizeNewlines(stripBom(input));
}

/** Normalize fractional seconds to 0–999 ms. */
export function padMs(raw: string): number {
  const digits = raw.replace(/\D/g, "").slice(0, 3);
  if (digits.length <= 0) {
    return 0;
  }
  if (digits.length === 1) {
    return Number(digits) * 100;
  }
  if (digits.length === 2) {
    return Number(digits) * 10;
  }
  return Number(digits);
}

export function parseTimestampMs(raw: string): number | null {
  const trimmed = raw.trim();
  const srt = trimmed.match(/^(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (srt) {
    const h = Number(srt[1]);
    const m = Number(srt[2]);
    const s = Number(srt[3]);
    const ms = padMs(srt[4]!);
    return ((h * 60 + m) * 60 + s) * 1000 + ms;
  }
  // Hourless VTT (mm:ss.mmm). Full HH:MM:SS.mmm already matched above (dots allowed).
  const vtt = trimmed.match(/^(\d{1,2}):(\d{2})[.](\d{1,3})$/);
  if (vtt) {
    const m = Number(vtt[1]);
    const s = Number(vtt[2]);
    const ms = padMs(vtt[3]!);
    return (m * 60 + s) * 1000 + ms;
  }
  return null;
}

export function formatSrtTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3_600_000);
  const m = Math.floor((clamped % 3_600_000) / 60_000);
  const s = Math.floor((clamped % 60_000) / 1000);
  const milli = clamped % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(milli).padStart(3, "0")}`;
}

export function formatVttTime(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3_600_000);
  const m = Math.floor((clamped % 3_600_000) / 60_000);
  const s = Math.floor((clamped % 60_000) / 1000);
  const milli = clamped % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(milli).padStart(3, "0")}`;
}

/**
 * Parse offset strings: +1.5s, -300ms, 2:00, 1:30.5, +00:00:01.500, bare ms numbers.
 */
export function parseOffsetMs(raw: string | undefined): number | null {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const signedTime = trimmed.match(
    /^([+-])?(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/,
  );
  if (signedTime && /:/.test(trimmed)) {
    const sign = signedTime[1] === "-" ? -1 : 1;
    const h = signedTime[2] !== undefined ? Number(signedTime[2]) : 0;
    const m = Number(signedTime[3]);
    const s = Number(signedTime[4]);
    const ms = signedTime[5] !== undefined ? padMs(signedTime[5]) : 0;
    return sign * (((h * 60 + m) * 60 + s) * 1000 + ms);
  }

  const unit = trimmed.match(/^([+-]?\d+(?:\.\d+)?)\s*(ms|s|sec|secs|seconds)?$/i);
  if (!unit) {
    return null;
  }
  const value = Number(unit[1]);
  const u = (unit[2] ?? "ms").toLowerCase();
  if (u === "ms") {
    return Math.round(value);
  }
  return Math.round(value * 1000);
}

function detectKind(text: string): SubtitleKind {
  const trimmed = text.trim();
  if (!trimmed) {
    return "transcript";
  }
  if (/^WEBVTT\b/i.test(trimmed)) {
    return "vtt";
  }
  if (!TIME_ARROW.test(trimmed)) {
    return "transcript";
  }
  if (/\d{1,3}:\d{2}:\d{2},\d{1,3}\s*-->/.test(trimmed)) {
    return "srt";
  }
  if (/\d{1,2}:\d{2}[.,]\d{1,3}\s*-->/.test(trimmed)) {
    return "vtt";
  }
  return "srt";
}

function isBlockHeader(line: string): boolean {
  return /^(NOTE|STYLE|REGION)\b/i.test(line.trim());
}

function parseCueBlocks(text: string, kind: "srt" | "vtt"): Cue[] {
  const lines = text.split("\n");
  const cues: Cue[] = [];
  let i = 0;

  if (kind === "vtt" && lines[0] !== undefined && /^WEBVTT\b/i.test(lines[0])) {
    i = 1;
    while (i < lines.length && lines[i]!.trim() !== "") {
      i += 1;
    }
    // After header metadata, consume the separating blank line when present.
    if (i < lines.length) {
      i += 1;
    }
  }

  while (i < lines.length) {
    while (i < lines.length && lines[i]!.trim() === "") {
      i += 1;
    }
    if (i >= lines.length) {
      break;
    }

    const header = lines[i]!.trim();
    if (isBlockHeader(header)) {
      i += 1;
      while (i < lines.length && lines[i]!.trim() !== "") {
        i += 1;
      }
      continue;
    }

    let id: string | undefined;
    let timeLine = lines[i]!;
    if (!timeLine.trim().match(CUE_TIME_LINE)) {
      id = header;
      i += 1;
      if (i >= lines.length) {
        break;
      }
      timeLine = lines[i]!;
    }

    const match = timeLine.trim().match(CUE_TIME_LINE);
    if (!match) {
      i += 1;
      continue;
    }

    const startMs = parseTimestampMs(match[1]!);
    const endMs = parseTimestampMs(match[2]!);
    i += 1;

    const textLines: string[] = [];
    while (i < lines.length && lines[i]!.trim() !== "") {
      textLines.push(lines[i]!);
      i += 1;
    }

    if (startMs === null || endMs === null) {
      continue;
    }

    const cueId =
      id !== undefined && !/^\d+$/.test(id) ? id : undefined;

    cues.push({
      startMs,
      endMs,
      text: textLines.join("\n"),
      ...(cueId ? { id: cueId } : {}),
    });
  }

  return cues;
}

export function parseSubtitles(input: string): {
  kind: SubtitleKind;
  cues: Cue[];
} {
  const text = prepare(input);
  const kind = detectKind(text);
  if (kind === "transcript") {
    return { kind, cues: [] };
  }
  return { kind, cues: parseCueBlocks(text, kind) };
}

export function shiftCues(cues: Cue[], offsetMs: number): Cue[] {
  return cues.map((cue) => {
    const startMs = Math.max(0, cue.startMs + offsetMs);
    const endMs = Math.max(0, cue.endMs + offsetMs);
    return {
      ...cue,
      startMs,
      endMs: Math.max(startMs, endMs),
    };
  });
}

export function toPlainText(cues: Cue[]): string {
  return cues
    .map((c) => c.text)
    .filter((t) => t.length > 0)
    .join("\n\n");
}

export function toSrt(cues: Cue[]): string {
  if (cues.length === 0) {
    return "";
  }
  return cues
    .map((cue, index) => {
      return [
        String(index + 1),
        `${formatSrtTime(cue.startMs)} --> ${formatSrtTime(cue.endMs)}`,
        cue.text,
      ].join("\n");
    })
    .join("\n\n")
    .concat("\n");
}

export function toVtt(cues: Cue[]): string {
  const blocks = cues.map((cue) => {
    const time = `${formatVttTime(cue.startMs)} --> ${formatVttTime(cue.endMs)}`;
    if (cue.id) {
      return `${cue.id}\n${time}\n${cue.text}`;
    }
    return `${time}\n${cue.text}`;
  });
  if (blocks.length === 0) {
    return "WEBVTT\n";
  }
  return `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function splitTranscript(text: string): string[] {
  const normalized = prepare(text).trim();
  if (!normalized) {
    return [];
  }
  const byBlank = normalized
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\n/g, " ").trim())
    .filter(Boolean);
  if (byBlank.length > 1) {
    return byBlank;
  }
  const single = byBlank[0]!;
  // Prefer sentence boundaries; if none fire, keep the whole block.
  if (!/[.!?]\s/.test(single)) {
    return [single];
  }
  return single
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function durationForWords(words: number, wpm: number): number {
  const raw = Math.round((words / wpm) * 60_000);
  return Math.min(MAX_CUE_MS, Math.max(MIN_CUE_MS, raw));
}

export function transcriptToCues(
  text: string,
  options: { wpm?: number } = {},
): Cue[] {
  const wpm = options.wpm && options.wpm > 0 ? options.wpm : DEFAULT_WPM;
  const parts = splitTranscript(text);
  const cues: Cue[] = [];
  let cursor = 0;
  for (const part of parts) {
    const words = Math.max(1, wordCount(part));
    const duration = durationForWords(words, wpm);
    cues.push({
      startMs: cursor,
      endMs: cursor + duration,
      text: part,
    });
    cursor += duration;
  }
  return cues;
}

function asTimedFormat(
  format: "srt" | "vtt" | "txt" | undefined,
  fallback: "srt" | "vtt",
): "srt" | "vtt" {
  if (format === "vtt") {
    return "vtt";
  }
  if (format === "srt") {
    return "srt";
  }
  return fallback;
}

function serializeTimed(cues: Cue[], format: "srt" | "vtt"): string {
  return format === "vtt" ? toVtt(cues) : toSrt(cues);
}

function defaultTimedFormat(
  mode: FormatMode,
  kind: SubtitleKind,
): "srt" | "vtt" {
  if (mode === "convert") {
    return kind === "vtt" ? "srt" : "vtt";
  }
  if (kind === "vtt") {
    return "vtt";
  }
  return "srt";
}

export function formatSubtitles(
  input: string,
  options: FormatOptions,
): FormatResult {
  const mode = options.mode;
  const parsed = parseSubtitles(input);
  let cues = parsed.cues;
  let kind = parsed.kind;
  let offsetMs: number | undefined;
  let wpm: number | undefined;

  if (mode === "time-transcript") {
    wpm = options.wpm && options.wpm > 0 ? options.wpm : DEFAULT_WPM;
    cues = transcriptToCues(input, { wpm });
    kind = "transcript";
  }

  if (mode === "shift") {
    const rawOffset = options.offset ?? "0";
    const trimmedOffset = rawOffset.trim();
    // Blank / omitted → zero shift; non-empty junk → honest error (no silent 0).
    const parsedOffset =
      trimmedOffset === "" ? 0 : parseOffsetMs(trimmedOffset);
    if (parsedOffset === null) {
      const outputFormat = asTimedFormat(
        options.targetFormat,
        defaultTimedFormat(mode, kind),
      );
      return {
        text: "",
        meta: {
          kind,
          cueCount: cues.length,
          mode,
          outputFormat,
        },
        error: `Invalid time offset “${rawOffset.trim()}”. Use +1.5s, -300ms, or 1:30.`,
      };
    }
    offsetMs = parsedOffset;
    cues =
      kind === "transcript" && cues.length === 0
        ? []
        : shiftCues(cues, offsetMs);
  }

  if (mode === "strip") {
    return {
      text: toPlainText(cues),
      meta: {
        kind,
        cueCount: cues.length,
        mode,
        outputFormat: "txt",
      },
    };
  }

  const outputFormat = asTimedFormat(
    options.targetFormat,
    defaultTimedFormat(mode, kind),
  );
  const text = serializeTimed(cues, outputFormat);

  if (mode === "convert") {
    return {
      text,
      meta: { kind, cueCount: cues.length, mode, outputFormat },
    };
  }

  if (mode === "time-transcript") {
    return {
      text,
      meta: {
        kind: "transcript",
        cueCount: cues.length,
        mode,
        outputFormat,
        wpm,
      },
    };
  }

  return {
    text,
    meta: {
      kind,
      cueCount: cues.length,
      mode,
      outputFormat,
      offsetMs,
    },
  };
}
