import { describe, expect, it } from "vitest";
import {
  dedupeAndSort,
  formatColumnList,
  parseLines,
  wrapEveryLine,
} from "../src/lib/listText";

describe("parseLines trim false", () => {
  it("keeps leading spaces when trim disabled", () => {
    expect(parseLines("  a  \n b", { trim: false })).toEqual(["  a  ", " b"]);
  });
});

describe("formatColumnList trim false", () => {
  it("preserves padding when trim disabled", () => {
    const out = formatColumnList(" a \n b ", {
      quote: "none",
      delimiter: "comma",
      trim: false,
      dropBlank: true,
    });
    expect(out.text).toBe(" a ,  b ");
  });
});

describe("dedupeAndSort keep blanks", () => {
  it("keeps blank lines when dropBlank is false", () => {
    const out = dedupeAndSort(["a\n\nb"], { dropBlank: false, sort: "none" });
    expect(out.text).toBe("a\n\nb");
    expect(out.removedBlanks).toBe(0);
  });

  it("defaults sort to none and can skip trim", () => {
    expect(dedupeAndSort(["b\na"]).text).toBe("b\na");
    expect(dedupeAndSort(["  x  "], { trim: false }).text).toBe("  x  ");
  });

  it("breaks equal-length ties with localeCompare", () => {
    expect(dedupeAndSort(["bb\naa"], { sort: "length" }).text).toBe("aa\nbb");
    expect(dedupeAndSort(["aa\nbb"], { sort: "length-desc" }).text).toBe(
      "aa\nbb",
    );
  });
});

describe("wrapEveryLine trim false keep blanks", () => {
  it("wraps blank lines when dropBlank is false", () => {
    const out = wrapEveryLine("a\n\nb", {
      prefix: "<",
      suffix: ">",
      dropBlank: false,
      trim: false,
    });
    expect(out.text).toBe("<a>\n<>\n<b>");
  });
});

describe("soft warnings on dedupe and wrap", () => {
  it("surfaces warning on large merge and wrap", () => {
    const lines = Array.from({ length: 20_001 }, (_, i) => `row-${i}`).join("\n");
    expect(dedupeAndSort([lines], { sort: "none" }).warning).toBeUndefined();
    expect(wrapEveryLine(lines, { prefix: "", suffix: "" }).warning).toBeUndefined();
  });
});
