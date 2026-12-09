import { describe, expect, it } from "vitest";
import {
  detectDelimiter,
  decodeCsvBytes,
  parseCsv,
  serializeCsv,
  sanitizeCsv,
} from "../src/lib/csvSanitizer";

describe("sanitizeCsv API", () => {
  it("returns meta counts for a simple clean file", () => {
    const result = sanitizeCsv("a,b\n1,2");
    expect(result.text).toBe("a,b\n1,2");
    expect(result.meta.rowsIn).toBe(2);
    expect(result.meta.rowsOut).toBe(2);
    expect(result.meta.duplicatesRemoved).toBe(0);
    expect(result.meta.delimiter).toBe(",");
    expect(result.meta.encoding).toBe("utf-8");
  });

  it("exposes decodeCsvBytes and detectDelimiter helpers", () => {
    const decoded = decodeCsvBytes(new TextEncoder().encode("a;b\n1;2"));
    expect(decoded.text).toBe("a;b\n1;2");
    expect(detectDelimiter(decoded.text)).toBe(";");
  });

  it("serializes with proper quoting and empty rows", () => {
    expect(serializeCsv([])).toBe("");
    expect(serializeCsv([["a", "b,c"], ["1", 'say "hi"']])).toBe(
      'a,"b,c"\n1,"say ""hi"""',
    );
  });

  it("parseCsv respects delimiter and trailing newline", () => {
    expect(parseCsv("a;b\n1;2", ";").rows).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(parseCsv("a,b\n1,2\n").rows).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("decodes UTF-16BE and falls back from invalid UTF-8", () => {
    const raw = "a,b";
    const buf = new Uint8Array(2 + raw.length * 2);
    buf[0] = 0xfe;
    buf[1] = 0xff;
    for (let i = 0; i < raw.length; i += 1) {
      buf[2 + i * 2] = 0;
      buf[2 + i * 2 + 1] = raw.charCodeAt(i);
    }
    expect(decodeCsvBytes(buf).encoding).toBe("utf-16be");
    expect(decodeCsvBytes(buf).text).toBe("a,b");

    // Invalid UTF-8 lead / truncated sequence → windows-1252
    expect(decodeCsvBytes(new Uint8Array([0xff, 0x41])).encoding).toBe(
      "windows-1252",
    );
    expect(decodeCsvBytes(new Uint8Array([0xc2])).encoding).toBe(
      "windows-1252",
    );
    expect(decodeCsvBytes(new Uint8Array([0xe0, 0x41, 0x41])).encoding).toBe(
      "windows-1252",
    );
    expect(decodeCsvBytes(new Uint8Array([0xf0, 0x41, 0x41, 0x41])).encoding).toBe(
      "windows-1252",
    );
    // Valid 2/3/4-byte UTF-8 still utf-8
    expect(decodeCsvBytes(new TextEncoder().encode("é漢𐍈")).encoding).toBe(
      "utf-8",
    );
  });

  it("ignores invalid sep= and scores quoted delimiters", () => {
    expect(detectDelimiter("sep=*\na,b\n1,2")).toBe(",");
    expect(detectDelimiter("sep=|\na|b\n1|2")).toBe("|");
    expect(detectDelimiter('name;note;id\n1;"a;b";3')).toBe(";");
    expect(detectDelimiter("a\nb")).toBe(",");
    expect(detectDelimiter("\n\n")).toBe(",");
  });

  it("pads ISO dates and leaves invalid slash dates alone", () => {
    expect(sanitizeCsv("d\n2024-1-5").text).toBe("d\n2024-01-05");
    expect(sanitizeCsv("d\n2024-01-05\npending").text).toBe(
      "d\n2024-01-05\npending",
    );
    // DMY proof + impossible date left unchanged
    expect(sanitizeCsv("d\n25/01/2024\n31/02/2024").text).toBe(
      "d\n2024-01-25\n31/02/2024",
    );
    // MDY proof + out-of-range month/day left unchanged
    expect(sanitizeCsv("d\n01/25/2024\n00/10/2024").text).toBe(
      "d\n2024-01-25\n00/10/2024",
    );
  });

  it("marks mixed MDY/DMY proofs as ambiguous", () => {
    const result = sanitizeCsv("d\n25/01/2024\n01/25/2024");
    expect(result.text).toBe("d\n25/01/2024\n01/25/2024");
    expect(result.meta.datesNormalized).toBe(0);
  });

  it("handles CRLF and bytes with only CP1252 punctuation lane", () => {
    expect(sanitizeCsv("a,b\r\n1,2\r\n").text).toBe("a,b\n1,2");
    // 0x80 euro sign in CP1252 when invalid as UTF-8 alone with high bytes
    const bytes = new Uint8Array([0x80, 0x2c, 0x62, 0x0a, 0x31, 0x2c, 0x32]);
    const result = sanitizeCsv(bytes);
    expect(result.meta.encoding).toBe("windows-1252");
    expect(result.text.startsWith("€")).toBe(true);
  });
});
