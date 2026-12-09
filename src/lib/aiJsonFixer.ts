/** Pure helpers: extract JSON from AI paste, fix common issues, validate. */

export const SOFT_CHAR_COUNT = 200_000;

export function softPasteWarning(charCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void charCount;
  return null;
}

export function isSoftPaste(charCount: number): boolean {
  return charCount > SOFT_CHAR_COUNT;
}

export type JsonExtractMode = "first" | "all-fences" | "whole";

export type JsonSource = "fence" | "scan" | "whole" | "none";

export type AiJsonOptions = {
  mode?: JsonExtractMode;
  pretty?: boolean;
};

export type AiJsonResult = {
  text: string;
  valid: boolean;
  error?: string;
  source: JsonSource;
  /** Total JSON-looking fences found in the paste. */
  fenceCount: number;
  /** How many fences contributed to `text` (may be less than fenceCount). */
  usedFenceCount: number;
  fixNotes: string[];
  warning?: string;
};

const FENCE_RE = /```([^\n`]*)\n([\s\S]*?)```/g;

const CURLY_DOUBLE = /[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g;
const CURLY_SINGLE = /[\u2018\u2019\u201A\u201B\u2039\u203A]/g;

function looksLikeJson(body: string): boolean {
  const first = body.trim()[0];
  return first === "{" || first === "[";
}

/** Normalize unknown thrown values for parse errors. */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Invalid JSON";
}

function fenceLangIsJson(lang: string): boolean {
  const t = lang.trim().toLowerCase();
  return t === "" || t === "json" || t === "jsonc" || t === "json5";
}

/** Extract fenced code blocks that look like JSON (or are tagged json). */
export function extractFencedJson(input: string): string[] {
  const found: string[] = [];
  const re = new RegExp(FENCE_RE.source, FENCE_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    const lang = match[1]!;
    const body = match[2]!.trim();
    if (body.length === 0) {
      continue;
    }
    // Tagged json/jsonc/json5 or bare ``` whose body starts with { or [
    if (!fenceLangIsJson(lang) && !looksLikeJson(body)) {
      continue;
    }
    if (!looksLikeJson(body)) {
      continue;
    }
    found.push(body);
  }
  return found;
}

/**
 * Scan for first top-level `{…}` or `[…]`, respecting strings and escapes.
 */
export function scanFirstJsonValue(input: string): string | null {
  let start = -1;
  let opener: "{" | "[" | null = null;
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;

    if (inString) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === "\\") {
        escape = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (opener === null) {
      if (ch === "{" || ch === "[") {
        opener = ch;
        start = i;
        depth = 1;
      }
      continue;
    }

    if (ch === "{" || ch === "[") {
      depth += 1;
      continue;
    }
    if (ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 0) {
        const closer = opener === "{" ? "}" : "]";
        if (ch !== closer) {
          // Mismatched bracket — abort this scan attempt from next char
          opener = null;
          start = -1;
          continue;
        }
        return input.slice(start, i + 1);
      }
    }
  }
  return null;
}

/** Straighten curly quotes. */
export function straightenQuotes(input: string): {
  text: string;
  count: number;
} {
  let count = 0;
  const text = input
    .replace(CURLY_DOUBLE, () => {
      count += 1;
      return '"';
    })
    .replace(CURLY_SINGLE, () => {
      count += 1;
      return "'";
    });
  return { text, count };
}

/**
 * Strip // and /* *\/ comments outside of JSON strings.
 */
