/**
 * Upfront adversarial checklist for Broken PDF Line-Break Fixer.
 * Freeze behavior classes here so we don't discover holes serially.
 */
import { describe, expect, it } from "vitest";
import { fixPdfLineBreaks } from "../src/lib/pdfLineBreakFixer";

function text(input: string): string {
  return fixPdfLineBreaks(input).text;
}

function joined(input: string): number {
  return fixPdfLineBreaks(input).joinedBreakCount;
}

describe("checklist: mid-sentence wraps", () => {
  it("joins lowercase continuations across a single hard break", () => {
    expect(text("The quick brown fox jumps over\nthe lazy dog.")).toBe(
      "The quick brown fox jumps over the lazy dog.",
    );
    expect(joined("The quick brown fox jumps over\nthe lazy dog.")).toBe(1);
  });

  it("joins when the paragraph starts with a capital and continues lowercase", () => {
    expect(text("The animal was\nlarge and brown.")).toBe(
      "The animal was large and brown.",
    );
  });
});

describe("checklist: real paragraph blanks", () => {
  it("preserves blank-line paragraph breaks", () => {
    expect(text("First paragraph ends here.\n\nSecond paragraph starts.")).toBe(
      "First paragraph ends here.\n\nSecond paragraph starts.",
    );
    expect(joined("First paragraph ends here.\n\nSecond paragraph starts.")).toBe(
      0,
    );
  });

  it("collapses 3+ blank lines to a single paragraph break", () => {
    expect(text("A\n\n\n\nB")).toBe("A\n\nB");
  });
});

describe("checklist: hyphenation", () => {
  it("de-hyphenates end-of-line soft wraps between word chars", () => {
    expect(text("This is an exam-\nple of hyphenation.")).toBe(
      "This is an example of hyphenation.",
    );
    expect(joined("This is an exam-\nple of hyphenation.")).toBe(1);
  });

  it("does not glue intentional dash list markers", () => {
    expect(text("- first item\n- second item")).toBe(
      "- first item\n- second item",
    );
    expect(joined("- first item\n- second item")).toBe(0);
  });
});

describe("checklist: sentence boundaries and abbreviations", () => {
  it("keeps a break after sentence enders when the next line starts with a capital", () => {
    expect(text("End of sentence.\nNew sentence begins.")).toBe(
      "End of sentence.\nNew sentence begins.",
    );
  });

  it("joins after abbreviations when the next line continues lowercase", () => {
    expect(text("See the U.S.\nmarkets today.")).toBe("See the U.S. markets today.");
    expect(text("Use e.g.\nsample data.")).toBe("Use e.g. sample data.");
  });

  it("joins common title abbreviations before a capitalized name", () => {
    expect(text("Ask Mr.\nSmith for details.")).toBe("Ask Mr. Smith for details.");
    expect(text("See Dr.\nJones tomorrow.")).toBe("See Dr. Jones tomorrow.");
  });
});

describe("checklist: lists headings quotes indent", () => {
  it("keeps breaks before unordered and ordered list items", () => {
    expect(text("Intro line\n- item one\n- item two")).toBe(
      "Intro line\n- item one\n- item two",
    );
    expect(text("Intro line\n1. first\n2. second")).toBe(
      "Intro line\n1. first\n2. second",
    );
  });

  it("keeps breaks before markdown-style headings", () => {
    expect(text("Body text\n# Heading")).toBe("Body text\n# Heading");
  });

  it("keeps indented continuation blocks intact", () => {
    expect(text("Code follows:\n    const x = 1\n    const y = 2")).toBe(
      "Code follows:\n    const x = 1\n    const y = 2",
    );
  });

  it("keeps quoted lines from being joined into the prior line", () => {
    expect(text("She said:\n> not today")).toBe("She said:\n> not today");
  });
});

describe("checklist: urls emails paths", () => {
  it("does not insert a space into a URL broken after a slash", () => {
    expect(text("See https://example.com/path/\nmore for details.")).toBe(
      "See https://example.com/path/more for details.",
    );
  });

  it("does not smash an email local-part across a wrap", () => {
    expect(text("Contact user.name\n@example.com please.")).toBe(
      "Contact user.name@example.com please.",
    );
  });
});

describe("checklist: unicode whitespace empty", () => {
  it("normalizes CRLF and NBSP before joining", () => {
    expect(text("Hello\r\nworld\u00A0there.")).toBe("Hello world there.");
  });

  it("trims trailing spaces per line before deciding joins", () => {
    expect(text("Hello   \nworld.")).toBe("Hello world.");
  });

  it("returns empty for empty or whitespace-only input", () => {
    expect(fixPdfLineBreaks("")).toEqual({ text: "", joinedBreakCount: 0 });
    expect(fixPdfLineBreaks("  \n\t  ")).toEqual({
      text: "",
      joinedBreakCount: 0,
    });
  });
});

