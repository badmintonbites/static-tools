import {
  collapseExcessBlankLines,
  normalizeNbsp,
  normalizeNewlines,
  trimTrailingSpacesPerLine,
} from "./unicode";

export interface FixPdfLineBreaksResult {
  text: string;
  joinedBreakCount: number;
}

/** Sentence ender plus optional trailing quotes/brackets/footnote marks. */
const SENTENCE_END = /(?:[.?!…]|。|？|！)["'”’)\]]*[∗*†‡¹²³⁴⁵⁶⁷⁸⁹⁰]*$/u;
const CJK_SENTENCE_END = /[。？！]["'”’)\]]*$/u;
const OPENING_QUOTE = /^["'“‘]/u;
const STARTS_CAPITAL = /^[\p{Lu}]/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;
const CJK_CHAR =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

/** Titles / abbreviations that end with `.` but are not sentence terminators. */
const NON_SENTENCE_ABBREV =
  /(?:^|[^\p{L}])(?:Mr|Mrs|Ms|Dr|Prof|Jr|Sr|vs|etc|e\.g|i\.e|U\.S|U\.K)\.$/iu;

const LIST_OR_HEADING =
  /^(?:[-*+•▪▸○–—][ \t]+|\d+\.[ \t]+|#{1,6}[ \t]+|>[ \t]?)/;
const INDENTED = /^(?: {4}|\t)/;
const URL_LINE_END = /(?:https?:\/\/|www\.)\S*$/i;

function lastLine(text: string): string {
  const index = text.lastIndexOf("\n");
  return index === -1 ? text : text.slice(index + 1);
}

function lastNonSpaceChar(line: string): string {
  for (let i = line.length - 1; i >= 0; i -= 1) {
    if (line[i] !== " " && line[i] !== "\t") {
      return line[i];
    }
  }
  return "";
}

function startsWithWordChar(line: string): boolean {
  const trimmed = line.replace(/^[ \t]+/, "");
  return trimmed !== "" && WORD_CHAR.test(trimmed[0]);
}

function isHyphenWrap(prev: string, next: string): boolean {
  if (!prev.endsWith("-")) {
    return false;
  }
  const before = lastNonSpaceChar(prev.slice(0, -1));
  if (before === "" || !WORD_CHAR.test(before) || !startsWithWordChar(next)) {
    return false;
  }
  const trimmedNext = next.replace(/^[ \t]+/, "");
  // Digit–digit, Cap-Cap compounds, and e-notation keep the hyphen via helpers.
  if (/\d/.test(before) && /^\d/.test(trimmedNext)) {
    return false;
  }
  const wordBefore = prev.slice(0, -1).match(/[\p{L}\p{N}]+$/u)?.[0] ?? "";
  if (/^\p{Lu}/u.test(wordBefore) && /^\p{Lu}/u.test(trimmedNext)) {
    return false;
  }
  if (/[eE]$/.test(before) && /^\d/.test(trimmedNext)) {
    return false;
  }
  return true;
}

/** Phone/ISBN: `555-\n1234` → `555-1234` (keep hyphen, no space). */
function isDigitHyphenContinueWrap(prev: string, next: string): boolean {
  if (!prev.endsWith("-")) {
    return false;
  }
  const before = lastNonSpaceChar(prev.slice(0, -1));
  const trimmed = next.replace(/^[ \t]+/, "");
  return before !== "" && /\d/.test(before) && /^\d/.test(trimmed);
}

/** `Churchill-\nRoosevelt` → keep hyphen; `1.5e-\n10` → keep minus. */
function isKeptHyphenContinueWrap(prev: string, next: string): boolean {
  if (!prev.endsWith("-")) {
    return false;
  }
  const before = lastNonSpaceChar(prev.slice(0, -1));
  const trimmed = next.replace(/^[ \t]+/, "");
  if (before === "" || trimmed === "") {
    return false;
  }
  const wordBefore = prev.slice(0, -1).match(/[\p{L}\p{N}]+$/u)?.[0] ?? "";
  if (/^\p{Lu}/u.test(wordBefore) && /^\p{Lu}/u.test(trimmed)) {
    return true;
  }
  return /[eE]$/.test(before) && /^\d/.test(trimmed);
}

function isCjkTightJoin(prev: string, next: string): boolean {
  const left = lastNonSpaceChar(prev);
  const right = next.replace(/^[ \t]+/, "")[0];
  if (!left || !right) {
    return false;
  }
  // Ellipsis / CJK commas before Han/kana should not grow an ASCII space.
  const leftOk = CJK_CHAR.test(left) || /[…、，]/.test(left);
  return leftOk && CJK_CHAR.test(right);
}

function isUrlContinueWrap(prev: string, next: string): boolean {
  const line = lastLine(prev);
  if (!URL_LINE_END.test(line)) {
    return false;
  }
  // URL already closed by sentence punctuation — never glue the next sentence.
  if (/[.?!…]["'”’)\]]*$/u.test(line)) {
    return false;
  }
  // Caller (shouldKeepBreak) already skips blank next lines.
  const trimmed = next.replace(/^[ \t]+/, "");
  // Structural URL continuations always glue.
  if (/^[/?#&=]/.test(trimmed)) {
    return true;
  }
  // Host still incomplete (no TLD yet): glue alnum / dot fragments.
  if (!/\.[a-z]{2,}(?:\/\S*)?$/i.test(line)) {
    return /^[A-Za-z0-9.-]/.test(trimmed);
  }
  // Finished TLD/path — do not fuse following prose.
  return false;
}

function isEmailContinueWrap(prev: string, next: string): boolean {
  const line = lastLine(prev);
  if (!/[\p{L}\p{N}._+-]@[\p{L}\p{N}.-]+$/u.test(line)) {
    return false;
  }
  if (/[.?!…]["'”’)\]]*$/u.test(line)) {
    return false;
  }
  // Caller (shouldKeepBreak) already skips blank next lines.
  const trimmed = next.replace(/^[ \t]+/, "");
  // Domain incomplete (no TLD): glue. Finished domains leave prose alone.
  if (!/@[\p{L}\p{N}.-]+\.[a-z]{2,}$/iu.test(line)) {
    return /^[A-Za-z0-9.-]/.test(trimmed);
  }
  return false;
}

/** Em/en-dash soft wrap: keep the dash, drop the line break (no extra space). */
function isUnicodeDashWrap(prev: string, next: string): boolean {
  return /[—–]$/u.test(prev) && startsWithWordChar(next);
}

function isUrlSlashWrap(prev: string, next: string): boolean {
  if (!prev.endsWith("/")) {
    return false;
  }
  const trimmed = next.replace(/^[ \t]+/, "");
  return trimmed !== "" && /[A-Za-z0-9._~-]/.test(trimmed[0]);
}

function isBackslashPathWrap(prev: string, next: string): boolean {
  if (!prev.endsWith("\\")) {
    return false;
  }
  const trimmed = next.replace(/^[ \t]+/, "");
  return trimmed !== "" && /[A-Za-z0-9._~\\-]/.test(trimmed[0]);
}

function isEmailAtWrap(prev: string, next: string): boolean {
  const trimmed = next.replace(/^[ \t]+/, "");
  if (!trimmed.startsWith("@")) {
    return false;
  }
  return /[\p{L}\p{N}._+-]$/u.test(prev);
}

/** `3.\n14` / `３．\n１４` — glue without treating the dot as a sentence end. */
function isNumericDotWrap(prev: string, next: string): boolean {
  if (!/[\d０-９][.．]$/u.test(lastLine(prev))) {
    return false;
  }
  const trimmed = next.replace(/^[ \t]+/, "");
  return /^[\d０-９]/u.test(trimmed);
}

function isAllCapsHeading(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 2 || trimmed.length > 80) {
    return false;
  }
  if (!/^[\p{Lu}0-9][\p{Lu}0-9 ,.'’:\-]*$/u.test(trimmed)) {
    return false;
  }
  return /\p{Lu}/u.test(trimmed);
}

function looksLikeNewSentence(prev: string, next: string): boolean {
  const line = lastLine(prev);
  if (CJK_SENTENCE_END.test(line)) {
    return true;
  }
  if (!SENTENCE_END.test(line)) {
    return false;
  }
  if (NON_SENTENCE_ABBREV.test(line)) {
    return false;
  }
  const trimmed = next.replace(/^[ \t]+/, "");
  if (OPENING_QUOTE.test(trimmed)) {
    return true;
  }
  return STARTS_CAPITAL.test(trimmed);
}

function shouldKeepBreak(prev: string, next: string): boolean {
  const trimmedNext = next.replace(/^[ \t]+/, "");
  if (trimmedNext === "") {
    return true;
  }
  if (LIST_OR_HEADING.test(trimmedNext) || INDENTED.test(next)) {
    return true;
  }
  if (
    isHyphenWrap(prev, next) ||
    isDigitHyphenContinueWrap(prev, next) ||
    isKeptHyphenContinueWrap(prev, next) ||
    isUnicodeDashWrap(prev, next) ||
    isUrlSlashWrap(prev, next) ||
    isUrlContinueWrap(prev, next) ||
    isBackslashPathWrap(prev, next) ||
    isEmailAtWrap(prev, next) ||
    isEmailContinueWrap(prev, next) ||
    isNumericDotWrap(prev, next) ||
    isCjkTightJoin(prev, next)
  ) {
    return false;
  }
  // Pipe table rows: keep structure when either side looks tabular.
  if (
    trimmedNext.startsWith("|") ||
    (lastLine(prev).includes("|") && trimmedNext.includes("|"))
  ) {
    return true;
  }
  if (isAllCapsHeading(lastLine(prev)) && STARTS_CAPITAL.test(trimmedNext)) {
    return true;
  }
  return looksLikeNewSentence(prev, next);
}

function joinPair(prev: string, next: string): string {
  const trimmedNext = next.replace(/^[ \t]+/, "");
  if (isHyphenWrap(prev, next)) {
    return `${prev.slice(0, -1).replace(/[ \t]+$/, "")}${trimmedNext}`;
  }
  if (
    isDigitHyphenContinueWrap(prev, next) ||
    isKeptHyphenContinueWrap(prev, next) ||
    isUnicodeDashWrap(prev, next) ||
    isUrlSlashWrap(prev, next) ||
    isUrlContinueWrap(prev, next) ||
    isBackslashPathWrap(prev, next) ||
    isEmailAtWrap(prev, next) ||
    isEmailContinueWrap(prev, next) ||
    isNumericDotWrap(prev, next) ||
    isCjkTightJoin(prev, next)
  ) {
    return `${prev}${trimmedNext}`;
  }
  if (prev === "") {
    return trimmedNext;
  }
  return `${prev} ${trimmedNext}`;
}

function fixParagraph(paragraph: string): { text: string; joined: number } {
  const lines = paragraph.split("\n");
  if (lines.length <= 1) {
    return { text: paragraph, joined: 0 };
  }

  let joined = 0;
  let acc = lines[0];
  for (let i = 1; i < lines.length; i += 1) {
    const next = lines[i];
    if (shouldKeepBreak(acc, next)) {
      acc = `${acc}\n${next}`;
    } else {
      acc = joinPair(acc, next);
      joined += 1;
    }
  }
  return { text: acc, joined };
}

export function fixPdfLineBreaks(input: string): FixPdfLineBreaksResult {
  if (input === "") {
    return { text: "", joinedBreakCount: 0 };
  }

  // Soft hyphen (U+00AD): join across the break, then strip any leftovers.
  const withNewlines = normalizeNewlines(input)
    .replace(/[ \t]*\u00AD\n/g, "")
    .replace(/\u00AD/g, "");
  const normalized = collapseExcessBlankLines(
    trimTrailingSpacesPerLine(normalizeNbsp(withNewlines).text),
  );

  if (normalized.trim() === "") {
    return { text: "", joinedBreakCount: 0 };
  }

  const paragraphs = normalized.split(/\n{2,}/);
  let joinedBreakCount = 0;
  const fixed = paragraphs.map((paragraph) => {
    const result = fixParagraph(paragraph);
    joinedBreakCount += result.joined;
    return result.text;
  });

  return {
    text: fixed.join("\n\n"),
    joinedBreakCount,
  };
}
