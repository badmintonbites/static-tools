/**
 * Upfront adversarial checklist for Subtitle Cleaner / Shifter / Formatter.
 * Freeze behavior classes here so we don't discover holes serially.
 */
import { describe, expect, it } from "vitest";
import {
  formatSubtitles,
  isRejectedMediaFilename,
  parseOffsetMs,
  parseSubtitles,
  shiftCues,
  toPlainText,
  toSrt,
  toVtt,
  transcriptToCues,
  type Cue,
} from "../src/lib/subtitleFormatter";

const SRT_SAMPLE = `1
00:00:01,000 --> 00:00:04,000
Hello
world

2
00:00:05,500 --> 00:00:07,000
Second cue
`;

const VTT_SAMPLE = `WEBVTT

00:00:01.000 --> 00:00:04.000
Hello
world

cue-2
00:00:05.500 --> 00:00:07.000
Second cue
`;

describe("checklist: detect kind", () => {
  it("detects SRT from classic comma timestamps and indexes", () => {
    expect(parseSubtitles(SRT_SAMPLE).kind).toBe("srt");
    expect(parseSubtitles(SRT_SAMPLE).cues).toHaveLength(2);
  });

  it("detects VTT from WEBVTT header and dot timestamps", () => {
    expect(parseSubtitles(VTT_SAMPLE).kind).toBe("vtt");
    expect(parseSubtitles(VTT_SAMPLE).cues).toHaveLength(2);
  });

  it("detects plain transcript when no cue arrows", () => {
    const result = parseSubtitles("Hello there.\n\nAnother paragraph.");
    expect(result.kind).toBe("transcript");
    expect(result.cues).toHaveLength(0);
  });

  it("strips BOM and normalizes CRLF before detect/parse", () => {
    const bomCrlf = `\uFEFF1\r\n00:00:01,000 --> 00:00:02,000\r\nHi\r\n`;
    const result = parseSubtitles(bomCrlf);
    expect(result.kind).toBe("srt");
    expect(result.cues[0]?.text).toBe("Hi");
  });
});

describe("checklist: parse multi-line cues", () => {
  it("preserves internal line breaks in cue text", () => {
    const { cues } = parseSubtitles(SRT_SAMPLE);
    expect(cues[0]?.text).toBe("Hello\nworld");
    expect(cues[0]?.startMs).toBe(1000);
    expect(cues[0]?.endMs).toBe(4000);
  });

  it("parses optional VTT cue ids", () => {
    const { cues } = parseSubtitles(VTT_SAMPLE);
    expect(cues[1]?.id).toBe("cue-2");
    expect(cues[1]?.text).toBe("Second cue");
  });
});

describe("checklist: strip timestamps", () => {
  it("removes indexes and times into plain paragraphs", () => {
    expect(toPlainText(parseSubtitles(SRT_SAMPLE).cues)).toBe(
      "Hello\nworld\n\nSecond cue",
    );
    expect(
      formatSubtitles(SRT_SAMPLE, { mode: "strip" }).text,
    ).toBe("Hello\nworld\n\nSecond cue");
  });
});

describe("checklist: shift times", () => {
  it("parses signed offsets in s, ms, and m:ss forms", () => {
    expect(parseOffsetMs("+1.5s")).toBe(1500);
    expect(parseOffsetMs("-300ms")).toBe(-300);
    expect(parseOffsetMs("2:00")).toBe(120_000);
    expect(parseOffsetMs("+00:00:01.500")).toBe(1500);
  });

  it("shifts forward and clamps negative times at zero", () => {
    const cues = parseSubtitles(SRT_SAMPLE).cues;
    const forward = shiftCues(cues, 1500);
    expect(forward[0]?.startMs).toBe(2500);
    expect(forward[0]?.endMs).toBe(5500);

    const back = shiftCues(cues, -300);
    expect(back[0]?.startMs).toBe(700);
    expect(back[0]?.endMs).toBe(3700);

    const clamped = shiftCues(
      [{ startMs: 100, endMs: 200, text: "x" }],
      -500,
    );
    expect(clamped[0]?.startMs).toBe(0);
    expect(clamped[0]?.endMs).toBe(0);
  });

  it("formatSubtitles shift mode applies offset and keeps format", () => {
    const out = formatSubtitles(SRT_SAMPLE, {
      mode: "shift",
      offset: "+1.5s",
    });
    expect(out.text).toContain("00:00:02,500 --> 00:00:05,500");
    expect(out.meta.offsetMs).toBe(1500);
    expect(out.meta.outputFormat).toBe("srt");
  });

  it("rejects unparsable shift offsets instead of silently using zero", () => {
    const out = formatSubtitles(SRT_SAMPLE, {
      mode: "shift",
      offset: "banana",
    });
    expect(out.error).toMatch(/Invalid time offset/);
    expect(out.text).toBe("");
  });
});

