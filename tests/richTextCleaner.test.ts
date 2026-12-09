import { describe, expect, it } from "vitest";
import {
  cleanForRichPaste,
  flattenListIndentation,
  flattenNestedListHtml,
  removeHrTags,
  removeMarkdownDividers,
  straightenQuotes,
  stripEmojis,
  stripPresentationAttributes,
  type RichTextOptions,
} from "../src/lib/richTextCleaner";

const ALL_OFF: RichTextOptions = {
  stripEmojis: false,
  straightQuotes: false,
  removeDividers: false,
  flattenLists: false,
};

describe("stripEmojis", () => {
  it("removes emoji and ZWJ sequences", () => {
    expect(stripEmojis("Hello 👋 world").text).toBe("Hello  world");
    expect(stripEmojis("Hello 👋 world").removedCount).toBe(1);
    expect(stripEmojis("family 👨‍👩‍👧 ok").removedCount).toBe(1);
    expect(stripEmojis("no emoji").removedCount).toBe(0);
  });
});

describe("straightenQuotes", () => {
  it("converts curly and guillemet quotes", () => {
    const result = straightenQuotes("\u201Csmart\u201D and \u2018single\u2019");
    expect(result.text).toBe('"smart" and \'single\'');
    expect(result.replacedCount).toBe(4);
    expect(straightenQuotes("«fr»").text).toBe('"fr"');
    expect(straightenQuotes("plain").replacedCount).toBe(0);
  });
});

describe("removeMarkdownDividers", () => {
  it("drops thematic break lines", () => {
    const result = removeMarkdownDividers("a\n---\nb\n***\nc\n___\nd");
    expect(result.removedCount).toBe(3);
    expect(result.text).toBe("a\n\nb\n\nc\n\nd");
  });
});

describe("flattenListIndentation", () => {
  it("de-indents nested list markers", () => {
    const result = flattenListIndentation("- a\n  - b\n  - c\n- d");
    expect(result.flattenedCount).toBe(2);
    expect(result.text).toBe("- a\n- b\n- c\n- d");
  });

  it("handles ordered markers and bare markers", () => {
    expect(flattenListIndentation("  1. item").text).toBe("1. item");
    expect(flattenListIndentation("  -").text).toBe("-");
    expect(flattenListIndentation("plain").flattenedCount).toBe(0);
  });
});

describe("flattenNestedListHtml", () => {
  it("promotes nested list items to one level", () => {
    const nested =
      "<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>";
    const result = flattenNestedListHtml(nested);
    expect(result.flattenedCount).toBeGreaterThan(0);
    expect(result.html).toContain("<li>b</li>");
    expect(result.html).toContain("<li>c</li>");
    expect(result.html).not.toMatch(/<li>[^<]*<ul>/i);
  });

  it("removes empty list wrappers and is idempotent on flat lists", () => {
    expect(flattenNestedListHtml("<ul></ul>").html).toBe("");
    const flat = "<ul><li>a</li><li>b</li></ul>";
    expect(flattenNestedListHtml(flat).html).toBe(flat);
    expect(flattenNestedListHtml(flat).flattenedCount).toBe(0);
  });

  it("unwraps multi-level nests", () => {
    const deep =
      "<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li></ul>";
    const result = flattenNestedListHtml(deep);
    expect(result.html).toContain("<li>c</li>");
    expect(result.html.match(/<ul/gi)?.length ?? 0).toBeLessThanOrEqual(1);
  });

  it("preserves text before and after a nested list and li attrs", () => {
    const mixed =
      '<ul><li class="x">before<ol><li>mid</li></ol>after</li></ul>';
    const result = flattenNestedListHtml(mixed);
    expect(result.html).toContain('<li class="x">before</li>');
    expect(result.html).toContain("<li>mid</li>");
    expect(result.html).toContain('<li class="x">after</li>');
  });

  it("handles empty before text around a nested list", () => {
    const result = flattenNestedListHtml(
      "<ul><li><ul><li>only</li></ul>tail</li></ul>",
    );
    expect(result.html).toContain("<li>only</li>");
    expect(result.html).toContain("<li>tail</li>");
    expect(result.html).not.toMatch(/<li>\s*<ul/i);
  });
});

describe("removeHrTags", () => {
  it("strips hr elements", () => {
    expect(removeHrTags("a<hr>b<hr/>c").html).toBe("abc");
    expect(removeHrTags("a<hr>b").removedCount).toBe(1);
  });
});

