import { describe, expect, it } from "vitest";
import {
  SOFT_CHAR_COUNT,
  diffPrompts,
  softPasteWarning,
  isSoftPaste,
} from "../src/lib/promptDiff";

describe("checklist: empty / one-sided", () => {
  it("both empty → empty result", () => {
    const result = diffPrompts("", "");
    expect(result.text).toBe("");
    expect(result.added).toBe(0);
  });

  it("one side empty → empty text (honest both-sides required)", () => {
    expect(diffPrompts("hello", "").text).toBe("");
    expect(diffPrompts("", "hello").text).toBe("");
  });
});

describe("checklist: line diff", () => {
  it("reports added removed unchanged", () => {
    const result = diffPrompts("a\nb\nc", "a\nx\nc");
    expect(result.unchanged).toBe(2);
    expect(result.removed).toBe(1);
    expect(result.added).toBe(1);
    expect(result.text).toContain("-b");
    expect(result.text).toContain("+x");
  });
});

describe("checklist: trailing whitespace", () => {
  it("ignores trailing ws by default", () => {
    const result = diffPrompts("hello  ", "hello");
    expect(result.unchanged).toBe(1);
    expect(result.added + result.removed).toBe(0);
  });
});

describe("checklist: soft warning", () => {
  it("warns on large combined paste", () => {
    expect(softPasteWarning(SOFT_CHAR_COUNT)).toBeNull();
    expect(isSoftPaste(SOFT_CHAR_COUNT)).toBe(false);
    expect(isSoftPaste(SOFT_CHAR_COUNT + 1)).toBe(true);
    const big = "a".repeat(SOFT_CHAR_COUNT / 2 + 2);
    expect(diffPrompts(big, big).warning).toBeUndefined();
  });
});