describe("checklist: convert SRT ↔ VTT", () => {
  it("converts SRT to VTT with WEBVTT header and dot times", () => {
    const out = formatSubtitles(SRT_SAMPLE, {
      mode: "convert",
      targetFormat: "vtt",
    });
    expect(out.text.startsWith("WEBVTT\n")).toBe(true);
    expect(out.text).toContain("00:00:01.000 --> 00:00:04.000");
    expect(out.text).not.toMatch(/^1$/m);
    expect(out.meta.outputFormat).toBe("vtt");
  });

  it("converts VTT to SRT with indexes and comma times", () => {
    const out = formatSubtitles(VTT_SAMPLE, {
      mode: "convert",
      targetFormat: "srt",
    });
    expect(out.text).toMatch(/^1\n/);
    expect(out.text).toContain("00:00:01,000 --> 00:00:04,000");
    expect(out.meta.outputFormat).toBe("srt");
  });

  it("round-trips times and text stably", () => {
    const asVtt = toVtt(parseSubtitles(SRT_SAMPLE).cues);
    const back = parseSubtitles(asVtt);
    expect(back.kind).toBe("vtt");
    const asSrt = toSrt(back.cues);
    const final = parseSubtitles(asSrt);
    expect(final.cues.map((c) => ({ ...c, id: undefined }))).toEqual(
      parseSubtitles(SRT_SAMPLE).cues.map((c) => ({ ...c, id: undefined })),
    );
  });
});

describe("checklist: malformed empty whitespace", () => {
  it("handles empty and whitespace-only input", () => {
    expect(parseSubtitles("").kind).toBe("transcript");
    expect(parseSubtitles("   \n\n  ").cues).toHaveLength(0);
    const empty = formatSubtitles("   ", { mode: "strip" });
    expect(empty.text).toBe("");
    expect(empty.meta.cueCount).toBe(0);
  });

  it("skips broken cue blocks without throwing", () => {
    const messy = `1
not-a-timestamp
orphan text

2
00:00:01,000 --> 00:00:02,000
ok
`;
    const { cues } = parseSubtitles(messy);
    expect(cues).toHaveLength(1);
    expect(cues[0]?.text).toBe("ok");
  });
});

