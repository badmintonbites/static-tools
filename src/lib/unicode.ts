const NBSP_PATTERN = /[\u00A0\u202F\u2007]/g;

/**
 * Invisible / formatting chars to strip.
 * Intentionally excludes U+200C (ZWNJ) and U+200D (ZWJ), which are required
 * for some scripts and emoji sequences.
 */
const INVISIBLE_PATTERN =
  /[\u200B\u2060\uFEFF\u00AD\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

export function normalizeNewlines(input: string): string {
  return input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function normalizeNbsp(input: string): {
  text: string;
  replacedCount: number;
} {
  let replacedCount = 0;
  const text = input.replace(NBSP_PATTERN, () => {
    replacedCount += 1;
    return " ";
  });
  return { text, replacedCount };
}

export function stripInvisibleChars(input: string): {
  text: string;
  removedCount: number;
} {
  let removedCount = 0;
  const text = input.replace(INVISIBLE_PATTERN, () => {
    removedCount += 1;
    return "";
  });
  return { text, removedCount };
}

export function trimTrailingSpacesPerLine(input: string): string {
  return input.replace(/[ \t]+$/gm, "");
}

export function collapseExcessBlankLines(input: string): string {
  return input.replace(/\n{3,}/g, "\n\n");
}
