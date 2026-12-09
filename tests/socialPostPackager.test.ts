import { describe, expect, it } from "vitest";
import {
  countUtf16,
  joinSoftBreaks,
  limitForPreset,
  packageSocialPost,
  stripPostMarkdown,
} from "../src/lib/socialPostPackager";

describe("limitForPreset / countUtf16", () => {
  it("maps presets and counts UTF-16 length", () => {
    expect(limitForPreset("linkedin")).toBe(3000);
    expect(limitForPreset("x")).toBe(280);
    expect(countUtf16("hi")).toBe(2);
  });
});

describe("stripPostMarkdown", () => {
  it("handles headings, lists, quotes, strike, code, images", () => {
    const input = [
      "# Title",
      "> quote",
      "- item",
      "1. numbered",
      "~~old~~ `code`",
      "![alt](http://img)",
      "***both***",
      "__strong__",
      "_em_",
    ].join("\n\n");
    const out = stripPostMarkdown(input, false);
    expect(out).toContain("Title");
    expect(out).toContain("quote");
    expect(out).toContain("item");
    expect(out).toContain("numbered");
    expect(out).toContain("old");
    expect(out).toContain("code");
    expect(out).toContain("alt");
    expect(out).not.toContain("**");
    expect(out).not.toContain("#");
  });

  it("keepUrls replaces label with URL", () => {
    expect(stripPostMarkdown("[docs](https://a.com)", true)).toBe(
      "https://a.com",
    );
  });
});

describe("joinSoftBreaks", () => {
  it("collapses 3+ newlines and trims", () => {
    expect(joinSoftBreaks("A\n\n\n\nB\n")).toBe("A\n\nB");
    expect(joinSoftBreaks("A  \nB")).toBe("A B");
    expect(joinSoftBreaks("A\r\nB\r\n\r\nC")).toBe("A B\n\nC");
  });

  it("drops blank-only paragraphs", () => {
    expect(joinSoftBreaks("\n\n")).toBe("");
  });
});

describe("packageSocialPost", () => {
  it("defaults to linkedin and packages markdown posts", () => {
    const result = packageSocialPost("**Hi**\nthere");
    expect(result.preset).toBe("linkedin");
    expect(result.text).toBe("Hi there");
  });
});
