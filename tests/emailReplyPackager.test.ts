import { describe, expect, it } from "vitest";
import {
  joinSoftBreaks,
  packageEmailReply,
  stripEmailMarkdown,
  stripReplyQuotes,
} from "../src/lib/emailReplyPackager";

describe("stripEmailMarkdown", () => {
  it("keepUrls and list/heading strip", () => {
    expect(stripEmailMarkdown("[a](http://x)", true)).toBe("http://x");
    expect(stripEmailMarkdown("# Hi\n- item", false)).toContain("Hi");
  });
});

describe("joinSoftBreaks / stripReplyQuotes", () => {
  it("handles crlf and quote gaps", () => {
    expect(joinSoftBreaks("A\r\nB\r\n\r\nC")).toBe("A B\n\nC");
    expect(joinSoftBreaks("\n\n")).toBe("");
    expect(stripReplyQuotes("> q\n\nHi").trim()).toBe("Hi");
  });
});

describe("keepUrls false path", () => {
  it("uses link labels", () => {
    expect(stripEmailMarkdown("see [docs](http://x)", false)).toBe(
      "see docs",
    );
  });
});

describe("packageEmailReply", () => {
  it("defaults to body and strips blockquotes", () => {
    const result = packageEmailReply("> quoted\nReal");
    expect(result.preset).toBe("body");
    expect(result.text).toContain("Real");
  });
});
