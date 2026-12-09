/**
 * Upfront adversarial checklist for Citation / Footnote Stripper.
 */
import { describe, expect, it } from "vitest";
import {
  SOFT_CHAR_COUNT,
  softPasteWarning,
  isSoftPaste,
  stripCitations,
} from "../src/lib/citationStripper";

describe("checklist: empty paste", () => {
  it("returns empty with zero removals", () => {
    const result = stripCitations("");
    expect(result.text).toBe("");
    expect(result.removedMarkers).toBe(0);
    expect(result.removedSourceLines).toBe(0);
  });
});

describe("checklist: bare numeric markers", () => {
  it("strips [1] and stacked [1][2]", () => {
    const result = stripCitations("Claim[1] and more[1][2].");
    expect(result.text).toBe("Claim and more.");
    expect(result.removedMarkers).toBe(3);
  });
});

describe("checklist: linked numeric citations", () => {
  it("removes [n](url) entirely without leaving n", () => {
    const result = stripCitations("See[1](https://a.com) now.");
    expect(result.text).toBe("See now.");
    expect(result.removedMarkers).toBe(1);
    expect(result.text).not.toContain("1");
  });
});

describe("checklist: footnotes", () => {
  it("strips [^1] refs and definition lines", () => {
    const paste = "Note[^1] here.\n\n[^1]: Extra detail\n";
    const result = stripCitations(paste);
    expect(result.text).toBe("Note here.");
    expect(result.removedMarkers).toBe(1);
    expect(result.removedSourceLines).toBe(1);
  });
});

describe("checklist: Sources block", () => {
  it("drops trailing Sources section", () => {
    const paste = "Body text.\n\nSources:\n1. https://a.com\n2. https://b.com\n";
    const result = stripCitations(paste);
    expect(result.text).toBe("Body text.");
    expect(result.removedSourceLines).toBeGreaterThan(0);
  });
});

describe("checklist: modes", () => {
  it("sources mode leaves inline markers", () => {
    const paste = "Claim[1].\n\nReferences:\n1. Foo\n";
    const result = stripCitations(paste, { mode: "sources" });
    expect(result.text).toContain("[1]");
    expect(result.text).not.toMatch(/References/i);
    expect(result.removedMarkers).toBe(0);
  });

  it("markers mode keeps Sources block", () => {
    const paste = "Claim[1].\n\nSources:\n1. Foo\n";
    const result = stripCitations(paste, { mode: "markers" });
    expect(result.text).not.toContain("[1]");
    expect(result.text).toMatch(/Sources/i);
  });
});

describe("checklist: preserve normal markdown links", () => {
  it("does not strip [label](url) with non-numeric label", () => {
    const result = stripCitations("Read [docs](https://example.com) please.");
    expect(result.text).toBe("Read [docs](https://example.com) please.");
    expect(result.removedMarkers).toBe(0);
  });
});

describe("checklist: soft paste warning", () => {
  it("warns above soft character threshold", () => {
    expect(softPasteWarning(SOFT_CHAR_COUNT)).toBeNull();
    expect(isSoftPaste(SOFT_CHAR_COUNT)).toBe(false);
    expect(isSoftPaste(SOFT_CHAR_COUNT + 1)).toBe(true);
    expect(softPasteWarning(SOFT_CHAR_COUNT + 1)).toBeNull();
    const warned = stripCitations(" ".repeat(SOFT_CHAR_COUNT + 2));
    expect(warned.warning).toBeUndefined();
  });
});
