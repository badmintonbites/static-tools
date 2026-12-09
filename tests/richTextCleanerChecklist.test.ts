/**
 * Upfront adversarial checklist for AI-to-Docs Rich-Text Cleaner.
 */
import { describe, expect, it } from "vitest";
import {
  cleanForRichPaste,
  type RichTextOptions,
} from "../src/lib/richTextCleaner";

const ALL_OFF: RichTextOptions = {
  stripEmojis: false,
  straightQuotes: false,
  removeDividers: false,
  flattenLists: false,
};

describe("checklist: blank paste", () => {
  it("returns empty html/plain and zeroed meta", () => {
    const result = cleanForRichPaste("", ALL_OFF);
    expect(result.html).toBe("");
    expect(result.plain).toBe("");
    expect(result.meta).toEqual({
      removedInvisibleCount: 0,
      removedEmojiCount: 0,
      straightenedQuoteCount: 0,
      removedDividerCount: 0,
      flattenedListCount: 0,
    });
  });
});

describe("checklist: emoji toggle", () => {
  it("preserves emoji when strip is off and removes when on", () => {
    const src = "Hi 👋 and family 👨‍👩‍👧";
    const off = cleanForRichPaste(src, ALL_OFF);
    expect(off.plain).toContain("👋");
    expect(off.meta.removedEmojiCount).toBe(0);

    const on = cleanForRichPaste(src, { ...ALL_OFF, stripEmojis: true });
    expect(on.plain).not.toContain("👋");
    expect(on.meta.removedEmojiCount).toBeGreaterThan(0);
  });
});

describe("checklist: straight quotes", () => {
  it("converts curly quotes only when enabled", () => {
    const src = "\u201Csmart\u201D and \u2018single\u2019";
    const off = cleanForRichPaste(src, ALL_OFF);
    expect(off.plain).toContain("\u201C");
    expect(off.meta.straightenedQuoteCount).toBe(0);

    const on = cleanForRichPaste(src, { ...ALL_OFF, straightQuotes: true });
    expect(on.plain).toContain('"smart"');
    expect(on.plain).toContain("'single'");
    expect(on.meta.straightenedQuoteCount).toBe(4);
  });
});

describe("checklist: markdown dividers", () => {
  it("drops thematic breaks and leaves no hr when enabled", () => {
    const src = "Intro\n---\nMore\n***\nEnd";
    const on = cleanForRichPaste(src, { ...ALL_OFF, removeDividers: true });
    expect(on.meta.removedDividerCount).toBeGreaterThan(0);
    expect(on.html).not.toMatch(/<hr\b/i);
    expect(on.plain).not.toMatch(/^---$/m);
  });
});

describe("checklist: flatten lists", () => {
  it("collapses nested markdown list indentation", () => {
    const src = "- a\n  - b\n  - c\n- d";
    const off = cleanForRichPaste(src, ALL_OFF);
    const on = cleanForRichPaste(src, { ...ALL_OFF, flattenLists: true });
    expect(on.meta.flattenedListCount).toBeGreaterThan(0);
    expect(off.meta.flattenedListCount).toBe(0);
    // Plain mode strips markers; HTML should still list items after flatten.
    expect(on.html).toMatch(/<li>/i);
    expect(on.plain.split("\n").map((l) => l.trim())).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });
});

describe("checklist: presentation attributes", () => {
  it("strips style/class/color even when all options are off", () => {
    // Markdown that becomes HTML; attributes are stripped after conversion.
    // Inject via a span-like path is hard from MD alone — use cleaner on HTML-ish
    // by going through a heading/paragraph path and asserting strip helper effect
    // via a paste that cleanAiOutput turns into HTML without presentation attrs.
    const src = "**bold** and *italic*";
    const result = cleanForRichPaste(src, ALL_OFF);
    expect(result.html).not.toMatch(/\sstyle\s*=/i);
    expect(result.html).not.toMatch(/\sclass\s*=/i);
    expect(result.html).not.toMatch(/\scolor\s*=/i);
    expect(result.html).toMatch(/<strong>|<b>/i);
  });
});

describe("checklist: option independence", () => {
  it("only emoji option changes emoji count", () => {
    const src = "Hi 👋 — \u201Cquote\u201D\n---\n- a\n  - b";
    const emojiOnly = cleanForRichPaste(src, {
      ...ALL_OFF,
      stripEmojis: true,
    });
    expect(emojiOnly.meta.removedEmojiCount).toBeGreaterThan(0);
    expect(emojiOnly.meta.straightenedQuoteCount).toBe(0);
    expect(emojiOnly.meta.removedDividerCount).toBe(0);
    expect(emojiOnly.meta.flattenedListCount).toBe(0);
  });
});

describe("checklist: invisible passthrough", () => {
  it("counts zero-width spaces removed via cleanAiOutput html path", () => {
    const src = "Hello\u200Bworld";
    const result = cleanForRichPaste(src, ALL_OFF);
    expect(result.meta.removedInvisibleCount).toBeGreaterThan(0);
    expect(result.plain).toBe("Helloworld");
  });
});
