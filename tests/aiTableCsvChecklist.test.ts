/**
 * Upfront adversarial checklist for AI Markdown Table → CSV.
 */
import { describe, expect, it } from "vitest";
import {
  SOFT_CHAR_COUNT,
  extractAiTables,
  softPasteWarning,
  isSoftPaste,
} from "../src/lib/aiTableCsv";

describe("checklist: empty paste", () => {
  it("returns none", () => {
    const result = extractAiTables("");
    expect(result.source).toBe("none");
    expect(result.text).toBe("");
  });
});

describe("checklist: GFM table", () => {
  it("converts a pipe table to CSV", () => {
    const paste = `| Name | Age |
| --- | --- |
| Ada | 36 |
| Bob | 41 |
`;
    const result = extractAiTables(paste);
    expect(result.source).toBe("gfm");
    expect(result.usedCount).toBe(1);
    expect(result.text).toBe("Name,Age\nAda,36\nBob,41");
  });
});

describe("checklist: first vs all", () => {
  it("first uses one table; all joins with blank lines", () => {
    const paste = `| A | B |
| - | - |
| 1 | 2 |

| C | D |
| - | - |
| 3 | 4 |
`;
    const first = extractAiTables(paste, { mode: "first" });
    expect(first.tableCount).toBe(2);
    expect(first.usedCount).toBe(1);
    expect(first.text).toBe("A,B\n1,2");

    const all = extractAiTables(paste, { mode: "all" });
    expect(all.usedCount).toBe(2);
    expect(all.text).toBe("A,B\n1,2\n\nC,D\n3,4");
  });
});

describe("checklist: fenced csv", () => {
  it("parses ```csv fences", () => {
    const paste = "```csv\nname,score\nAda,10\n```";
    const result = extractAiTables(paste);
    expect(result.source).toBe("fence");
    expect(result.text).toBe("name,score\nAda,10");
  });
});

describe("checklist: cell markdown and escapes", () => {
  it("strips bold/code and unescapes pipes", () => {
    const paste = `| **Name** | \\\\| |
| --- | --- |
| \`Ada\` | x |
`;
    const result = extractAiTables(paste);
    expect(result.text).toContain("Name");
    expect(result.text).toContain("|");
    expect(result.text).toContain("Ada");
  });
});

describe("checklist: soft paste warning", () => {
  it("warns above soft threshold", () => {
    expect(softPasteWarning(SOFT_CHAR_COUNT)).toBeNull();
    expect(isSoftPaste(SOFT_CHAR_COUNT)).toBe(false);
    expect(isSoftPaste(SOFT_CHAR_COUNT + 1)).toBe(true);
    expect(softPasteWarning(SOFT_CHAR_COUNT + 1)).toBeNull();
    expect(extractAiTables(" ".repeat(SOFT_CHAR_COUNT + 2)).warning).toBeUndefined();
  });
});
