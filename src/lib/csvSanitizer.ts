import { normalizeNbsp, normalizeNewlines } from "./unicode";

export type CsvDelimiter = "," | ";" | "\t" | "|";
export type CsvEncoding =
  | "utf-8"
  | "utf-16le"
  | "utf-16be"
  | "windows-1252";

export interface SanitizeCsvMeta {
  encoding: CsvEncoding;
  delimiter: CsvDelimiter;
  rowsIn: number;
  rowsOut: number;
  duplicatesRemoved: number;
  datesNormalized: number;
  /** Columns that look like dates but MDY/DMY could not be proven. */
  datesLeftAmbiguous: number;
  cellsTrimmed: number;
  quotesFixed: number;
}

export interface SanitizeCsvResult {
  text: string;
  meta: SanitizeCsvMeta;
}

export interface ParseCsvResult {
  rows: string[][];
}

const DELIMITERS: CsvDelimiter[] = [",", ";", "\t", "|"];

const SMART_QUOTES: Record<string, string> = {
  "\u201C": '"',
  "\u201D": '"',
  "\u201E": '"',
  "\u201F": '"',
  "\u2018": "'",
  "\u2019": "'",
  "\u201A": "'",
  "\u201B": "'",
  "\u00AB": '"',
  "\u00BB": '"',
};

/** Windows-1252 single-byte map for 0x80–0x9F (rest matches Latin-1). */
const CP1252_80_9F: number[] = [
  0x20ac, 0x81, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030,
  0x0160, 0x2039, 0x0152, 0x8d, 0x017d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c,
  0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x9d,
  0x017e, 0x0178,
];

function decodeWindows1252(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b >= 0x80 && b <= 0x9f) {
      out += String.fromCharCode(CP1252_80_9F[b - 0x80]);
    } else {
      out += String.fromCharCode(b);
    }
  }
  return out;
}

function isValidUtf8(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b <= 0x7f) {
      i += 1;
      continue;
    }
    let need = 0;
    if ((b & 0xe0) === 0xc0) {
      need = 1;
    } else if ((b & 0xf0) === 0xe0) {
      need = 2;
    } else if ((b & 0xf8) === 0xf0) {
      need = 3;
    } else {
      return false;
    }
    if (i + need >= bytes.length) {
      return false;
    }
    for (let j = 1; j <= need; j += 1) {
      if ((bytes[i + j] & 0xc0) !== 0x80) {
        return false;
      }
    }
    i += need + 1;
  }
  return true;
}

export function decodeCsvBytes(bytes: Uint8Array): {
  text: string;
  encoding: CsvEncoding;
} {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: new TextDecoder("utf-16le").decode(bytes.slice(2)),
      encoding: "utf-16le",
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: new TextDecoder("utf-16be").decode(bytes.slice(2)),
      encoding: "utf-16be",
    };
  }
  let start = 0;
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    start = 3;
  }
  const body = start > 0 ? bytes.slice(start) : bytes;
  if (isValidUtf8(body)) {
    return {
      text: new TextDecoder("utf-8").decode(body),
      encoding: "utf-8",
    };
  }
  return {
    text: decodeWindows1252(body),
    encoding: "windows-1252",
  };
}

function scoreDelimiter(sample: string, delimiter: CsvDelimiter): number {
  const lines = sample.split("\n").filter((line) => line.trim() !== "");
  if (lines.length === 0) {
    return 0;
  }
  const counts: number[] = [];
  for (const line of lines.slice(0, 20)) {
    // Rough count outside quotes
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        count += 1;
      }
    }
    counts.push(count);
  }
  const first = counts[0];
  // Require a positive delimiter count on the first row; sparse leading tabs
  // in a later cell must not beat a real comma/semicolon file.
  if (first <= 0) {
    return 0;
  }
  const consistent = counts.filter((c) => c === first).length;
  return first * 100 + consistent;
}

