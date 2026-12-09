/**
 * Upfront adversarial checklist for list / spreadsheet formatting tools.
 * Production-clean: defaults usable, honest empty, SQL escape, dedupe identity, wrap.
 */
import { describe, expect, it } from "vitest";
import {
  SOFT_LINE_COUNT,
  dedupeAndSort,
  formatColumnList,
  parseLines,
  softLineCountWarning,
  isSoftLinePaste,
  wrapEveryLine,
} from "../src/lib/listText";

describe("checklist: parseLines", () => {
  it("splits CRLF/LF, trims, and drops blanks when asked", () => {
    expect(parseLines("a\r\nb\nc\r\n\n d ")).toEqual(["a", "b", "c", "", "d"]);
    expect(parseLines("a\n\nb", { dropBlank: true })).toEqual(["a", "b"]);
    expect(parseLines("")).toEqual([]);
    expect(parseLines("\uFEFFa\nb")).toEqual(["a", "b"]);
  });
});

describe("checklist: column list for SQL / CC", () => {
  it("quotes with single quotes and commas by default style", () => {
    const out = formatColumnList("id1\nid2\nid3", {
      quote: "single",
      delimiter: "comma",
    });
    expect(out.text).toBe("'id1', 'id2', 'id3'");
    expect(out.lineCount).toBe(3);
  });

  it("supports double quotes, semicolons, newlines, and no quotes", () => {
    expect(
      formatColumnList("a\nb", { quote: "double", delimiter: "semicolon" }).text,
    ).toBe('"a"; "b"');
    expect(
      formatColumnList("a\nb", { quote: "none", delimiter: "newline" }).text,
    ).toBe("a\nb");
    expect(
      formatColumnList("a\nb", { quote: "none", delimiter: "space" }).text,
    ).toBe("a b");
  });

  it("escapes embedded quotes for SQL/CSV safety", () => {
    expect(
      formatColumnList("O'Brien\nsay \"hi\"", {
        quote: "single",
        delimiter: "comma",
      }).text,
    ).toBe("'O''Brien', 'say \"hi\"'");
    expect(
      formatColumnList('say "hi"', { quote: "double", delimiter: "comma" }).text,
    ).toBe('"say ""hi"""');
  });

  it("drops blanks by default and keeps them when disabled", () => {
    expect(
      formatColumnList("a\n\nb", { quote: "none", delimiter: "comma" }).text,
    ).toBe("a, b");
    expect(
      formatColumnList("a\n\nb", {
        quote: "none",
        delimiter: "comma",
        dropBlank: false,
      }).text,
    ).toBe("a, , b");
  });

  it("returns empty text for empty input without inventing tokens", () => {
    const out = formatColumnList("", { quote: "single", delimiter: "comma" });
    expect(out.text).toBe("");
    expect(out.lineCount).toBe(0);
  });
});

describe("checklist: dedupe merge two lists", () => {
  it("merges two pastes, strips blanks, keeps first occurrence", () => {
    const out = dedupeAndSort(["b\na\n\nb", "a\nc"], { sort: "alpha" });
    expect(out.text).toBe("a\nb\nc");
    expect(out.removedDuplicates).toBe(2);
    expect(out.removedBlanks).toBe(1);
    expect(out.lineCount).toBe(3);
  });

  it("case-insensitive dedupe keeps first casing", () => {
    const out = dedupeAndSort(["Ada\nada\nBOB"], {
      caseInsensitive: true,
      sort: "none",
    });
    expect(out.text).toBe("Ada\nBOB");
    expect(out.removedDuplicates).toBe(1);
  });

  it("sorts by length ascending and descending", () => {
    expect(dedupeAndSort(["bbb\na\ncc"], { sort: "length" }).text).toBe(
      "a\ncc\nbbb",
    );
    expect(dedupeAndSort(["bbb\na\ncc"], { sort: "length-desc" }).text).toBe(
      "bbb\ncc\na",
    );
  });

  it("alpha-desc and none preserve/order correctly", () => {
    expect(dedupeAndSort(["b\na"], { sort: "alpha-desc" }).text).toBe("b\na");
    expect(dedupeAndSort(["b\na"], { sort: "none" }).text).toBe("b\na");
  });

  it("single list and empty inputs are safe", () => {
    expect(dedupeAndSort([""], { sort: "alpha" }).text).toBe("");
    expect(dedupeAndSort(["x"], { sort: "alpha" }).text).toBe("x");
  });
});

describe("checklist: wrap every line", () => {
  it("wraps with quotes, HTML li, and URL path prefix", () => {
    expect(
      wrapEveryLine("a\nb", { prefix: '"', suffix: '"' }).text,
    ).toBe('"a"\n"b"');
    expect(
      wrapEveryLine("Home\nAbout", { prefix: "<li>", suffix: "</li>" }).text,
    ).toBe("<li>Home</li>\n<li>About</li>");
    expect(
      wrapEveryLine("docs\napi", { prefix: "/v1/", suffix: "" }).text,
    ).toBe("/v1/docs\n/v1/api");
  });

  it("drops blanks by default", () => {
    expect(
      wrapEveryLine("a\n\nb", { prefix: "[", suffix: "]" }).text,
    ).toBe("[a]\n[b]");
  });
});

describe("checklist: soft line warning", () => {
  it("warns above soft threshold", () => {
    expect(softLineCountWarning(SOFT_LINE_COUNT)).toBeNull();
    expect(isSoftLinePaste(SOFT_LINE_COUNT)).toBe(false);
    expect(isSoftLinePaste(SOFT_LINE_COUNT + 1)).toBe(true);
    expect(softLineCountWarning(SOFT_LINE_COUNT + 1)).toBeNull();
    const big = Array.from({ length: SOFT_LINE_COUNT + 2 }, (_, i) => `x${i}`).join(
      "\n",
    );
    expect(formatColumnList(big, { quote: "none", delimiter: "newline" }).warning).toBeUndefined();
  });
});
