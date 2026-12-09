import { describe, expect, it } from "vitest";
import {
  classifyCodePoint,
  escapeHtml,
  inspectHiddenChars,
  stripHiddenChars,
  toHex,
} from "../src/lib/hiddenCharInspector";

describe("toHex", () => {
  it("formats code points as U+XXXX", () => {
    expect(toHex(0x200b)).toBe("U+200B");
    expect(toHex(0xfeff)).toBe("U+FEFF");
    expect(toHex(0x7)).toBe("U+0007");
  });
});

describe("escapeHtml", () => {
  it("escapes markup characters", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;",
    );
  });
});

describe("classifyCodePoint", () => {
  it("classifies zero-width, bidi, joiners, and special spaces", () => {
    expect(classifyCodePoint(0x200b)?.category).toBe("zeroWidth");
    expect(classifyCodePoint(0x200e)?.category).toBe("bidi");
    expect(classifyCodePoint(0x200d)?.category).toBe("joiner");
    expect(classifyCodePoint(0x200d)?.stripSafe).toBe(false);
    expect(classifyCodePoint(0x00a0)?.category).toBe("specialSpace");
    expect(classifyCodePoint(0x00a0)?.stripSafe).toBe(true);
  });

  it("classifies C0 controls and other format marks", () => {
    expect(classifyCodePoint(0x00)?.category).toBe("control");
    expect(classifyCodePoint(0x7f)?.category).toBe("control");
    expect(classifyCodePoint(0x0b)?.category).toBe("control");
    expect(classifyCodePoint(0xfe0f)?.category).toBe("format");
    expect(classifyCodePoint(0xfe0f)?.stripSafe).toBe(false);
    expect(classifyCodePoint(0x2061)?.category).toBe("format");
    expect(classifyCodePoint(0x180b)?.category).toBe("format");
  });

  it("returns null for ordinary text", () => {
    expect(classifyCodePoint("A".codePointAt(0)!)).toBeNull();
    expect(classifyCodePoint(" ".codePointAt(0)!)).toBeNull();
    expect(classifyCodePoint("\n".codePointAt(0)!)).toBeNull();
    expect(classifyCodePoint("\t".codePointAt(0)!)).toBeNull();
  });
});

describe("inspectHiddenChars", () => {
  it("handles empty input", () => {
    const result = inspectHiddenChars("");
    expect(result.totalCount).toBe(0);
    expect(result.annotatedHtml).toBe("");
    expect(result.cleanedText).toBe("");
    expect(result.reportText).toContain("Paste text");
  });

  it("returns clean report when nothing hidden", () => {
    const result = inspectHiddenChars("Hello world");
    expect(result.totalCount).toBe(0);
    expect(result.annotatedHtml).toBe("Hello world");
    expect(result.reportText).toBe(
      "No hidden or special Unicode characters found.",
    );
  });

  it("highlights ZWSP with marks and inventories counts", () => {
    const result = inspectHiddenChars("Hi\u200Bthere\u200B");
    expect(result.totalCount).toBe(2);
    expect(result.stripSafeCount).toBe(2);
    expect(result.inventory).toHaveLength(1);
    expect(result.inventory[0]).toMatchObject({
      hex: "U+200B",
      shortLabel: "ZWSP",
      count: 2,
      stripSafe: true,
    });
    expect(result.annotatedHtml).toContain('class="hidden-mark hidden-mark--zeroWidth"');
    expect(result.annotatedHtml).toContain("ZWSP");
    expect(result.annotatedHtml).toContain("Hi");
    expect(result.annotatedHtml).toContain("there");
    expect(result.cleanedText).toBe("Hithere");
    expect(result.reportText).toContain("U+200B");
    expect(result.reportText).toContain("×2");
  });

  it("flags ZWJ as keep-not-strip and still highlights it", () => {
    const result = inspectHiddenChars("👨\u200D👩");
    expect(result.totalCount).toBe(1);
    expect(result.stripSafeCount).toBe(0);
    expect(result.findings[0].shortLabel).toBe("ZWJ");
    expect(result.findings[0].stripSafe).toBe(false);
    expect(result.cleanedText).toBe("👨\u200D👩");
    expect(result.reportText).toContain("keep (script/emoji)");
  });

  it("normalizes NBSP in cleaned text and highlights it", () => {
    const result = inspectHiddenChars("a\u00A0b");
    expect(result.totalCount).toBe(1);
    expect(result.annotatedHtml).toContain("NBSP");
    expect(result.cleanedText).toBe("a b");
  });

  it("escapes visible HTML and preserves newlines as br", () => {
    const result = inspectHiddenChars("<tag>\n&");
    expect(result.annotatedHtml).toContain("&lt;tag&gt;");
    expect(result.annotatedHtml).toContain("<br>");
    expect(result.annotatedHtml).toContain("&amp;");
  });

  it("sorts inventory by count then code point", () => {
    const result = inspectHiddenChars("\u200B\u00A0\u200B\u200E");
    expect(result.inventory[0].hex).toBe("U+200B");
    expect(result.inventory[0].count).toBe(2);
    const rest = result.inventory.slice(1).map((r) => r.hex);
    expect(rest).toEqual(["U+00A0", "U+200E"]);
  });

  it("records positions for each finding", () => {
    const result = inspectHiddenChars("a\u200Bb\uFEFF");
    expect(result.findings.map((f) => f.index)).toEqual([1, 3]);
    expect(result.reportText).toContain("Positions");
    expect(result.reportText).toContain("- 1: U+200B");
  });

  it("detects bidi overrides and BOM", () => {
    const result = inspectHiddenChars("\uFEFFx\u202Ey");
    expect(result.findings.map((f) => f.shortLabel)).toEqual(["BOM", "RLO"]);
    expect(result.stripSafeCount).toBe(2);
    expect(result.cleanedText).toBe("xy");
  });

  it("detects control characters as not strip-safe", () => {
    const result = inspectHiddenChars("a\u0000b");
    expect(result.totalCount).toBe(1);
    expect(result.findings[0].category).toBe("control");
    expect(result.findings[0].stripSafe).toBe(false);
    expect(result.stripSafeCount).toBe(0);
    expect(result.annotatedHtml).toContain("CTRL");
    expect(result.cleanedText).toBe("a\u0000b");
  });
});

describe("stripHiddenChars", () => {
  it("strips invisibles and normalizes NBSP", () => {
    expect(stripHiddenChars("a\u200B\u00A0b")).toEqual({
      text: "a b",
      removedCount: 2,
    });
  });

  it("preserves ZWJ", () => {
    expect(stripHiddenChars("👨\u200D👩").text).toBe("👨\u200D👩");
  });
});
