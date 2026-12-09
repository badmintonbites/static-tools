/**
 * Upfront adversarial checklist for Hidden Char Inspector.
 */
import { describe, expect, it } from "vitest";
import {
  classifyCodePoint,
  inspectHiddenChars,
  stripHiddenChars,
} from "../src/lib/hiddenCharInspector";

describe("checklist: empty and clean text", () => {
  it("prompts on empty paste and reports clean ordinary text", () => {
    const empty = inspectHiddenChars("");
    expect(empty.totalCount).toBe(0);
    expect(empty.reportText).toMatch(/Paste text/i);

    const clean = inspectHiddenChars("Hello world");
    expect(clean.totalCount).toBe(0);
    expect(clean.cleanedText).toBe("Hello world");
    expect(clean.reportText).toBe(
      "No hidden or special Unicode characters found.",
    );
  });
});

describe("checklist: ZWSP strip", () => {
  it("inventories and removes zero-width spaces", () => {
    const result = inspectHiddenChars("Hi\u200Bthere\u200B");
    expect(result.totalCount).toBe(2);
    expect(result.stripSafeCount).toBe(2);
    expect(result.inventory[0]).toMatchObject({
      hex: "U+200B",
      shortLabel: "ZWSP",
      count: 2,
      stripSafe: true,
    });
    expect(result.cleanedText).toBe("Hithere");
    expect(stripHiddenChars("Hi\u200Bthere").text).toBe("Hithere");
  });
});

describe("checklist: ZWJ and ZWNJ keep", () => {
  it("highlights joiners but keeps them after strip", () => {
    const zwj = "👨\u200D👩";
    const zwnj = "a\u200Cb";

    const zwjResult = inspectHiddenChars(zwj);
    expect(zwjResult.findings.some((f) => f.shortLabel === "ZWJ")).toBe(true);
    expect(zwjResult.findings.find((f) => f.shortLabel === "ZWJ")?.stripSafe).toBe(
      false,
    );
    expect(zwjResult.cleanedText).toContain("\u200D");

    const zwnjResult = inspectHiddenChars(zwnj);
    expect(zwnjResult.findings.some((f) => f.shortLabel === "ZWNJ")).toBe(true);
    expect(zwnjResult.cleanedText).toBe("a\u200Cb");
  });
});

describe("checklist: NBSP normalize", () => {
  it("inventories NBSP and normalizes to a regular space", () => {
    const result = inspectHiddenChars("a\u00A0b");
    expect(result.totalCount).toBe(1);
    expect(result.inventory[0]).toMatchObject({
      hex: "U+00A0",
      shortLabel: "NBSP",
      stripSafe: true,
    });
    expect(result.cleanedText).toBe("a b");
  });
});

describe("checklist: bidi and BOM strip", () => {
  it("removes BOM and bidi overrides from cleaned text", () => {
    const result = inspectHiddenChars("\uFEFFstart\u202Eend");
    expect(result.totalCount).toBeGreaterThanOrEqual(2);
    expect(result.cleanedText).toBe("startend");
    expect(result.cleanedText).not.toContain("\uFEFF");
    expect(result.cleanedText).not.toContain("\u202E");
  });
});

describe("checklist: inventory sort", () => {
  it("sorts by count descending then code point", () => {
    // Two ZWSP, one NBSP → ZWSP first
    const result = inspectHiddenChars("\u200Bx\u00A0y\u200B");
    expect(result.inventory[0].hex).toBe("U+200B");
    expect(result.inventory[0].count).toBe(2);
    expect(result.inventory[1].hex).toBe("U+00A0");
    expect(result.inventory[1].count).toBe(1);
  });
});

describe("checklist: C0 classify vs strip honesty", () => {
  it("highlights C0 as keep (not strip-safe) and leaves it after strip", () => {
    expect(classifyCodePoint(0x00)?.stripSafe).toBe(false);
    expect(classifyCodePoint(0x00)?.category).toBe("control");

    const result = inspectHiddenChars("a\u0000b");
    expect(result.totalCount).toBe(1);
    expect(result.findings[0]?.stripSafe).toBe(false);
    expect(result.stripSafeCount).toBe(0);
    // Strip baseline matches unicode.ts — C0 stays.
    expect(result.cleanedText).toBe("a\u0000b");
    expect(stripHiddenChars("a\u0000b").text).toBe("a\u0000b");
  });
});

describe("checklist: other format marks kept", () => {
  it("keeps variation selectors and other format marks after strip", () => {
    const src = "☺\uFE0F";
    const result = inspectHiddenChars(src);
    expect(result.findings.some((f) => f.category === "format")).toBe(true);
    expect(result.findings.find((f) => f.hex === "U+FE0F")?.stripSafe).toBe(
      false,
    );
    expect(result.cleanedText).toContain("\uFE0F");
  });
});
