import { describe, expect, it } from "vitest";
import { fixPdfLineBreaks } from "../src/lib/pdfLineBreakFixer";

describe("fixPdfLineBreaks", () => {
  it("reports how many hard breaks were joined", () => {
    const result = fixPdfLineBreaks("one two\nthree four\nfive.");
    expect(result.text).toBe("one two three four five.");
    expect(result.joinedBreakCount).toBe(2);
  });

  it("keeps question and exclamation sentence boundaries", () => {
    expect(fixPdfLineBreaks("Really?\nYes indeed.").text).toBe(
      "Really?\nYes indeed.",
    );
    expect(fixPdfLineBreaks("Watch out!\nDanger ahead.").text).toBe(
      "Watch out!\nDanger ahead.",
    );
  });

  it("joins after a sentence ender when the next line starts lowercase", () => {
    expect(fixPdfLineBreaks("Version 2.0\nshipped today.").text).toBe(
      "Version 2.0 shipped today.",
    );
  });

  it("keeps a break before a quoted new sentence", () => {
    expect(fixPdfLineBreaks('He left.\n"Wait," she said.').text).toBe(
      'He left.\n"Wait," she said.',
    );
  });

  it("keeps a trailing empty line inside a paragraph run", () => {
    expect(fixPdfLineBreaks("hello\n").text).toBe("hello\n");
  });

  it("joins a leading blank line into the following text", () => {
    expect(fixPdfLineBreaks("\nhello world").text).toBe("hello world");
  });

  it("does not de-hyphenate a bare dash wrap (no word char before -)", () => {
    expect(fixPdfLineBreaks("-\nple").text).toBe("- ple");
  });

  it("skips spaces before a hyphen when detecting word-hyphen wraps", () => {
    // Rare PDF artifact: spaces before the soft hyphen still de-hyphenate.
    expect(fixPdfLineBreaks("exam -\nple").text).toBe("example");
  });

  it("uses the last line of a kept break when deciding the next join", () => {
    expect(
      fixPdfLineBreaks("End of sentence.\nNew sentence\ncontinues here.").text,
    ).toBe("End of sentence.\nNew sentence continues here.");
  });
});




