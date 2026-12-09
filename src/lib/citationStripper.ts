/** Pure helpers: strip AI citation markers, footnotes, and source lists. */

export const SOFT_CHAR_COUNT = 200_000;

export function softPasteWarning(charCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void charCount;
  return null;
}

export function isSoftPaste(charCount: number): boolean {
  return charCount > SOFT_CHAR_COUNT;
}

export type CitationMode = "markers" | "markers-and-sources" | "sources";

export type CitationOptions = {
  mode?: CitationMode;
};

export type CitationResult = {
  text: string;
  removedMarkers: number;
  removedSourceLines: number;
  warning?: string;
};

const SOURCE_HEADING_RE =
  /^(#{1,6}\s*)?(sources|references|citations|footnotes)\s*:?\s*$/i;

/** Numeric citation label: digits only (optional spaces). */
function isNumericCitationLabel(label: string): boolean {
  return /^\s*\d+\s*$/.test(label);
}

/** Footnote id label: ^ then non-empty id. */
function isFootnoteLabel(label: string): boolean {
  return /^\^[^\]]+$/.test(label.trim());
}

/**
 * Find closing `]` for a `[` at `openIndex`, respecting nested brackets.
 */
function findClosingBracket(input: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < input.length; i += 1) {
    const ch = input[i]!;
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "[") {
      depth += 1;
    } else if (ch === "]") {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * Parse destination of `(...)` after a `]`, allowing nested parens.
 */
function findClosingParen(input: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < input.length; i += 1) {
    const ch = input[i]!;
    if (ch === "\\") {
      i += 1;
      continue;
    }
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

type MarkerHit = {
  start: number;
  end: number;
};

/**
 * Collect removable citation marker spans (numeric [n], [n](url), [n][ref], [^id]).
 * Does not collect normal markdown links with non-numeric labels.
 */
export function findCitationMarkers(input: string): MarkerHit[] {
  const hits: MarkerHit[] = [];
  let i = 0;
  while (i < input.length) {
    if (input[i] !== "[") {
      i += 1;
      continue;
    }
    const close = findClosingBracket(input, i);
    if (close === -1) {
      i += 1;
      continue;
    }
    const label = input.slice(i + 1, close);
    const after = close + 1;

    if (isFootnoteLabel(label)) {
      // Definition lines look like [^id]: … — leave those for source stripping
      if (input[after] === ":") {
        i = after;
        continue;
      }
      hits.push({ start: i, end: after });
      i = after;
      continue;
    }

    if (!isNumericCitationLabel(label)) {
      i += 1;
      continue;
    }

    // [n](url)
    if (input[after] === "(") {
      const parenEnd = findClosingParen(input, after);
      if (parenEnd !== -1) {
        hits.push({ start: i, end: parenEnd + 1 });
        i = parenEnd + 1;
        continue;
      }
    }

    // [n][ref] reference-style (non-numeric / non-footnote ref only)
    if (input[after] === "[") {
      const refClose = findClosingBracket(input, after);
      if (refClose !== -1) {
        const refLabel = input.slice(after + 1, refClose);
        if (
          !isNumericCitationLabel(refLabel) &&
          !isFootnoteLabel(refLabel)
        ) {
          hits.push({ start: i, end: refClose + 1 });
          i = refClose + 1;
          continue;
        }
      }
    }

    // bare [n] (stacked [1][2] handled as separate markers)
    hits.push({ start: i, end: after });
    i = after;
  }
  return hits;
}

function stripMarkers(input: string): { text: string; count: number } {
  const hits = findCitationMarkers(input);
  if (hits.length === 0) {
    return { text: input, count: 0 };
  }
  let out = "";
  let cursor = 0;
  for (const hit of hits) {
    out += input.slice(cursor, hit.start);
    cursor = hit.end;
  }
  out += input.slice(cursor);
  // Clean leftover spaces before punctuation: "word ." / "word ,"
  out = out.replace(/[ \t]+([.,;:!?])/g, "$1");
  out = out.replace(/[ \t]{2,}/g, " ");
  return { text: out, count: hits.length };
}

/**
 * Drop markdown footnote definition lines: [^id]: ...
 */
function stripFootnoteDefinitions(input: string): {
  text: string;
  linesRemoved: number;
} {
  const lines = input.split("\n");
  const kept: string[] = [];
  let linesRemoved = 0;
  for (const line of lines) {
    if (/^\s*\[\^[^\]]+\]:\s*/.test(line)) {
      linesRemoved += 1;
      continue;
    }
    kept.push(line);
  }
  return { text: kept.join("\n"), linesRemoved };
}

/**
 * Drop trailing (or mid-doc) Sources/References/Citations/Footnotes sections.
 */
function stripSourceSections(input: string): {
  text: string;
  linesRemoved: number;
} {
  const lines = input.split("\n");
  const kept: string[] = [];
  let linesRemoved = 0;
  let dropping = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (SOURCE_HEADING_RE.test(trimmed)) {
      dropping = true;
      linesRemoved += 1;
      continue;
    }
    if (dropping) {
      // Stop at next markdown heading that is not a source heading
      if (/^#{1,6}\s+\S/.test(trimmed) && !SOURCE_HEADING_RE.test(trimmed)) {
        dropping = false;
        kept.push(line);
        continue;
      }
      linesRemoved += 1;
      continue;
    }
    kept.push(line);
  }

  return { text: kept.join("\n"), linesRemoved };
}

function collapseBlankLines(input: string): string {
  return input.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim();
}

/**
 * Strip AI-style citations and source lists from paste.
 */
export function stripCitations(
  input: string,
  options: CitationOptions = {},
): CitationResult {
  const mode = options.mode ?? "markers-and-sources";
  const warning = softPasteWarning(input.length) ?? undefined;

  if (input.trim() === "") {
    return {
      text: "",
      removedMarkers: 0,
      removedSourceLines: 0,
      warning,
    };
  }

  let text = input;
  let removedMarkers = 0;
  let removedSourceLines = 0;

  const doMarkers = mode === "markers" || mode === "markers-and-sources";
  const doSources = mode === "sources" || mode === "markers-and-sources";

  // Drop source blocks / footnote defs before inline markers so [^id]: lines
  // are not partially eaten by the marker pass.
  if (doSources) {
    const sections = stripSourceSections(text);
    text = sections.text;
    removedSourceLines += sections.linesRemoved;

    const defs = stripFootnoteDefinitions(text);
    text = defs.text;
    removedSourceLines += defs.linesRemoved;
  }

  if (doMarkers) {
    const markers = stripMarkers(text);
    text = markers.text;
    removedMarkers = markers.count;
  }

  text = collapseBlankLines(text);

  return {
    text,
    removedMarkers,
    removedSourceLines,
    warning,
  };
}
