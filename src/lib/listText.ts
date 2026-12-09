/** Shared pure helpers for list / spreadsheet paste tools. */

export type QuoteStyle = "none" | "single" | "double";
export type JoinDelimiter = "comma" | "semicolon" | "newline" | "space";
export type SortMode =
  | "none"
  | "alpha"
  | "alpha-desc"
  | "length"
  | "length-desc";

export const SOFT_LINE_COUNT = 20_000;

export function softLineCountWarning(lineCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void lineCount;
  return null;
}

export function isSoftLinePaste(lineCount: number): boolean {
  return lineCount > SOFT_LINE_COUNT;
}

/**
 * Split on \r\n / \n / \r. Optionally trim each line and drop blanks.
 */
export function parseLines(
  text: string,
  opts: { trim?: boolean; dropBlank?: boolean } = {},
): string[] {
  const trim = opts.trim !== false;
  const dropBlank = opts.dropBlank === true;
  if (text.length === 0) {
    return [];
  }
  const raw = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const out: string[] = [];
  for (const line of raw) {
    const value = trim ? line.trim() : line;
    if (dropBlank && value === "") {
      continue;
    }
    out.push(value);
  }
  return out;
}

function escapeQuoted(value: string, quote: "single" | "double"): string {
  if (quote === "single") {
    return value.replace(/'/g, "''");
  }
  return value.replace(/"/g, '""');
}

function wrapQuoted(value: string, quote: QuoteStyle): string {
  if (quote === "none") {
    return value;
  }
  if (quote === "single") {
    return `'${escapeQuoted(value, "single")}'`;
  }
  return `"${escapeQuoted(value, "double")}"`;
}

const DELIMITERS: Record<JoinDelimiter, string> = {
  comma: ", ",
  semicolon: "; ",
  newline: "\n",
  space: " ",
};

function delimiterChars(delimiter: JoinDelimiter): string {
  return DELIMITERS[delimiter];
}

export type ColumnListOptions = {
  quote: QuoteStyle;
  delimiter: JoinDelimiter;
  /** When false, keep blank lines (still trimmed unless trim=false). Default true. */
  dropBlank?: boolean;
  trim?: boolean;
};

export type ColumnListResult = {
  text: string;
  lineCount: number;
  warning?: string;
};

/** Vertical column → quoted/delimited list for SQL, CC, forms. */
export function formatColumnList(
  input: string,
  opts: ColumnListOptions,
): ColumnListResult {
  const lines = parseLines(input, {
    trim: opts.trim,
    dropBlank: opts.dropBlank !== false,
  });
  const parts = lines.map((line) => wrapQuoted(line, opts.quote));
  const text = parts.join(delimiterChars(opts.delimiter));
  const warning = softLineCountWarning(lines.length) ?? undefined;
  return { text, lineCount: lines.length, warning };
}

export type DedupeSortOptions = {
  caseInsensitive?: boolean;
  dropBlank?: boolean;
  trim?: boolean;
  sort?: SortMode;
};

export type DedupeSortResult = {
  text: string;
  lineCount: number;
  removedDuplicates: number;
  removedBlanks: number;
  warning?: string;
};

/**
 * Merge one or more pastes, strip blanks/dupes, optional sort.
 * First occurrence wins for duplicates.
 */
export function dedupeAndSort(
  inputs: string[],
  opts: DedupeSortOptions = {},
): DedupeSortResult {
  const trim = opts.trim !== false;
  const dropBlank = opts.dropBlank !== false;
  const caseInsensitive = opts.caseInsensitive === true;
  const sort = opts.sort ?? "none";

  const merged: string[] = [];
  let removedBlanks = 0;
  for (const block of inputs) {
    const raw = block.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
    // Empty input contributes nothing (not a blank line).
    if (block.length === 0) {
      continue;
    }
    for (const line of raw) {
      const value = trim ? line.trim() : line;
      if (value === "") {
        removedBlanks += 1;
        if (dropBlank) {
          continue;
        }
      }
      merged.push(value);
    }
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  let removedDuplicates = 0;
  for (const line of merged) {
    const key = caseInsensitive ? line.toLowerCase() : line;
    if (seen.has(key)) {
      removedDuplicates += 1;
      continue;
    }
    seen.add(key);
    unique.push(line);
  }

  const sorted = sortLines(unique, sort);
  const text = sorted.join("\n");
  const warning = softLineCountWarning(merged.length) ?? undefined;
  return {
    text,
    lineCount: sorted.length,
    removedDuplicates,
    removedBlanks: dropBlank ? removedBlanks : 0,
    warning,
  };
}

function sortLines(lines: string[], mode: SortMode): string[] {
  if (mode === "none") {
    return lines;
  }
  const copy = [...lines];
  if (mode === "alpha") {
    copy.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    return copy;
  }
  if (mode === "alpha-desc") {
    copy.sort((a, b) => b.localeCompare(a, undefined, { sensitivity: "base" }));
    return copy;
  }
  if (mode === "length") {
    copy.sort((a, b) => a.length - b.length || a.localeCompare(b));
    return copy;
  }
  copy.sort((a, b) => b.length - a.length || a.localeCompare(b));
  return copy;
}

export type WrapLinesOptions = {
  prefix: string;
  suffix: string;
  dropBlank?: boolean;
  trim?: boolean;
};

export type WrapLinesResult = {
  text: string;
  lineCount: number;
  warning?: string;
};

/** Prefix/suffix every line (quotes, HTML tags, URL paths, etc.). */
export function wrapEveryLine(
  input: string,
  opts: WrapLinesOptions,
): WrapLinesResult {
  const lines = parseLines(input, {
    trim: opts.trim,
    dropBlank: opts.dropBlank !== false,
  });
  const wrapped = lines.map((line) => `${opts.prefix}${line}${opts.suffix}`);
  const text = wrapped.join("\n");
  const warning = softLineCountWarning(lines.length) ?? undefined;
  return { text, lineCount: lines.length, warning };
}
