/**
 * Upfront adversarial checklist for CSV/Spreadsheet Sanitizer.
 * Freeze behavior classes here so we don't discover holes serially.
 */
import { describe, expect, it } from "vitest";
import {
  parseCsv,
  sanitizeCsv,
  type SanitizeCsvResult,
} from "../src/lib/csvSanitizer";

function run(input: string | Uint8Array): SanitizeCsvResult {
  return sanitizeCsv(input);
}

function text(input: string | Uint8Array): string {
  return run(input).text;
}

describe("checklist: delimiter sniff", () => {
  it("detects comma, semicolon, tab, and pipe", () => {
    expect(run("a,b\n1,2").meta.delimiter).toBe(",");
    expect(run("a;b\n1;2").meta.delimiter).toBe(";");
    expect(run("a\tb\n1\t2").meta.delimiter).toBe("\t");
    expect(run("a|b\n1|2").meta.delimiter).toBe("|");
  });

  it("honors a leading sep= line and emits comma CSV without it", () => {
    const result = run("sep=;\na;b\n1;2");
    expect(result.meta.delimiter).toBe(";");
    expect(result.text).toBe("a,b\n1,2");
  });

  it("always emits RFC4180 comma-delimited CSV", () => {
    expect(text("a;b;c\n1;2;3")).toBe("a,b,c\n1,2,3");
    expect(text("a\tb\tc\n1\t2\t3")).toBe("a,b,c\n1,2,3");
  });
});

describe("checklist: quoted fields", () => {
  it("preserves commas, newlines, and escaped quotes inside fields", () => {
    expect(text('name,note\n"Smith, Jane","line1\nline2"')).toBe(
      'name,note\n"Smith, Jane","line1\nline2"',
    );
    expect(text('a,b\n"say ""hi""",x')).toBe('a,b\n"say ""hi""",x');
  });
});

describe("checklist: smart quotes spaces nbsp", () => {
  it("converts curly quotes to ASCII and trims cell whitespace", () => {
    // Cell content becomes "hello" (ASCII quotes); RFC4180 escapes → """hello"""
    expect(text('name,quote\n  Jane  ,\u201Chello\u201D  ')).toBe(
      'name,quote\nJane,"""hello"""',
    );
    expect(run('a,b\n1\u00A0,2 ').meta.cellsTrimmed).toBeGreaterThan(0);
    expect(run('a,b\n1,\u201C2\u201D').meta.quotesFixed).toBeGreaterThan(0);
  });
});

describe("checklist: encoding", () => {
  it("strips UTF-8 BOM and reports utf-8", () => {
    const bytes = new TextEncoder().encode("\uFEFFa,b\n1,2");
    const result = run(bytes);
    expect(result.meta.encoding).toBe("utf-8");
    expect(result.text).toBe("a,b\n1,2");
  });

  it("decodes UTF-16LE with BOM", () => {
    const raw = "a,b\n1,2";
    const buf = new Uint8Array(2 + raw.length * 2);
    buf[0] = 0xff;
    buf[1] = 0xfe;
    for (let i = 0; i < raw.length; i += 1) {
      buf[2 + i * 2] = raw.charCodeAt(i);
      buf[2 + i * 2 + 1] = 0;
    }
    const result = run(buf);
    expect(result.meta.encoding).toBe("utf-16le");
    expect(result.text).toBe("a,b\n1,2");
  });

  it("decodes Windows-1252 bytes for Latin-1 content", () => {
    // "café" in windows-1252: c a f e9
    const bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x2c, 0x62, 0x0a, 0x31, 0x2c, 0x32]);
    const result = run(bytes);
    expect(result.meta.encoding).toBe("windows-1252");
    expect(result.text).toContain("café");
  });
});

describe("checklist: duplicates", () => {
  it("removes exact duplicate rows after trim, keeping the first", () => {
    const result = run("a,b\n1,2\n1,2\n3,4");
    expect(result.text).toBe("a,b\n1,2\n3,4");
    expect(result.meta.duplicatesRemoved).toBe(1);
  });

  it("collapses near-dupes that only differ by surrounding spaces", () => {
    const result = run("a,b\n1,2\n 1 , 2 \n3,4");
    expect(result.text).toBe("a,b\n1,2\n3,4");
    expect(result.meta.duplicatesRemoved).toBe(1);
  });
});

