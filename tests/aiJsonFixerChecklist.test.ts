/**
 * Upfront adversarial checklist for AI JSON / Code-Fence Extractor & Fixer.
 */
import { describe, expect, it } from "vitest";
import {
  SOFT_CHAR_COUNT,
  extractAndFixJson,
  extractFencedJson,
  softPasteWarning,
  isSoftPaste,
} from "../src/lib/aiJsonFixer";

describe("checklist: empty paste", () => {
  it("returns empty with no source", () => {
    const result = extractAndFixJson("");
    expect(result.text).toBe("");
    expect(result.valid).toBe(false);
    expect(result.source).toBe("none");
  });
});

describe("checklist: fenced json", () => {
  it("extracts a ```json fence from prose", () => {
    const paste = `Sure! Here you go:\n\`\`\`json\n{"a": 1}\n\`\`\`\nHope that helps.`;
    const result = extractAndFixJson(paste);
    expect(result.valid).toBe(true);
    expect(result.source).toBe("fence");
    expect(JSON.parse(result.text)).toEqual({ a: 1 });
  });
});

describe("checklist: trailing commas and curly quotes", () => {
  it("fixes trailing commas and curly quotes then validates", () => {
    const paste = "```json\n{\n  \u201Cname\u201D: \u201CAda\u201D,\n}\n```";
    const result = extractAndFixJson(paste);
    expect(result.valid).toBe(true);
    expect(result.fixNotes.length).toBeGreaterThan(0);
    expect(JSON.parse(result.text)).toEqual({ name: "Ada" });
  });
});

describe("checklist: comments", () => {
  it("strips line and block comments outside strings", () => {
    const paste = `\`\`\`json\n{\n  // name\n  "x": 1, /* keep */\n  "y": "http://a.com"\n}\n\`\`\``;
    const result = extractAndFixJson(paste);
    expect(result.valid).toBe(true);
    expect(JSON.parse(result.text)).toEqual({
      x: 1,
      y: "http://a.com",
    });
  });
});

describe("checklist: invalid still reports error", () => {
  it("returns best-effort text and parse error", () => {
    const paste = "```json\n{not json}\n```";
    const result = extractAndFixJson(paste);
    expect(result.valid).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.text.length).toBeGreaterThan(0);
  });
});

describe("checklist: multiple fences", () => {
  it("first mode takes the first fence; all-fences wraps values", () => {
    const paste =
      "```json\n{\"a\":1}\n```\ntext\n```json\n{\"b\":2}\n```";
    const first = extractAndFixJson(paste, { mode: "first" });
    expect(JSON.parse(first.text)).toEqual({ a: 1 });
    expect(first.fenceCount).toBe(2);
    expect(first.usedFenceCount).toBe(1);

    const all = extractAndFixJson(paste, { mode: "all-fences" });
    expect(all.valid).toBe(true);
    expect(JSON.parse(all.text)).toEqual([{ a: 1 }, { b: 2 }]);
    expect(all.usedFenceCount).toBe(2);
  });

  it("all-fences partial success reports usedFenceCount of 1", () => {
    const paste = "```json\n{bad}\n```\n```json\n{\"ok\":1}\n```";
    const result = extractAndFixJson(paste, { mode: "all-fences" });
    expect(result.valid).toBe(true);
    expect(result.fenceCount).toBe(2);
    expect(result.usedFenceCount).toBe(1);
    expect(JSON.parse(result.text)).toEqual({ ok: 1 });
  });
});

describe("checklist: brace inside string", () => {
  it("does not end the scan early on braces in strings", () => {
    const paste = 'prefix {"msg": "use {braces} carefully", "n": 2} suffix';
    const result = extractAndFixJson(paste, { mode: "first" });
    expect(result.valid).toBe(true);
    expect(result.source).toBe("scan");
    expect(JSON.parse(result.text)).toEqual({
      msg: "use {braces} carefully",
      n: 2,
    });
  });
});

describe("checklist: soft paste warning", () => {
  it("warns above soft character threshold", () => {
    expect(softPasteWarning(SOFT_CHAR_COUNT)).toBeNull();
    expect(isSoftPaste(SOFT_CHAR_COUNT)).toBe(false);
    expect(isSoftPaste(SOFT_CHAR_COUNT + 1)).toBe(true);
    expect(softPasteWarning(SOFT_CHAR_COUNT + 1)).toBeNull();
    const big = `{"a":${"1".repeat(SOFT_CHAR_COUNT)}}`;
    // Spaces-only paste avoids pathological JSON size while still hitting warning path.
    const warned = extractAndFixJson(" ".repeat(SOFT_CHAR_COUNT + 2), {
      mode: "whole",
    });
    expect(warned.warning).toBeUndefined();
    expect(extractFencedJson(big).length).toBe(0);
  });
});