export function stripJsonComments(input: string): {
  text: string;
  count: number;
} {
  let count = 0;
  let out = "";
  let i = 0;
  let inString = false;
  let escape = false;

  while (i < input.length) {
    const ch = input[i]!;
    const next = input[i + 1];

    if (inString) {
      out += ch;
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      count += 1;
      i += 2;
      while (i < input.length && input[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      count += 1;
      i += 2;
      while (i < input.length) {
        if (input[i] === "*" && input[i + 1] === "/") {
          i += 2;
          break;
        }
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return { text: out, count };
}

/**
 * Remove trailing commas before } or ] (outside strings).
 */
export function stripTrailingCommas(input: string): {
  text: string;
  count: number;
} {
  let count = 0;
  let out = "";
  let i = 0;
  let inString = false;
  let escape = false;

  while (i < input.length) {
    const ch = input[i]!;

    if (inString) {
      out += ch;
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      i += 1;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === ",") {
      let j = i + 1;
      while (j < input.length && /[\s\r\n]/.test(input[j]!)) {
        j += 1;
      }
      const peek = input[j];
      if (peek === "}" || peek === "]") {
        count += 1;
        i += 1;
        continue;
      }
    }

    out += ch;
    i += 1;
  }

  return { text: out, count };
}

export function fixJsonCandidate(raw: string): {
  text: string;
  notes: string[];
} {
  const notes: string[] = [];
  let text = raw.replace(/^\uFEFF/, "").trim();

  const quotes = straightenQuotes(text);
  text = quotes.text;
  if (quotes.count > 0) {
    notes.push(`straightened ${quotes.count} curly quote${quotes.count === 1 ? "" : "s"}`);
  }

  const comments = stripJsonComments(text);
  text = comments.text;
  if (comments.count > 0) {
    notes.push(`removed ${comments.count} comment${comments.count === 1 ? "" : "s"}`);
  }

  const commas = stripTrailingCommas(text);
  text = commas.text;
  if (commas.count > 0) {
    notes.push(`removed ${commas.count} trailing comma${commas.count === 1 ? "" : "s"}`);
  }

  return { text: text.trim(), notes };
}

export function parseAndFormat(
  candidate: string,
  pretty: boolean,
): { ok: true; text: string } | { ok: false; text: string; error: string } {
  try {
    const value = JSON.parse(candidate) as unknown;
    if (pretty) {
      return { ok: true, text: `${JSON.stringify(value, null, 2)}\n` };
    }
    return { ok: true, text: JSON.stringify(value) };
  } catch (err) {
    return { ok: false, text: candidate, error: errorMessage(err) };
  }
}

function tryPipeline(
  candidate: string,
  pretty: boolean,
): {
  text: string;
  valid: boolean;
  error?: string;
  fixNotes: string[];
} {
  const fixed = fixJsonCandidate(candidate);
  const parsed = parseAndFormat(fixed.text, pretty);
  if (parsed.ok) {
    return { text: parsed.text, valid: true, fixNotes: fixed.notes };
  }
  return {
    text: parsed.text,
    valid: false,
    error: parsed.error,
    fixNotes: fixed.notes,
  };
}

/**
 * Extract, fix, and validate JSON from messy AI paste.
 */
export function extractAndFixJson(
  input: string,
  options: AiJsonOptions = {},
): AiJsonResult {
  const mode = options.mode ?? "first";
  const pretty = options.pretty !== false;
  const warning = softPasteWarning(input.length) ?? undefined;

  if (input.trim() === "") {
    return {
      text: "",
      valid: false,
      source: "none",
      fenceCount: 0,
      usedFenceCount: 0,
      fixNotes: [],
      warning,
    };
  }

  if (mode === "whole") {
    const fenceCount = extractFencedJson(input).length;
    const result = tryPipeline(input, pretty);
    return {
      text: result.text,
      valid: result.valid,
      error: result.error,
      source: "whole",
      fenceCount,
      usedFenceCount: 0,
      fixNotes: result.fixNotes,
      warning,
    };
  }

  const fences = extractFencedJson(input);

  if (mode === "all-fences") {
    if (fences.length === 0) {
      const scanned = scanFirstJsonValue(input);
      if (!scanned) {
        return {
          text: "",
          valid: false,
          source: "none",
          fenceCount: 0,
          usedFenceCount: 0,
          fixNotes: [],
          warning,
          error: undefined,
        };
      }
      const result = tryPipeline(scanned, pretty);
      return {
        text: result.text,
        valid: result.valid,
        error: result.error,
        source: "scan",
        fenceCount: 0,
        usedFenceCount: 0,
        fixNotes: result.fixNotes,
        warning,
      };
    }

    const parsedValues: unknown[] = [];
    const allNotes: string[] = [];
    let lastError = "Invalid JSON";
    let lastFixed = "";

    for (const fence of fences) {
      const fixed = fixJsonCandidate(fence);
      allNotes.push(...fixed.notes);
      try {
        parsedValues.push(JSON.parse(fixed.text) as unknown);
      } catch (err) {
        lastError = errorMessage(err);
        lastFixed = fixed.text;
      }
    }

    if (parsedValues.length === fences.length) {
      const text = pretty
        ? `${JSON.stringify(parsedValues, null, 2)}\n`
        : JSON.stringify(parsedValues);
      return {
        text,
        valid: true,
        source: "fence",
        fenceCount: fences.length,
        usedFenceCount: fences.length,
        fixNotes: allNotes,
        warning,
      };
    }

    // Prefer first valid fence if some fail
    for (const fence of fences) {
      const result = tryPipeline(fence, pretty);
      if (result.valid) {
        return {
          text: result.text,
          valid: true,
          source: "fence",
          fenceCount: fences.length,
          usedFenceCount: 1,
          fixNotes: result.fixNotes,
          warning,
        };
      }
    }

    return {
      text: lastFixed,
      valid: false,
      error: lastError,
      source: "fence",
      fenceCount: fences.length,
      usedFenceCount: 0,
      fixNotes: allNotes,
      warning,
    };
  }

  // mode === "first"
  if (fences.length > 0) {
    const result = tryPipeline(fences[0]!, pretty);
    return {
      text: result.text,
      valid: result.valid,
      error: result.error,
      source: "fence",
      fenceCount: fences.length,
      usedFenceCount: 1,
      fixNotes: result.fixNotes,
      warning,
    };
  }

  const scanned = scanFirstJsonValue(input);
  if (scanned) {
    const result = tryPipeline(scanned, pretty);
    return {
      text: result.text,
      valid: result.valid,
      error: result.error,
      source: "scan",
      fenceCount: 0,
      usedFenceCount: 0,
      fixNotes: result.fixNotes,
      warning,
    };
  }

  return {
    text: "",
    valid: false,
    source: "none",
    fenceCount: 0,
    usedFenceCount: 0,
    fixNotes: [],
    warning,
  };
}
