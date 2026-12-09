import { describe, expect, it } from "vitest";
import {
  formatSrtTime,
  formatSubtitles,
  formatVttTime,
  isRejectedMediaFilename,
  padMs,
  parseOffsetMs,
  parseSubtitles,
  parseTimestampMs,
  shiftCues,
  toPlainText,
  toSrt,
  toVtt,
  transcriptToCues,
} from "../src/lib/subtitleFormatter";

describe("padMs", () => {
  it("pads 1–3 digit fractions and empty to zero", () => {
    expect(padMs("")).toBe(0);
    expect(padMs("5")).toBe(500);
    expect(padMs("12")).toBe(120);
    expect(padMs("123")).toBe(123);
    expect(padMs("1234")).toBe(123);
  });
});

describe("parseTimestampMs", () => {
  it("parses SRT commas and VTT dots including hourless", () => {
    expect(parseTimestampMs("00:00:01,000")).toBe(1000);
    expect(parseTimestampMs("00:00:01.000")).toBe(1000);
    expect(parseTimestampMs("01:02.500")).toBe(62_500);
    expect(parseTimestampMs("1:02:03.4")).toBe(3_723_400);
    expect(parseTimestampMs("00:00:01,12")).toBe(1120);
    expect(parseTimestampMs("nope")).toBeNull();
  });
});

describe("format times", () => {
  it("formats SRT and VTT and clamps negatives", () => {
    expect(formatSrtTime(1500)).toBe("00:00:01,500");
    expect(formatVttTime(1500)).toBe("00:00:01.500");
    expect(formatSrtTime(-10)).toBe("00:00:00,000");
    expect(formatVttTime(3_723_456)).toBe("01:02:03.456");
  });
});

describe("parseOffsetMs", () => {
  it("returns null for empty or garbage", () => {
    expect(parseOffsetMs(undefined)).toBeNull();
    expect(parseOffsetMs("")).toBeNull();
    expect(parseOffsetMs("  ")).toBeNull();
    expect(parseOffsetMs("abc")).toBeNull();
  });

  it("parses bare numbers as milliseconds", () => {
    expect(parseOffsetMs("1500")).toBe(1500);
    expect(parseOffsetMs("-200")).toBe(-200);
  });

  it("parses seconds with unit", () => {
    expect(parseOffsetMs("1.5s")).toBe(1500);
    expect(parseOffsetMs("+2 sec")).toBe(2000);
    expect(parseOffsetMs("300ms")).toBe(300);
  });

  it("parses negative clock offsets", () => {
    expect(parseOffsetMs("-1:30")).toBe(-90_000);
  });
});

describe("serializers", () => {
  it("handles empty cue lists", () => {
    expect(toSrt([])).toBe("");
    expect(toVtt([])).toBe("WEBVTT\n");
    expect(toPlainText([])).toBe("");
  });

  it("emits VTT cue ids when present", () => {
    const out = toVtt([
      { startMs: 0, endMs: 1000, text: "Hi", id: "intro" },
    ]);
    expect(out).toContain("intro\n00:00:00.000 --> 00:00:01.000\nHi");
  });
});

describe("formatSubtitles modes", () => {
  const srt = `1
00:00:01,000 --> 00:00:02,000
Hi
`;

  it("defaults convert target to the other format", () => {
    expect(
      formatSubtitles(srt, { mode: "convert" }).meta.outputFormat,
    ).toBe("vtt");
    expect(
      formatSubtitles(`WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi\n`, {
        mode: "convert",
      }).meta.outputFormat,
    ).toBe("srt");
  });

  it("honors explicit targetFormat including txt coerced via asTimedFormat fallback", () => {
    expect(
      formatSubtitles(srt, { mode: "convert", targetFormat: "srt" }).meta
        .outputFormat,
    ).toBe("srt");
    expect(
      formatSubtitles(srt, { mode: "convert", targetFormat: "txt" }).meta
        .outputFormat,
    ).toBe("vtt");
  });

  it("shift on empty transcript yields empty text", () => {
    const out = formatSubtitles("just words", {
      mode: "shift",
      offset: "+1s",
    });
    expect(out.text).toBe("");
    expect(out.meta.cueCount).toBe(0);
  });

  it("shift without offset uses zero", () => {
    const out = formatSubtitles(srt, { mode: "shift" });
    expect(out.text).toContain("00:00:01,000 --> 00:00:02,000");
    expect(out.meta.offsetMs).toBe(0);
  });

  it("shift with unparsable offset returns an error (no silent zero)", () => {
    const out = formatSubtitles(srt, { mode: "shift", offset: "nope" });
    expect(out.error).toMatch(/Invalid time offset/);
    expect(out.text).toBe("");
    expect(out.meta.offsetMs).toBeUndefined();
  });

  it("shift with blank offset treats as zero", () => {
    const out = formatSubtitles(srt, { mode: "shift", offset: "   " });
    expect(out.error).toBeUndefined();
    expect(out.meta.offsetMs).toBe(0);
    expect(out.text).toContain("00:00:01,000 --> 00:00:02,000");
  });

  it("preserves VTT on shift when kind is vtt", () => {
    const vtt = `WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi\n`;
    const out = formatSubtitles(vtt, { mode: "shift", offset: "100ms" });
    expect(out.meta.outputFormat).toBe("vtt");
    expect(out.text).toContain("00:00:01.100 --> 00:00:02.100");
  });

  it("time-transcript defaults to srt and 160 wpm", () => {
    const out = formatSubtitles("Hello world.", { mode: "time-transcript" });
    expect(out.meta.outputFormat).toBe("srt");
    expect(out.meta.wpm).toBe(160);
    expect(out.text).toMatch(/^1\n/);
  });

  it("time-transcript respects wpm and vtt target", () => {
    const out = formatSubtitles("Hello world.", {
      mode: "time-transcript",
      wpm: 120,
      targetFormat: "vtt",
    });
    expect(out.meta.wpm).toBe(120);
    expect(out.meta.outputFormat).toBe("vtt");
  });
});

