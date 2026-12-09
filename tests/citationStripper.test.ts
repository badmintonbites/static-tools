import { describe, expect, it } from "vitest";
import {
  findCitationMarkers,
  stripCitations,
} from "../src/lib/citationStripper";

describe("findCitationMarkers", () => {
  it("finds space-tolerant numeric labels and reference-style", () => {
    expect(findCitationMarkers("x[ 2 ]y").length).toBe(1);
    expect(findCitationMarkers("x[3][ref]y").length).toBe(1);
  });

  it("skips unclosed brackets", () => {
    expect(findCitationMarkers("oops [1 never closes").length).toBe(0);
  });

  it("handles escapes and nested parens in linked citations", () => {
    expect(findCitationMarkers("x[weird\\]name]y").length).toBe(0);
    expect(findCitationMarkers("x[1](a\\)b)y").length).toBe(1);
    expect(findCitationMarkers("a[1](http://x.com/(y))b").length).toBe(1);
  });

  it("leaves footnote definitions for source mode; strips inline only", () => {
    const hits = findCitationMarkers("Note[^1]\n\n[^1]: Extra");
    expect(hits.length).toBe(1);
    expect(hits[0]!.start).toBe(4);
  });

  it("falls back to bare [n] when ref bracket is unclosed", () => {
    expect(findCitationMarkers("x[1][ref").length).toBe(1);
  });

  it("treats nested brackets in non-numeric labels as non-citations", () => {
    expect(findCitationMarkers("see [a[b]] please").length).toBe(0);
  });
});

describe("stripCitations edge cases", () => {
  it("stops source drop at next non-source heading", () => {
    const paste =
      "Intro.\n\n## Sources\n1. A\n\n## Next section\nKeep me.\n";
    const result = stripCitations(paste, { mode: "sources" });
    expect(result.text).toContain("Keep me.");
    expect(result.text).not.toMatch(/Sources/i);
  });

  it("handles Citations and Footnotes headings", () => {
    expect(
      stripCitations("Hi.\n\nCitations:\n- a\n", { mode: "sources" }).text,
    ).toBe("Hi.");
    expect(
      stripCitations("Hi.\n\nFootnotes:\n- a\n", { mode: "sources" }).text,
    ).toBe("Hi.");
  });

  it("handles unclosed paren after numeric citation", () => {
    const result = stripCitations("See[1](oops");
    expect(result.removedMarkers).toBe(1);
    expect(result.text).toContain("(oops");
  });

  it("default mode is markers-and-sources", () => {
    const paste = "A[1].\n\nReferences:\nx\n";
    const result = stripCitations(paste);
    expect(result.text).toBe("A.");
  });
});
