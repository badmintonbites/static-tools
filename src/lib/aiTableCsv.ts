/** Pure helpers: extract GFM / fenced tables from AI paste → CSV. */

import { parseCsv, serializeCsv, type CsvDelimiter } from "./csvSanitizer";

export const SOFT_CHAR_COUNT = 200_000;

export function softPasteWarning(charCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void charCount;
  return null;
}

export function isSoftPaste(charCount: number): boolean {
  return charCount > SOFT_CHAR_COUNT;
}

export type TableExtractMode = "first" | "all";

export type TableSource = "gfm" | "fence" | "none";

export type AiTableOptions = {
  mode?: TableExtractMode;
};

export type AiTableResult = {
  text: string;
  tableCount: number;
  usedCount: number;
  rows: number;
  cols: number;
  source: TableSource;
  warning?: string;
};

const FENCE_RE = /```([^\n`]*)\n([\s\S]*?)```/g;
const SEP_CELL_RE = /^\s*:?-+:?\s*$/;

function cleanCell(raw: string): string {
  let cell = raw.trim();
  cell = cell.replace(/\\\|/g, "|");
  cell = cell.replace(/\*\*([^*]+)\*\*/g, "$1");
  cell = cell.replace(/`([^`]+)`/g, "$1");
  return cell;
}

function splitPipeRow(line: string): string[] {
  let body = line.trim();
  if (body.startsWith("|")) {
    body = body.slice(1);
  }
  if (body.endsWith("|")) {
    body = body.slice(0, -1);
  }
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === "\\" && body[i + 1] === "|") {
      current += "\\|";
      i += 1;
      continue;
    }
    if (body[i] === "|") {
      cells.push(cleanCell(current));
      current = "";
      continue;
    }
    current += body[i];
  }
  cells.push(cleanCell(current));
  return cells;
}

function isSeparatorRow(cells: string[]): boolean {
  return (
    cells.length > 0 && cells.every((c) => SEP_CELL_RE.test(c) || c === "")
  );
}

function looksLikePipeRow(line: string): boolean {
  const t = line.trim();
  if (!t.includes("|")) {
    return false;
  }
  const pipes = t.match(/\|/g)!.length;
  if (pipes >= 2) {
    return true;
  }
  // Single pipe between cells: "A | B"
  return /\S\s*\|\s*\S/.test(t);
}

export type ExtractedTable = {
  rows: string[][];
  source: "gfm" | "fence";
};

/**
 * Find GFM pipe tables in paste (header + separator + body rows).
 */
export function extractGfmTables(input: string): ExtractedTable[] {
  const lines = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const tables: ExtractedTable[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!looksLikePipeRow(line)) {
      i += 1;
      continue;
    }
    const header = splitPipeRow(line);
    if (header.every((c) => c === "")) {
      i += 1;
      continue;
    }
    const next = lines[i + 1];
    if (next === undefined || !looksLikePipeRow(next)) {
      i += 1;
      continue;
    }
    const sep = splitPipeRow(next);
    if (!isSeparatorRow(sep)) {
      i += 1;
      continue;
    }
    const rows: string[][] = [header];
    i += 2;
    while (i < lines.length && looksLikePipeRow(lines[i]!)) {
      const body = splitPipeRow(lines[i]!);
      if (isSeparatorRow(body)) {
        break;
      }
      rows.push(body);
      i += 1;
    }
    tables.push({ rows, source: "gfm" });
  }
  return tables;
}

/**
 * Extract ```csv / ```tsv fenced blocks as tables.
 */
export function extractFencedTables(input: string): ExtractedTable[] {
  const found: ExtractedTable[] = [];
  const re = new RegExp(FENCE_RE.source, FENCE_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    const lang = match[1]!.trim().toLowerCase();
    const body = match[2]!.trim();
    if (body.length === 0) {
      continue;
    }
    if (lang !== "csv" && lang !== "tsv" && lang !== "tab") {
      continue;
    }
    const delimiter: CsvDelimiter =
      lang === "tsv" || lang === "tab" ? "\t" : ",";
    const parsed = parseCsv(body, delimiter);
    found.push({ rows: parsed.rows, source: "fence" });
  }
  return found;
}

function dims(rows: string[][]): { rows: number; cols: number } {
  const r = rows.length;
  let cols = 0;
  for (const row of rows) {
    if (row.length > cols) {
      cols = row.length;
    }
  }
  return { rows: r, cols };
}

/**
 * Convert AI paste tables to comma CSV.
 */
export function extractAiTables(
  input: string,
  options: AiTableOptions = {},
): AiTableResult {
  const mode = options.mode ?? "first";
  const warning = softPasteWarning(input.length) ?? undefined;

  if (input.trim() === "") {
    return {
      text: "",
      tableCount: 0,
      usedCount: 0,
      rows: 0,
      cols: 0,
      source: "none",
      warning,
    };
  }

  const gfm = extractGfmTables(input);
  const fences = extractFencedTables(input);
  // Prefer GFM when both exist overlapping; concatenate unique by preferring GFM first
  const tables = [...gfm, ...fences];

  if (tables.length === 0) {
    return {
      text: "",
      tableCount: 0,
      usedCount: 0,
      rows: 0,
      cols: 0,
      source: "none",
      warning,
    };
  }

  if (mode === "first") {
    const first = tables[0]!;
    const d = dims(first.rows);
    return {
      text: serializeCsv(first.rows),
      tableCount: tables.length,
      usedCount: 1,
      rows: d.rows,
      cols: d.cols,
      source: first.source,
      warning,
    };
  }

  // all: blank-line-separated CSV blocks
  const blocks = tables.map((t) => serializeCsv(t.rows));
  const text = blocks.join("\n\n");
  const firstDims = dims(tables[0]!.rows);
  const source = tables.every((t) => t.source === "gfm")
    ? "gfm"
    : tables.every((t) => t.source === "fence")
      ? "fence"
      : tables[0]!.source;

  return {
    text,
    tableCount: tables.length,
    usedCount: tables.length,
    rows: firstDims.rows,
    cols: firstDims.cols,
    source,
    warning,
  };
}
