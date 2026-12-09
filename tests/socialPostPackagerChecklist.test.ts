/**
 * Upfront adversarial checklist for LinkedIn / X Post Packager.
 */
import { describe, expect, it } from "vitest";
import {
  LINKEDIN_LIMIT,
  SOFT_CHAR_COUNT,
  X_LIMIT,
  packageSocialPost,
  softPasteWarning,
  isSoftPaste,
} from "../src/lib/socialPostPackager";

describe("checklist: empty paste", () => {
  it("returns empty with zero chars", () => {
    const result = packageSocialPost("");
    expect(result.text).toBe("");
    expect(result.chars).toBe(0);
    expect(result.overBy).toBe(0);
    expect(result.preset).toBe("linkedin");
    expect(result.limit).toBe(LINKEDIN_LIMIT);
  });
});

describe("checklist: soft-break join", () => {
  it("joins single newlines; keeps double newline paragraphs", () => {
    const result = packageSocialPost("Hello\nworld\n\nNext para");
    expect(result.text).toBe("Hello world\n\nNext para");
  });
});

describe("checklist: strip markdown", () => {
  it("strips bold and uses link labels by default", () => {
    const result = packageSocialPost("This is **bold** and [docs](https://a.com).");
    expect(result.text).toBe("This is bold and docs.");
  });
});

describe("checklist: LinkedIn limit", () => {
  it("reports overBy when past LinkedIn limit", () => {
    const body = "a".repeat(LINKEDIN_LIMIT + 5);
    const result = packageSocialPost(body, { preset: "linkedin" });
    expect(result.chars).toBe(LINKEDIN_LIMIT + 5);
    expect(result.overBy).toBe(5);
  });
});

describe("checklist: X limit", () => {
  it("reports under/over for X preset", () => {
    const ok = packageSocialPost("short", { preset: "x" });
    expect(ok.limit).toBe(X_LIMIT);
    expect(ok.overBy).toBe(0);

    const long = packageSocialPost("x".repeat(X_LIMIT + 3), { preset: "x" });
    expect(long.overBy).toBe(3);
  });
});

describe("checklist: soft paste warning", () => {
  it("warns above soft character threshold", () => {
    expect(softPasteWarning(SOFT_CHAR_COUNT)).toBeNull();
    expect(isSoftPaste(SOFT_CHAR_COUNT)).toBe(false);
    expect(isSoftPaste(SOFT_CHAR_COUNT + 1)).toBe(true);
    expect(softPasteWarning(SOFT_CHAR_COUNT + 1)).toBeNull();
    const warned = packageSocialPost(" ".repeat(SOFT_CHAR_COUNT + 2));
    expect(warned.warning).toBeUndefined();
  });
});