describe("detect edge kinds", () => {
  it("classifies comma cue lines without indexes as srt", () => {
    const noIndex = `00:00:01,000 --> 00:00:02,000\nHi\n`;
    expect(parseSubtitles(noIndex).kind).toBe("srt");
  });

  it("classifies hourless arrows as vtt", () => {
    const hourless = `00:01.000 --> 00:02.000\nHi\n`;
    expect(parseSubtitles(hourless).kind).toBe("vtt");
    expect(parseSubtitles(hourless).cues[0]?.text).toBe("Hi");
  });

  it("falls back to srt for arrow text without parseable times", () => {
    expect(parseSubtitles("foo --> bar\n").kind).toBe("srt");
    expect(parseSubtitles("foo --> bar\n").cues).toHaveLength(0);
  });

  it("skips REGION blocks and WEBVTT header metadata", () => {
    const vtt = `WEBVTT
Kind: captions

REGION
id:fred

00:00:01.000 --> 00:00:02.000
Hi
`;
    expect(parseSubtitles(vtt).cues).toHaveLength(1);
  });

  it("parses a bare WEBVTT header with no trailing blank or cues", () => {
    expect(parseSubtitles("WEBVTT").cues).toHaveLength(0);
    expect(parseSubtitles("WEBVTT").kind).toBe("vtt");
  });

  it("stops when an id line is at EOF after a valid cue", () => {
    const input = `1
00:00:01,000 --> 00:00:02,000
Hi

2`;
    expect(parseSubtitles(input).cues).toHaveLength(1);
  });

  it("skips orphan non-time lines after an id", () => {
    const messy = `label
not-a-time
00:00:01,000 --> 00:00:02,000
ok
`;
    const { cues } = parseSubtitles(messy);
    expect(cues.some((c) => c.text === "ok")).toBe(true);
  });

  it("skips cue lines whose captured times fail to parse", () => {
    // Hourless + comma matches the cue line regex but not timestamp parsers.
    const odd = `00:01,000 --> 00:02,000\nHi\n`;
    expect(parseSubtitles(odd).cues).toHaveLength(0);
  });
});

describe("shiftCues", () => {
  it("ensures end is never before start", () => {
    const out = shiftCues([{ startMs: 50, endMs: 40, text: "x" }], 0);
    expect(out[0]!.endMs).toBeGreaterThanOrEqual(out[0]!.startMs);
  });
});

describe("transcript splitting", () => {
  it("splits sentences when no blank lines", () => {
    const cues = transcriptToCues("Hello there. Next one!", { wpm: 200 });
    expect(cues.length).toBe(2);
  });

  it("uses default wpm when invalid and returns empty for blank", () => {
    const cues = transcriptToCues("One two three four", { wpm: 0 });
    expect(cues[0]!.endMs - cues[0]!.startMs).toBe(1500);
    expect(transcriptToCues("   \n")).toEqual([]);
  });

  it("keeps a single block without sentence punctuation", () => {
    expect(transcriptToCues("no stop").map((c) => c.text)).toEqual([
      "no stop",
    ]);
  });
});

describe("isRejectedMediaFilename", () => {
  it("handles whitespace", () => {
    expect(isRejectedMediaFilename("  song.flac ")).toBe(true);
    expect(isRejectedMediaFilename("doc.vtt")).toBe(false);
  });
});