describe("checklist: VTT note/style blocks", () => {
  it("ignores NOTE and STYLE blocks while parsing cues", () => {
    const vtt = `WEBVTT

NOTE
This is a comment

STYLE
::cue { color: red; }

00:00:01.000 --> 00:00:02.000
Keep me
`;
    const { cues } = parseSubtitles(vtt);
    expect(cues).toHaveLength(1);
    expect(cues[0]?.text).toBe("Keep me");
  });

  it("drops cue settings lines (align/position) from serialized output", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:02.000 align:start line:90%
Hello
`;
    const { cues } = parseSubtitles(vtt);
    expect(cues[0]?.text).toBe("Hello");
    expect(toVtt(cues)).not.toContain("align:start");
  });
});

describe("checklist: transcript to timed captions", () => {
  it("splits blank-line paragraphs and times at 160 WPM", () => {
    const text = "One two three four.\n\nFive six.";
    const cues = transcriptToCues(text, { wpm: 160 });
    expect(cues.length).toBe(2);
    expect(cues[0]?.text).toBe("One two three four.");
    // 4 words at 160 WPM → 1.5s, but min cue is 1.0s; 4 words = 1500ms
    expect(cues[0]?.endMs - cues[0]!.startMs).toBe(1500);
    expect(cues[1]?.startMs).toBe(cues[0]?.endMs);
  });

  it("caps long sentences at max 7.0s and floors at min 1.0s", () => {
    const short = transcriptToCues("Hi.", { wpm: 160 });
    expect(short[0]!.endMs - short[0]!.startMs).toBe(1000);

    const many = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" ");
    const long = transcriptToCues(many, { wpm: 160 });
    expect(long[0]!.endMs - long[0]!.startMs).toBe(7000);
  });

  it("formatSubtitles time-transcript emits chosen format", () => {
    const out = formatSubtitles("Hello world.\n\nNext line.", {
      mode: "time-transcript",
      targetFormat: "vtt",
      wpm: 160,
    });
    expect(out.text.startsWith("WEBVTT\n")).toBe(true);
    expect(out.meta.wpm).toBe(160);
    expect(out.meta.outputFormat).toBe("vtt");
    expect(out.meta.cueCount).toBe(2);
  });
});

describe("checklist: reject binary media filenames", () => {
  it("flags audio/video extensions for UI rejection", () => {
    expect(isRejectedMediaFilename("talk.mp3")).toBe(true);
    expect(isRejectedMediaFilename("clip.MP4")).toBe(true);
    expect(isRejectedMediaFilename("a.wav")).toBe(true);
    expect(isRejectedMediaFilename("a.mov")).toBe(true);
    expect(isRejectedMediaFilename("a.mkv")).toBe(true);
    expect(isRejectedMediaFilename("a.webm")).toBe(true);
    expect(isRejectedMediaFilename("subs.srt")).toBe(false);
    expect(isRejectedMediaFilename("notes.txt")).toBe(false);
  });
});

describe("checklist: shift overlapping / preserve cue text", () => {
  it("keeps cue order and text when shifts would overlap", () => {
    const cues: Cue[] = [
      { startMs: 0, endMs: 1000, text: "A" },
      { startMs: 800, endMs: 1800, text: "B" },
    ];
    const shifted = shiftCues(cues, 100);
    expect(shifted.map((c) => c.text)).toEqual(["A", "B"]);
    expect(shifted[0]!.endMs).toBeGreaterThan(shifted[0]!.startMs);
  });
});

describe("gap iter 2: HTML entities and voice spans", () => {
  it("preserves HTML entities and basic tags in cue text", () => {
    const srt = `1
00:00:01,000 --> 00:00:02,000
Tom &amp; Jerry &lt;3
`;
    const { cues } = parseSubtitles(srt);
    expect(cues[0]?.text).toBe("Tom &amp; Jerry &lt;3");
    expect(toVtt(cues)).toContain("Tom &amp; Jerry &lt;3");
  });

  it("keeps VTT voice spans in cue text on convert", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:02.000
<v Stephen>Text with voice
`;
    const out = formatSubtitles(vtt, { mode: "convert", targetFormat: "srt" });
    expect(out.text).toContain("<v Stephen>Text with voice");
  });
});

describe("gap iter 3: long hours and hourless VTT", () => {
  it("parses SRT hours beyond 99", () => {
    const srt = `1
100:00:01,000 --> 100:00:02,500
Long
`;
    const { cues } = parseSubtitles(srt);
    expect(cues[0]?.startMs).toBe(100 * 3_600_000 + 1000);
    expect(toSrt(cues)).toContain("100:00:01,000 --> 100:00:02,500");
  });

  it("round-trips hourless VTT times via full HH:MM:SS.mmm output", () => {
    const vtt = `00:01.500 --> 00:02.000\nHi\n`;
    const parsed = parseSubtitles(vtt);
    expect(parsed.kind).toBe("vtt");
    expect(parsed.cues[0]?.startMs).toBe(1500);
    expect(toVtt(parsed.cues)).toContain("00:00:01.500 --> 00:00:02.000");
  });
});
