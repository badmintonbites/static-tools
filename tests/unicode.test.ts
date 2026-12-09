import { describe, expect, it } from "vitest";
import {
  collapseExcessBlankLines,
  normalizeNbsp,
  normalizeNewlines,
  stripInvisibleChars,
  trimTrailingSpacesPerLine,
} from "../src/lib/unicode";

describe("normalizeNewlines", () => {
  it("converts CRLF and CR to LF", () => {
    expect(normalizeNewlines("a\r\nb\rc")).toBe("a\nb\nc");
  });
});

describe("normalizeNbsp", () => {
  it("converts non-breaking spaces to regular spaces and counts them", () => {
    expect(normalizeNbsp("a\u00A0b\u202Fc")).toEqual({
      text: "a b c",
      replacedCount: 2,
    });
  });

  it("leaves normal spaces unchanged", () => {
    expect(normalizeNbsp("a b")).toEqual({ text: "a b", replacedCount: 0 });
  });
});

describe("stripInvisibleChars", () => {
  it("removes zero-width spaces and counts them", () => {
    const result = stripInvisibleChars("hello\u200Bworld\u200B");
    expect(result.text).toBe("helloworld");
    expect(result.removedCount).toBe(2);
  });

  it("removes BOM, soft hyphen, and bidi marks", () => {
    const input = "\uFEFFex\u00ADam\u200Eple\u200F";
    const result = stripInvisibleChars(input);
    expect(result.text).toBe("example");
    expect(result.removedCount).toBe(4);
  });

  it("preserves ZWJ and ZWNJ used by emoji and some scripts", () => {
    const emoji = "👨\u200D👩";
    const persian = "می\u200Cخواهم";
    expect(stripInvisibleChars(emoji)).toEqual({ text: emoji, removedCount: 0 });
    expect(stripInvisibleChars(persian)).toEqual({
      text: persian,
      removedCount: 0,
    });
  });

  it("returns zero count when nothing invisible is present", () => {
    const result = stripInvisibleChars("clean text");
    expect(result.text).toBe("clean text");
    expect(result.removedCount).toBe(0);
  });
});

describe("trimTrailingSpacesPerLine", () => {
  it("trims trailing spaces and tabs on each line", () => {
    expect(trimTrailingSpacesPerLine("a  \nb\t\n c ")).toBe("a\nb\n c");
  });

  it("preserves leading indentation", () => {
    expect(trimTrailingSpacesPerLine("  keep")).toBe("  keep");
  });
});

describe("collapseExcessBlankLines", () => {
  it("collapses 3+ blank lines to 2", () => {
    expect(collapseExcessBlankLines("a\n\n\n\nb")).toBe("a\n\nb");
  });

  it("leaves single and double blank lines alone", () => {
    expect(collapseExcessBlankLines("a\nb\n\nc")).toBe("a\nb\n\nc");
  });
});