describe("stripPresentationAttributes", () => {
  it("removes style class bgcolor and related attrs", () => {
    const dirty =
      '<p style="background:#eee" class="x" bgcolor="gray">Hi</p>' +
      '<span background="red" color="blue" face="Arial" size="3">x</span>';
    const clean = stripPresentationAttributes(dirty);
    expect(clean).toBe("<p>Hi</p><span>x</span>");
    expect(clean).not.toMatch(/style=|class=|bgcolor=/i);
  });
});

describe("cleanForRichPaste", () => {
  it("returns empty for empty input", () => {
    const result = cleanForRichPaste("", ALL_OFF);
    expect(result.html).toBe("");
    expect(result.plain).toBe("");
    expect(result.meta.removedInvisibleCount).toBe(0);
  });

  it("converts markdown to style-free semantic HTML", () => {
    const result = cleanForRichPaste(
      "# Title\n\nA **bold** and *italic* line.\n\n- one\n- two",
      ALL_OFF,
    );
    expect(result.html).toContain("<h1>Title</h1>");
    expect(result.html).toContain("<strong>bold</strong>");
    expect(result.html).toContain("<em>italic</em>");
    expect(result.html).toContain("<ul>");
    expect(result.html).toContain("<li>one</li>");
    expect(result.html).not.toMatch(/style=|class=|bgcolor=/i);
    expect(result.plain).toContain("Title");
    expect(result.plain).toContain("bold");
  });

  it("keeps safe links and drops unsafe hrefs", () => {
    const result = cleanForRichPaste(
      "[ok](https://example.com) [bad](javascript:alert(1))",
      ALL_OFF,
    );
    expect(result.html).toContain('href="https://example.com"');
    expect(result.html).not.toContain("javascript:");
  });

  it("strips emojis when enabled", () => {
    const result = cleanForRichPaste("Hello 🎉 world", {
      ...ALL_OFF,
      stripEmojis: true,
    });
    expect(result.html).not.toContain("🎉");
    expect(result.plain).not.toContain("🎉");
    expect(result.meta.removedEmojiCount).toBe(1);
  });

  it("straightens curly quotes when enabled", () => {
    const result = cleanForRichPaste("\u201CHello\u201D", {
      ...ALL_OFF,
      straightQuotes: true,
    });
    expect(result.plain).toContain('"Hello"');
    expect(result.meta.straightenedQuoteCount).toBe(2);
  });

  it("removes divider lines and hr tags when enabled", () => {
    const result = cleanForRichPaste("Above\n\n---\n\nBelow", {
      ...ALL_OFF,
      removeDividers: true,
    });
    expect(result.html).not.toMatch(/<hr/i);
    expect(result.html).toContain("Above");
    expect(result.html).toContain("Below");
    expect(result.meta.removedDividerCount).toBeGreaterThan(0);
  });

  it("keeps hr when removeDividers is off", () => {
    const result = cleanForRichPaste("Above\n\n---\n\nBelow", ALL_OFF);
    expect(result.html).toMatch(/<hr/i);
  });

  it("flattens nested list indentation when enabled", () => {
    const result = cleanForRichPaste("- parent\n  - child\n  - other", {
      ...ALL_OFF,
      flattenLists: true,
    });
    expect(result.html).toContain("<li>parent</li>");
    expect(result.html).toContain("<li>child</li>");
    expect(result.html).toContain("<li>other</li>");
    expect(result.meta.flattenedListCount).toBeGreaterThan(0);
  });

  it("counts invisible removals from the cleaner", () => {
    const result = cleanForRichPaste("Hi\u200B there", ALL_OFF);
    expect(result.plain).toBe("Hi there");
    expect(result.meta.removedInvisibleCount).toBeGreaterThan(0);
  });

  it("applies all toggles together", () => {
    const result = cleanForRichPaste(
      "\u201CHi\u201D 👋\n\n---\n\n- a\n  - b",
      {
        stripEmojis: true,
        straightQuotes: true,
        removeDividers: true,
        flattenLists: true,
      },
    );
    expect(result.html).not.toContain("👋");
    expect(result.html).not.toMatch(/<hr/i);
    expect(result.plain).toContain('"Hi"');
    expect(result.meta.removedEmojiCount).toBeGreaterThan(0);
    expect(result.meta.straightenedQuoteCount).toBeGreaterThan(0);
    expect(result.meta.removedDividerCount).toBeGreaterThan(0);
    expect(result.meta.flattenedListCount).toBeGreaterThan(0);
  });
});