describe("checklist: dates", () => {
  it("normalizes unambiguous date columns to ISO YYYY-MM-DD", () => {
    // Day 25 proves DMY for the column.
    const result = run("name,date\nA,25/01/2024\nB,03/02/2024");
    expect(result.text).toBe("name,date\nA,2024-01-25\nB,2024-02-03");
    expect(result.meta.datesNormalized).toBe(2);
  });

  it("normalizes MDY when a month-first proof exists (day>12 in second slot)", () => {
    const result = run("name,date\nA,01/25/2024\nB,03/02/2024");
    expect(result.text).toBe("name,date\nA,2024-01-25\nB,2024-03-02");
  });

  it("leaves ambiguous MDY/DMY columns unchanged", () => {
    const result = run("name,date\nA,01/02/2024\nB,03/04/2024");
    expect(result.text).toBe("name,date\nA,01/02/2024\nB,03/04/2024");
    expect(result.meta.datesNormalized).toBe(0);
    expect(result.meta.datesLeftAmbiguous).toBe(1);
  });

  it("passes through already-ISO dates and does not invent 2-digit years", () => {
    expect(text("d\n2024-01-15")).toBe("d\n2024-01-15");
    expect(text("d\n1/2/24")).toBe("d\n1/2/24");
  });
});

describe("checklist: formula safety and leading zeros", () => {
  it("neutralizes formula-like cells with a leading apostrophe", () => {
    expect(text("a,b\n=1+1,ok")).toBe("a,b\n'=1+1,ok");
    expect(text("a\n+cmd")).toBe("a\n'+cmd");
    expect(text("a\n-1+2")).toBe("a\n'-1+2");
    expect(text("a\n@sum")).toBe("a\n'@sum");
  });

  it("preserves leading-zero codes as text", () => {
    expect(text("code,name\n00123,Store")).toBe("code,name\n00123,Store");
  });
});

describe("checklist: tab sniff negatives euro decimals (iter3)", () => {
  it("does not let a leading tab in a cell steal delimiter detection", () => {
    expect(text("a\n\t=1+1")).toBe("a\n'=1+1");
  });

  it("preserves plain negatives but still neutralizes formula-like dashes", () => {
    expect(text("a\n-12.50")).toBe("a\n-12.50");
    expect(text("a\n-1+2")).toBe("a\n'-1+2");
  });

  it("keeps European decimal commas when delimiter is semicolon", () => {
    expect(text("name;amount\nA;3,14\nB;25,01")).toBe(
      'name,amount\nA,"3,14"\nB,"25,01"',
    );
  });

  it("trims headers and pads jagged rows", () => {
    expect(text(" Name , Age \nAda,30")).toBe("Name,Age\nAda,30");
    expect(text("a,b,c\n1\n2,3")).toBe("a,b,c\n1,,\n2,3,");
  });
});

describe("checklist: empty rows placeholders dotted dates BOM (iter2)", () => {
  it("drops fully empty data rows in the middle and at the end", () => {
    expect(text("a,b\n1,2\n,\n3,4")).toBe("a,b\n1,2\n3,4");
    expect(text("a,b\n1,2\n,\n")).toBe("a,b\n1,2");
  });

  it("normalizes common blank placeholders to empty cells", () => {
    expect(text("a,b\n1,N/A\n2,null\n3,—")).toBe("a,b\n1,\n2,\n3,");
    expect(text("a,b\n1,none\n2,NA")).toBe("a,b\n1,\n2,");
  });

  it("normalizes dotted DMY dates and strips pasted BOM", () => {
    expect(text("d\n25.01.2024\n03.02.2024")).toBe("d\n2024-01-25\n2024-02-03");
    expect(text("\uFEFFa,b\n1,2")).toBe("a,b\n1,2");
    expect(text("name\nO\u2019Brien")).toBe("name\nO'Brien");
  });

  it("leaves datetimes and hash/percent cells alone", () => {
    expect(text("d\n2024-01-15 14:30")).toBe("d\n2024-01-15 14:30");
    expect(text("a\n#ref\n10%")).toBe("a\n#ref\n10%");
  });
});

describe("checklist: empty jagged round-trip", () => {
  it("handles empty and whitespace-only input", () => {
    expect(text("")).toBe("");
    expect(text("   \n  ")).toBe("");
    expect(run("").meta.rowsIn).toBe(0);
  });

  it("keeps a single header row and pads jagged rows", () => {
    expect(text("a,b,c")).toBe("a,b,c");
    expect(text("a,b,c\n1,2")).toBe("a,b,c\n1,2,");
    expect(text("a,b\n1,2,3")).toBe("a,b,\n1,2,3");
  });

  it("drops trailing fully-empty rows", () => {
    expect(text("a,b\n1,2\n,\n")).toBe("a,b\n1,2");
  });

  it("round-trips: sanitize then parse stays stable", () => {
    const once = text('name,note\n"Smith, Jane",hi');
    const twice = text(once);
    expect(twice).toBe(once);
    expect(parseCsv(once, ",").rows.length).toBe(2);
  });
});