export function detectDelimiter(text: string): CsvDelimiter {
  const normalized = normalizeNewlines(text);
  const firstLine =
    normalized.split("\n").find((l) => l.trim() !== "") ?? "";
  const sepMatch = /^sep=(.)\s*$/i.exec(firstLine.trim());
  if (sepMatch) {
    const d = sepMatch[1];
    if ((DELIMITERS as string[]).includes(d)) {
      return d as CsvDelimiter;
    }
  }
  let best: CsvDelimiter = ",";
  let bestScore = -1;
  for (const d of DELIMITERS) {
    const score = scoreDelimiter(normalized, d);
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

export function parseCsv(
  text: string,
  delimiter: CsvDelimiter = ",",
): ParseCsvResult {
  const input = normalizeNewlines(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let i = 0;
  let inQuotes = false;

  while (i < input.length) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = "";
      i += 1;
      continue;
    }
    if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  // Flush final field when the input does not end with a newline.
  if (input.length > 0 && !input.endsWith("\n")) {
    row.push(field);
    rows.push(row);
  }
  return { rows };
}

function needsQuote(value: string): boolean {
  return /[",\n\r]/.test(value);
}

function escapeField(value: string): string {
  if (!needsQuote(value)) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

export function serializeCsv(rows: string[][]): string {
  if (rows.length === 0) {
    return "";
  }
  return rows.map((row) => row.map(escapeField).join(",")).join("\n");
}

function fixSmartQuotes(value: string): { text: string; fixed: number } {
  let fixed = 0;
  let text = "";
  for (const ch of value) {
    if (ch in SMART_QUOTES) {
      text += SMART_QUOTES[ch];
      fixed += 1;
    } else {
      text += ch;
    }
  }
  return { text, fixed };
}

function trimCell(value: string): { text: string; trimmed: boolean } {
  const nbsp = normalizeNbsp(value);
  const text = nbsp.text.trim();
  return { text, trimmed: text !== value || nbsp.replacedCount > 0 };
}

interface DateParts {
  y: number;
  a: number;
  b: number;
  kind: "slash" | "iso" | "none";
}

function parseDateParts(value: string): DateParts {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (iso) {
    return {
      y: Number(iso[1]),
      a: Number(iso[2]),
      b: Number(iso[3]),
      kind: "iso",
    };
  }
  const slash = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (slash) {
    return {
      a: Number(slash[1]),
      b: Number(slash[2]),
      y: Number(slash[3]),
      kind: "slash",
    };
  }
  return { y: 0, a: 0, b: 0, kind: "none" };
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1000 || y > 9999) {
    return false;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function formatIso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

type DateOrder = "mdy" | "dmy" | "iso" | "ambiguous" | "none";

function detectColumnDateOrder(values: string[]): DateOrder {
  let sawMdyProof = false;
  let sawDmyProof = false;
  let sawSlash = false;
  let sawIso = false;
  let dateLike = 0;

  for (const value of values) {
    if (value === "") {
      continue;
    }
    const parts = parseDateParts(value);
    if (parts.kind === "none") {
      continue;
    }
    dateLike += 1;
    if (parts.kind === "iso") {
      sawIso = true;
      continue;
    }
    sawSlash = true;
    const { a, b, y } = parts;
    // a/b/y — if a>12 must be DMY (day/month); if b>12 must be MDY (month/day)
    if (a > 12 && b >= 1 && b <= 12 && isValidYmd(y, b, a)) {
      sawDmyProof = true;
    }
    if (b > 12 && a >= 1 && a <= 12 && isValidYmd(y, a, b)) {
      sawMdyProof = true;
    }
  }

  if (dateLike === 0) {
    return "none";
  }
  if (sawMdyProof && sawDmyProof) {
    return "ambiguous";
  }
  if (sawMdyProof) {
    return "mdy";
  }
  if (sawDmyProof) {
    return "dmy";
  }
  if (sawSlash) {
    return "ambiguous";
  }
  return "iso";
}

function normalizeDateCell(
  value: string,
  order: "mdy" | "dmy" | "iso",
): { text: string; changed: boolean } {
  const parts = parseDateParts(value);
  if (parts.kind === "iso") {
    if (
      isValidYmd(parts.y, parts.a, parts.b) &&
      value !== formatIso(parts.y, parts.a, parts.b)
    ) {
      return { text: formatIso(parts.y, parts.a, parts.b), changed: true };
    }
    return { text: value, changed: false };
  }
  if (parts.kind !== "slash" || order === "iso") {
    return { text: value, changed: false };
  }
  const m = order === "mdy" ? parts.a : parts.b;
  const d = order === "mdy" ? parts.b : parts.a;
  if (!isValidYmd(parts.y, m, d)) {
    return { text: value, changed: false };
  }
  const iso = formatIso(parts.y, m, d);
  return { text: iso, changed: true };
}

function neutralizeFormula(value: string): string {
  if (/^[=+@]/.test(value)) {
    return `'${value}`;
  }
  // Leading "-" is formula-like unless it is a plain numeric literal.
  if (/^-/.test(value) && !/^-?\d+(\.\d+)?$/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function stripSepLine(text: string): { text: string; hadSep: boolean } {
  const normalized = normalizeNewlines(text);
  const lines = normalized.split("\n");
  const first = lines[0].trim();
  if (/^sep=.\s*$/i.test(first)) {
    return { text: lines.slice(1).join("\n"), hadSep: true };
  }
  return { text: normalized, hadSep: false };
}

function padRows(rows: string[][]): string[][] {
  let width = 0;
  for (const row of rows) {
    if (row.length > width) {
      width = row.length;
    }
  }
  return rows.map((row) => {
    if (row.length === width) {
      return row;
    }
    const next = row.slice();
    while (next.length < width) {
      next.push("");
    }
    return next;
  });
}

const BLANK_PLACEHOLDERS = /^(?:n\/a|na|null|none|nil|—|–|-|\.+)$/i;

function isBlankPlaceholder(value: string): boolean {
  return BLANK_PLACEHOLDERS.test(value);
}

function dropEmptyRows(rows: string[][]): string[][] {
  const [header, ...rest] = rows;
  const kept = rest.filter((row) => !row.every((cell) => cell === ""));
  return [header, ...kept];
}

function isBlankInput(text: string): boolean {
  return text.trim() === "";
}

export function sanitizeCsv(input: string | Uint8Array): SanitizeCsvResult {
  let encoding: CsvEncoding = "utf-8";
  let rawText: string;
  if (typeof input === "string") {
    rawText = input.replace(/^\uFEFF/, "");
  } else {
    const decoded = decodeCsvBytes(input);
    rawText = decoded.text;
    encoding = decoded.encoding;
  }

  if (isBlankInput(rawText)) {
    return {
      text: "",
      meta: {
        encoding,
        delimiter: ",",
        rowsIn: 0,
        rowsOut: 0,
        duplicatesRemoved: 0,
        datesNormalized: 0,
        datesLeftAmbiguous: 0,
        cellsTrimmed: 0,
        quotesFixed: 0,
      },
    };
  }

  const delimiter = detectDelimiter(rawText);
  const stripped = stripSepLine(rawText);
  const parsed = parseCsv(stripped.text, delimiter);
  const working = parsed.rows;

  let cellsTrimmed = 0;
  let quotesFixed = 0;
  let cleaned: string[][] = working.map((row) =>
    row.map((cell) => {
      const quotes = fixSmartQuotes(cell);
      quotesFixed += quotes.fixed;
      const trimmed = trimCell(quotes.text);
      if (trimmed.trimmed) {
        cellsTrimmed += 1;
      }
      let value = trimmed.text;
      if (isBlankPlaceholder(value)) {
        value = "";
        cellsTrimmed += 1;
      }
      return value;
    }),
  );

  cleaned = padRows(cleaned);
  cleaned = dropEmptyRows(cleaned);

  // Dedupe exact rows after trim (keep first). Header included in uniqueness.
  const seen = new Set<string>();
  const deduped: string[][] = [];
  let duplicatesRemoved = 0;
  for (const row of cleaned) {
    const key = row.join("\u0000");
    if (seen.has(key)) {
      duplicatesRemoved += 1;
      continue;
    }
    seen.add(key);
    deduped.push(row);
  }

  // Date normalization per column (skip header row if present).
  let datesNormalized = 0;
  let datesLeftAmbiguous = 0;
  if (deduped.length >= 2) {
    const width = deduped[0].length;
    const orders: DateOrder[] = [];
    for (let c = 0; c < width; c += 1) {
      const colValues = deduped.slice(1).map((r) => r[c]);
      orders.push(detectColumnDateOrder(colValues));
    }
    datesLeftAmbiguous = orders.filter((o) => o === "ambiguous").length;
    for (let r = 1; r < deduped.length; r += 1) {
      for (let c = 0; c < width; c += 1) {
        const order = orders[c];
        if (order === "none" || order === "ambiguous") {
          continue;
        }
        const result = normalizeDateCell(deduped[r][c], order);
        if (result.changed) {
          deduped[r][c] = result.text;
          datesNormalized += 1;
        }
      }
    }
  }

  // Formula neutralization last (so dates like - aren't an issue; dates don't start with =+@)
  const finalized = deduped.map((row) => row.map(neutralizeFormula));

  const text = serializeCsv(finalized);
  return {
    text,
    meta: {
      encoding,
      delimiter,
      rowsIn: working.length,
      rowsOut: finalized.length,
      duplicatesRemoved,
      datesNormalized,
      datesLeftAmbiguous,
      cellsTrimmed,
      quotesFixed,
    },
  };
}