describe("checklist: bullets quotes paths CJK dashes numbers (iter2)", () => {
  it("keeps breaks before • bullet items", () => {
    expect(text("Intro line\n• item one\n• item two")).toBe(
      "Intro line\n• item one\n• item two",
    );
  });

  it("keeps breaks after enders with closing quotes or brackets", () => {
    expect(text("She said “Stop.”\nThen she left.")).toBe(
      "She said “Stop.”\nThen she left.",
    );
    expect(text("She said 'Stop.'\nThen she left.")).toBe(
      "She said 'Stop.'\nThen she left.",
    );
    expect(text("End.)\nNew start.")).toBe("End.)\nNew start.");
    expect(text('End.")\nNew start.')).toBe('End.")\nNew start.');
  });

  it("glues Windows path wraps after backslash", () => {
    expect(text("Open C:\\Users\\\nDocuments\\file.txt")).toBe(
      "Open C:\\Users\\Documents\\file.txt",
    );
  });

  it("keeps breaks after fullwidth sentence punctuation", () => {
    expect(text("第一句。\n第二句开始。")).toBe("第一句。\n第二句开始。");
    expect(text("真的吗？\n当然是的。")).toBe("真的吗？\n当然是的。");
  });

  it("joins em/en-dash wraps without an extra space", () => {
    expect(text("The result—\nunexpected outcome.")).toBe(
      "The result—unexpected outcome.",
    );
    expect(text("The result–\nunexpected outcome.")).toBe(
      "The result–unexpected outcome.",
    );
  });

  it("glues decimal and section-number wraps without a space", () => {
    expect(text("The value is 3.\n14 exactly.")).toBe(
      "The value is 3.14 exactly.",
    );
    expect(text("See section 2.\n3 for details.")).toBe(
      "See section 2.3 for details.",
    );
  });

  it("keeps a break after an all-caps heading line", () => {
    expect(text("INTRODUCTION\nThe story begins.")).toBe(
      "INTRODUCTION\nThe story begins.",
    );
  });
});

describe("checklist: soft hyphen CJK tables footnotes (iter3)", () => {
  it("de-hyphenates and strips soft hyphens (U+00AD)", () => {
    expect(text("This is an exam\u00AD\nple of soft hyphen.")).toBe(
      "This is an example of soft hyphen.",
    );
    expect(text("exam\u00ADple stays")).toBe("example stays");
    expect(text("exam \u00AD\nple")).toBe("example");
  });

  it("joins CJK mid-sentence wraps without inserting spaces", () => {
    expect(text("这是一个很长的句子中\n间被断开了。")).toBe(
      "这是一个很长的句子中间被断开了。",
    );
    expect(text("今日はいい天\n気ですね。")).toBe("今日はいい天気ですね。");
    expect(text("Use JSON格式\n来存储数据。")).toBe("Use JSON格式来存储数据。");
  });

  it("keeps pipe table row breaks", () => {
    expect(text("Name | Age\nAlice | 30\nBob | 25")).toBe(
      "Name | Age\nAlice | 30\nBob | 25",
    );
    expect(text("| Name | Age |\n| --- | --- |\n| Alice | 30 |")).toBe(
      "| Name | Age |\n| --- | --- |\n| Alice | 30 |",
    );
  });

  it("keeps breaks after footnote markers on sentence enders", () => {
    expect(text("Important claim.*\nNext sentence continues.")).toBe(
      "Important claim.*\nNext sentence continues.",
    );
    expect(text("See the study.¹\nNext line here.")).toBe(
      "See the study.¹\nNext line here.",
    );
    expect(text("See the note.†\nNext line here.")).toBe(
      "See the note.†\nNext line here.",
    );
  });
});

describe("checklist: phones URLs emails fullwidth lists (iter4)", () => {
  it("keeps hyphens in phone/ISBN digit wraps", () => {
    expect(text("Call 555-\n1234 now.")).toBe("Call 555-1234 now.");
    expect(text("ISBN 978-0-\n123456-78-9")).toBe("ISBN 978-0-123456-78-9");
  });

  it("glues URL and email wraps without spaces", () => {
    expect(text("See https://example.com\n/path/more for details.")).toBe(
      "See https://example.com/path/more for details.",
    );
    expect(text("See https://exam\nple.com/path now.")).toBe(
      "See https://example.com/path now.",
    );
    expect(text("Contact user@exam\nple.com please.")).toBe(
      "Contact user@example.com please.",
    );
  });

  it("glues fullwidth decimals and CJK ellipsis continuations", () => {
    expect(text("値は３．\n１４です。")).toBe("値は３．１４です。");
    expect(text("所谓……\n其实不然。")).toBe("所谓……其实不然。");
  });

  it("keeps breaks before extended bullet markers", () => {
    expect(text("Intro line\n▪ item one\n▸ item two")).toBe(
      "Intro line\n▪ item one\n▸ item two",
    );
    expect(text("Intro line\n– item one\n— item two")).toBe(
      "Intro line\n– item one\n— item two",
    );
  });
});

describe("checklist: URL prose space Cap-Cap e-notation (iter5)", () => {
  it("spaces finished URL/email lines before lowercase prose", () => {
    expect(text("See https://example.com\nfor details.")).toBe(
      "See https://example.com for details.",
    );
    expect(text("Contact user@example.com\nfor details.")).toBe(
      "Contact user@example.com for details.",
    );
  });

  it("keeps sentence breaks after URL/email ending with a period", () => {
    expect(text("See https://example.com.\nMore text here.")).toBe(
      "See https://example.com.\nMore text here.",
    );
    expect(text("Visit www.example.com.\nNext sentence.")).toBe(
      "Visit www.example.com.\nNext sentence.",
    );
    expect(text("Contact user@example.com.\nMore text here.")).toBe(
      "Contact user@example.com.\nMore text here.",
    );
  });

  it("keeps minus in scientific e-notation and Cap-Cap compounds", () => {
    expect(text("Value 1.5e-\n10 small.")).toBe("Value 1.5e-10 small.");
    expect(text("Value 1.5E-\n10 small.")).toBe("Value 1.5E-10 small.");
    expect(text("The Churchill-\nRoosevelt meeting.")).toBe(
      "The Churchill-Roosevelt meeting.",
    );
    // Punctuation before hyphen is not a Cap-Cap compound — space-join.
    expect(text("end)-\nRoosevelt yes.")).toBe("end)- Roosevelt yes.");
  });
});

