import {
  collapseExcessBlankLines,
  normalizeNbsp,
  normalizeNewlines,
  stripInvisibleChars,
  trimTrailingSpacesPerLine,
} from "./unicode";

export type CleanMode = "plain" | "html";

export interface CleanOptions {
  mode: CleanMode;
}

export interface CleanResult {
  text: string;
  removedInvisibleCount: number;
}

const ANCHOR_TOKEN_PREFIX = "\uE000ANCHOR";
const CODE_TOKEN_PREFIX = "\uE000CODE";
const FENCE_TOKEN_PREFIX = "\uE000FENCE";
const INDENT_TOKEN_PREFIX = "\uE000INDENT";
const ESCAPE_TOKEN_PREFIX = "\uE000ESC";
const TOKEN_SUFFIX = "\uE001";

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Controls / line separators unsafe in mailto (includes NEL and Unicode line breaks). */
const UNSAFE_MAIL_CHARS = /[\u0000-\u001F\u007F\u0085\u2028\u2029]/;
/** Format controls left in text (ZWJ/ZWNJ etc.) — reject inside hrefs. */
const FORMAT_CONTROL_CHARS = /\p{Cf}/u;

function hasUnsafeMailContent(value: string): boolean {
  // Callers only pass mailto: URLs. Allow ordinary spaces in query values
  // (e.g. subject=Hello%20World) but reject controls / Unicode line breaks.
  return (
    /%0[ad9]|%c2%85|%e2%80%[a8a9]/i.test(value) ||
    UNSAFE_MAIL_CHARS.test(value)
  );
}

function normalizeMailQueryKey(rawKey: string): string | null {
  let key = rawKey;
  try {
    key = decodeURIComponent(key.replace(/\+/g, " "));
  } catch {
    return null;
  }
  // Strip format controls / soft hyphen so c%C2%ADc or c\u200Ccc still match.
  key = key.replace(/[\u00AD\p{Cf}]/gu, "");
  return key.trim().toLowerCase();
}

/** Reject mailto recipients smuggled via to/cc/bcc query params. */
function hasMailRecipientInjection(value: string): boolean {
  const body = value.slice(7);
  const queryIndex = body.search(/[?&]/);
  if (queryIndex === -1) {
    return false;
  }
  const query = body.slice(queryIndex + 1);
  for (const part of query.split(/[&;]/)) {
    if (part === "") {
      continue;
    }
    const key = normalizeMailQueryKey(part.split("=", 1)[0]);
    if (key === null || key === "to" || key === "cc" || key === "bcc") {
      return true;
    }
  }
  return false;
}

/** Returns true when a URL is safe to use in an <a href>. */
export function isSafeHref(href: string): boolean {
  const raw = href.trim();
  if (raw === "" || /[\s\u0000-\u001F\u007F\u0085\u2028\u2029]/.test(raw)) {
    return false;
  }
  // Fail closed on zero-width / format controls (spoofed hosts or paths).
  if (FORMAT_CONTROL_CHARS.test(raw)) {
    return false;
  }

  const lower = raw.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("//")
  ) {
    return false;
  }

  try {
    if (lower.startsWith("mailto:")) {
      let decoded = raw;
      for (let i = 0; i < 8; i += 1) {
        if (
          hasUnsafeMailContent(decoded) ||
          hasMailRecipientInjection(decoded) ||
          FORMAT_CONTROL_CHARS.test(decoded)
        ) {
          return false;
        }
        try {
          const next = decodeURIComponent(decoded);
          if (next === decoded) {
            return (
              /^mailto:[^\s]+$/i.test(raw) &&
              !hasMailRecipientInjection(decoded) &&
              !FORMAT_CONTROL_CHARS.test(decoded)
            );
          }
          decoded = next;
        } catch {
          return false;
        }
      }
      // Fail closed if still changing after the decode cap.
      return false;
    }

    // Require a literal absolute http(s) prefix so `https:example.com` is rejected.
    if (!/^https?:\/\//i.test(raw)) {
      return false;
    }
    // Decode percent-encoding so hidden Cf (e.g. %E2%80%8D) cannot sneak into hrefs.
    let decodedHttp = raw;
    let httpDecodeStable = false;
    for (let i = 0; i < 8; i += 1) {
      if (FORMAT_CONTROL_CHARS.test(decodedHttp)) {
        return false;
      }
      try {
        const next = decodeURIComponent(decodedHttp);
        if (next === decodedHttp) {
          httpDecodeStable = true;
          break;
        }
        decodedHttp = next;
      } catch {
        return false;
      }
    }
    // Fail closed if still nested beyond the decode cap, or Cf remains.
    if (!httpDecodeStable || FORMAT_CONTROL_CHARS.test(decodedHttp)) {
      return false;
    }
    const url = new URL(raw);
    // Prefix check above already requires http(s); URL() confirms parseability.
    // Reject userinfo (https://paypal.com@evil.com) — browser host is evil.com.
    if (url.username !== "" || url.password !== "") {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Extract markdown link/image destination allowing nested (). */
export function extractMdDestination(
  input: string,
  openIndex: number,
): { dest: string; end: number } | null {
  if (input[openIndex] !== "(") {
    return null;
  }
  let depth = 0;
  let inDouble = false;
  let inSingle = false;
  let inAngle = false;
  for (let i = openIndex; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "\\") {
      // Skip the escaped character so \) / \( do not change depth.
      i += 1;
      continue;
    }
    if (inAngle) {
      if (ch === ">") {
        inAngle = false;
      }
      continue;
    }
    if (inDouble) {
      if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (ch === "<") {
      inAngle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        const rawDest = input.slice(openIndex + 1, i);
        const dest = rawDest.replace(/\\([\\()])/g, "$1");
        return { dest, end: i };
      }
    }
  }
  return null;
}

function isEscapedAt(input: string, index: number): boolean {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && input[i] === "\\"; i -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

/** Decode common HTML entities CommonMark allows inside link destinations. */
function decodeMdDestinationEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#x([0-9a-f]{1,6});/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : _m;
    })
    .replace(/&#([0-9]{1,7});/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : _m;
    });
}

/** Strip optional <...> wrapping and markdown link titles from a destination. */
export function normalizeMdDestination(raw: string): string {
  let dest = raw.trim();
  const titled = /^(\S+)\s+(["'])([\s\S]*)\2\s*$/.exec(dest);
  if (titled) {
    dest = titled[1];
  }
  if (dest.startsWith("<") && dest.endsWith(">")) {
    dest = dest.slice(1, -1).trim();
  }
  return decodeMdDestinationEntities(dest);
}

function findBalancedClosingBracket(
  input: string,
  openIndex: number,
): number {
  let depth = 0;
  for (let i = openIndex; i < input.length; i += 1) {
    const ch = input[i];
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

function replaceMdLinksAndImages(
  input: string,
  handlers: {
    onImage: (alt: string, dest: string) => string;
    onLink: (label: string, dest: string) => string;
  },
): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    if (input.startsWith("![", i) && !isEscapedAt(input, i)) {
      const altEnd = findBalancedClosingBracket(input, i + 1);
      if (altEnd !== -1 && input[altEnd + 1] === "(") {
        const parsed = extractMdDestination(input, altEnd + 1);
        if (parsed) {
          const alt = input.slice(i + 2, altEnd);
          out += handlers.onImage(alt, parsed.dest);
          i = parsed.end + 1;
          continue;
        }
      }
    }

    if (input[i] === "[" && !isEscapedAt(input, i)) {
      const labelEnd = findBalancedClosingBracket(input, i);
      if (labelEnd !== -1 && input[labelEnd + 1] === "(") {
        const parsed = extractMdDestination(input, labelEnd + 1);
        if (parsed) {
          const rawLabel = input
            .slice(i + 1, labelEnd)
            .replace(/\\([\\[\]])/g, "$1");
          // Flatten any images inside the label to alt text before handing off.
          const label = replaceMdLinksAndImages(rawLabel, {
            onImage: (alt) => alt,
            onLink: (inner) => inner,
          });
          out += handlers.onLink(label, parsed.dest);
          i = parsed.end + 1;
          continue;
        }
      }
    }

    out += input[i];
    i += 1;
  }
  return out;
}

function stripPrivateTokens(input: string): string {
  return input.replace(/[\uE000\uE001]/g, "");
}

function protectFences(input: string): {
  text: string;
  fences: string[];
} {
  const fences: string[] = [];
  const lines = input.split("\n");
  const outLines: string[] = [];
  let i = 0;
  while (i < lines.length) {
    // Fence at line start (any indent). Prefer fences over indented-code so
    // AI-indented ``` blocks still work; mid-line ``` stays for inline code.
    const open = /^([ \t]*)(`{3,})([^`]*)$/.exec(lines[i]);
    if (!open) {
      outLines.push(lines[i]);
      i += 1;
      continue;
    }
    const openLen = open[2].length;
    const info = open[3].trim();
    const bodyLines: string[] = [];
    let j = i + 1;
    let closed = false;
    while (j < lines.length) {
      const close = /^([ \t]*)(`{3,})[ \t]*$/.exec(lines[j]);
      if (close && close[2].length >= openLen) {
        closed = true;
        break;
      }
      bodyLines.push(lines[j]);
      j += 1;
    }
    // Normalize stored fences to ```…``` so fenceBody stays simple.
    const body = bodyLines.join("\n");
    const block = closed
      ? `\`\`\`${info}\n${body}\n\`\`\``
      : `\`\`\`${info}\n${body}`;
    const token = `${FENCE_TOKEN_PREFIX}${fences.length}${TOKEN_SUFFIX}`;
    fences.push(block);
    outLines.push(token);
    i = closed ? j + 1 : lines.length;
  }
  return { text: outLines.join("\n"), fences };
}

function restoreFences(input: string, fences: string[]): string {
  return input.replace(
    new RegExp(`${FENCE_TOKEN_PREFIX}(\\d+)${TOKEN_SUFFIX}`, "g"),
    (_m, index: string) => fences[Number(index)],
  );
}

function fenceBody(fence: string): string {
  // Every protected fence starts with ``` (closed or EOF-unclosed).
  const open = (/^```[^\n]*\n?([\s\S]*?)```$/.exec(fence) ??
    /^```[^\n]*\n?([\s\S]*)$/.exec(fence))!;
  // Drop trailing whitespace-only lines (often indent before the closing fence).
  let body = open[1].replace(/(?:\n[ \t]*)+$/, "").replace(/^\n/, "");
  const lines = body.split("\n");
  if (
    lines.length > 0 &&
    lines.every((line) => line === "" || /^(?: {4}|\t)/.test(line))
  ) {
    body = lines.map((line) => line.replace(/^(?: {4}|\t)/, "")).join("\n");
  }
  return body;
}

function fenceToHtml(fence: string): string {
  return `<pre><code>${escapeHtml(fenceBody(fence))}</code></pre>`;
}

/** Protect 4-space / tab indented code blocks from markdown transforms. */
function protectIndentedCode(input: string): {
  text: string;
  blocks: string[];
} {
  const blocks: string[] = [];
  const lines = input.split("\n");
  const out: string[] = [];
  let i = 0;
  const isListMarkerText = (text: string): boolean =>
    /^([-*+]|\d+\.)(?:[ \t]|$)/.test(text) && !isThematicBreak(text);

  const isIndentedCodeLine = (line: string, index: number): boolean => {
    if (!/^(?: {4}|\t)/.test(line)) {
      return false;
    }
    // Nested lists at any indent depth beat indented-code promotion.
    const trimmedLeft = line.replace(/^[ \t]+/, "");
    if (isListMarkerText(trimmedLeft)) {
      return false;
    }
    // Indented continuations under a list stay with the list (not <pre>).
    for (let k = index - 1; k >= 0; k -= 1) {
      if (lines[k].trim() === "") {
        break;
      }
      const prev = lines[k].replace(/^[ \t]+/, "");
      if (isListMarkerText(prev)) {
        return false;
      }
      if (/^(?: {4}|\t)/.test(lines[k])) {
        continue;
      }
      break;
    }
    return true;
  };

  while (i < lines.length) {
    if (isIndentedCodeLine(lines[i], i)) {
      const chunk: string[] = [];
      while (i < lines.length) {
        if (isIndentedCodeLine(lines[i], i)) {
          chunk.push(lines[i].replace(/^(?: {4}|\t)/, ""));
          i += 1;
          continue;
        }
        // After normalizeWhitespace, at most one blank line separates blocks.
        if (
          lines[i].trim() === "" &&
          i + 1 < lines.length &&
          isIndentedCodeLine(lines[i + 1], i + 1)
        ) {
          chunk.push("");
          i += 1;
          continue;
        }
        break;
      }
      const token = `${INDENT_TOKEN_PREFIX}${blocks.length}${TOKEN_SUFFIX}`;
      blocks.push(chunk.join("\n"));
      out.push(token);
      continue;
    }
    out.push(lines[i]);
    i += 1;
  }
  return { text: out.join("\n"), blocks };
}

function restoreIndentedCode(
  input: string,
  blocks: string[],
  wrap: (body: string) => string,
): string {
  return input.replace(
    new RegExp(`${INDENT_TOKEN_PREFIX}(\\d+)${TOKEN_SUFFIX}`, "g"),
    (_m, index: string) => wrap(blocks[Number(index)]),
  );
}

function restoreAnchors(input: string, anchors: string[]): string {
  return input.replace(
    new RegExp(`${ANCHOR_TOKEN_PREFIX}(\\d+)${TOKEN_SUFFIX}`, "g"),
    (_m, index: string) => anchors[Number(index)],
  );
}

function protectInlineCodes(input: string): {
  text: string;
  codes: string[];
} {
  const codes: string[] = [];
  let text = "";
  let i = 0;
  while (i < input.length) {
    if (input[i] !== "`") {
      text += input[i];
      i += 1;
      continue;
    }
    let openLen = 0;
    while (i + openLen < input.length && input[i + openLen] === "`") {
      openLen += 1;
    }
    let j = i + openLen;
    let closed = false;
    while (j < input.length && input[j] !== "\n") {
      if (input[j] !== "`") {
        j += 1;
        continue;
      }
      let closeLen = 0;
      while (j + closeLen < input.length && input[j + closeLen] === "`") {
        closeLen += 1;
      }
      if (closeLen === openLen) {
        let code = input.slice(i + openLen, j);
        // CommonMark: one leading/trailing space is stripped when both exist.
        if (
          code.length >= 2 &&
          code.startsWith(" ") &&
          code.endsWith(" ")
        ) {
          code = code.slice(1, -1);
        }
        const token = `${CODE_TOKEN_PREFIX}${codes.length}${TOKEN_SUFFIX}`;
        codes.push(code);
        text += token;
        i = j + closeLen;
        closed = true;
        break;
      }
      j += closeLen;
    }
    if (!closed) {
      text += input.slice(i, i + openLen);
      i += openLen;
    }
  }
  return { text, codes };
}

/** Restore inline code with enough backticks to wrap inner ticks. */
function wrapPlainInlineCode(code: string): string {
  let n = 1;
  while (code.includes("`".repeat(n))) {
    n += 1;
  }
  const needsPad =
    code.startsWith("`") ||
    code.endsWith("`") ||
    code.startsWith(" ") ||
    code.endsWith(" ");
  const pad = needsPad ? " " : "";
  const ticks = "`".repeat(n);
  return `${ticks}${pad}${code}${pad}${ticks}`;
}

function restoreInlineCodes(
  input: string,
  codes: string[],
  wrap: (code: string) => string,
): string {
  return input.replace(
    new RegExp(`${CODE_TOKEN_PREFIX}(\\d+)${TOKEN_SUFFIX}`, "g"),
    (_m, index: string) => wrap(codes[Number(index)]),
  );
}

/** Protect `\*` / `\~` so emphasis / strike do not consume escaped markers. */
function protectEscapedDelimiters(input: string): {
  text: string;
  chars: string[];
} {
  const chars: string[] = [];
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    if (
      input[i] === "\\" &&
      i + 1 < input.length &&
      (input[i + 1] === "*" || input[i + 1] === "~") &&
      !isEscapedAt(input, i)
    ) {
      const token = `${ESCAPE_TOKEN_PREFIX}${chars.length}${TOKEN_SUFFIX}`;
      chars.push(input[i + 1]);
      out += token;
      i += 1;
      continue;
    }
    out += input[i];
  }
  return { text: out, chars };
}

function restoreEscapedDelimiters(input: string, chars: string[]): string {
  return input.replace(
    new RegExp(`${ESCAPE_TOKEN_PREFIX}(\\d+)${TOKEN_SUFFIX}`, "g"),
    (_m, index: string) => chars[Number(index)],
  );
}

function isThematicBreak(line: string): boolean {
  return /^\s*(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})[ \t]*$/.test(
    line,
  );
}

function isFenceTokenLine(line: string): boolean {
  return new RegExp(`^${FENCE_TOKEN_PREFIX}\\d+${TOKEN_SUFFIX}$`).test(line);
}

function isIndentTokenLine(line: string): boolean {
  return new RegExp(`^${INDENT_TOKEN_PREFIX}\\d+${TOKEN_SUFFIX}$`).test(line);
}

/** ASCII + fullwidth alphanumerics/underscore — treated as word chars for emphasis. */
const WORD_CHAR = String.raw`\w\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A`;

/** Asterisk emphasis only — underscore forms are left alone (identifiers/dunders). */
function applyEmphasis(text: string): string {
  let out = text;
  // Triple markers first so ***x*** does not leave stray asterisks.
  out = out.replace(
    new RegExp(
      String.raw`(?<![*${WORD_CHAR}])\*\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*\*`,
      "g",
    ),
    "$1",
  );
  // Allow single * inside **...** so nested italic survives; still block n**2 via lookbehind.
  // Repeat so adjacent **a****b** can close on a later pass after the shared *** * run splits.
  const strongPlain = new RegExp(
    String.raw`(?<![*${WORD_CHAR}])\*\*(?!\s)((?:(?!\*\*)[^\n])+?)(?<!\s)\*\*`,
    "g",
  );
  for (let i = 0; i < 8; i += 1) {
    const next = out.replace(strongPlain, "$1");
    if (next === out) {
      break;
    }
    out = next;
  }
  out = out.replace(/~~((?:(?!~~)[^\n])+?)~~/g, "$1");
  // Require non-word outside delimiters so "2*3*4" / "２*３*４" stay intact.
  out = out.replace(
    new RegExp(
      String.raw`(?<![*${WORD_CHAR}])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![*${WORD_CHAR}])`,
      "g",
    ),
    "$1",
  );
  return out;
}

function stripListAndHeadingMarkers(line: string): string {
  if (isThematicBreak(line) || isFenceTokenLine(line) || isIndentTokenLine(line)) {
    return line;
  }
  let out = line.replace(/^#{1,6}[ \t]+/g, "");
  // Peel nested/spaced blockquote markers (e.g. `> >` / `>>`).
  out = out.replace(/^(?:>{1,3}[ \t]?)+/g, "");
  out = out.replace(/^\s*[-*+](?:[ \t]+|$)/g, "");
  out = out.replace(/^\s*\d+\.(?:[ \t]+|$)/g, "");
  return out;
}

function stripMarkdownToPlain(
  input: string,
  fences: string[],
  indentBlocks: string[],
): string {
  // Fences/indents already protected. Links run before invisible strip so
  // destinations are judged with ZWSP/Cf still present (HTML path); plain
  // only needs labels but shares the same ordering.
  const protectedCodes = protectInlineCodes(input);
  let text = replaceMdLinksAndImages(protectedCodes.text, {
    onImage: (alt) => alt,
    onLink: (label) => label,
  });
  text = stripInvisibleChars(text).text;
  text = normalizeWhitespace(text).text;
  text = text
    .split("\n")
    .map((line) => stripListAndHeadingMarkers(line))
    .join("\n");
  const escaped = protectEscapedDelimiters(text);
  text = applyEmphasis(escaped.text);
  text = restoreEscapedDelimiters(text, escaped.chars);
  // Drop leading spaces left by NBSP→space on non-code lines.
  text = text
    .split("\n")
    .map((line) =>
      isFenceTokenLine(line) || isIndentTokenLine(line)
        ? line
        : line.replace(/^[ \t]+/, ""),
    )
    .join("\n");
  text = restoreInlineCodes(text, protectedCodes.codes, wrapPlainInlineCode);
  text = restoreIndentedCode(text, indentBlocks, (body) => body);
  // Re-collapse: empty image/link sinks can reopen \n{3,} runs.
  return collapseExcessBlankLines(restoreFences(text, fences));
}

function renderMarkdownLink(labelHtml: string, hrefRaw: string): string {
  if (!isSafeHref(hrefRaw)) {
    return labelHtml;
  }
  return `<a href="${escapeHtml(hrefRaw)}" rel="noopener noreferrer">${labelHtml}</a>`;
}

function applyHtmlEmphasis(text: string): string {
  // Inline codes are already tokenized before this runs in markdownToHtml.
  const escaped = protectEscapedDelimiters(text);
  let out = escaped.text;
  out = out.replace(
    new RegExp(
      String.raw`(?<![*${WORD_CHAR}])\*\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*\*`,
      "g",
    ),
    "<strong><em>$1</em></strong>",
  );
  const strongHtml = new RegExp(
    String.raw`(?<![*${WORD_CHAR}])\*\*(?!\s)((?:(?!\*\*)[^\n])+?)(?<!\s)\*\*`,
    "g",
  );
  const emInside = new RegExp(
    String.raw`(?<![*${WORD_CHAR}])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![*${WORD_CHAR}])`,
    "g",
  );
  // Repeat so adjacent **a****b** can close after the first pass splits the **** run.
  for (let i = 0; i < 8; i += 1) {
    const next = out.replace(strongHtml, (_, inner: string) => {
      const withEm = inner.replace(emInside, "<em>$1</em>");
      return `<strong>${withEm}</strong>`;
    });
    if (next === out) {
      break;
    }
    out = next;
  }
  out = out.replace(/~~((?:(?!~~)[^\n])+?)~~/g, "<del>$1</del>");
  out = out.replace(emInside, "<em>$1</em>");
  return restoreEscapedDelimiters(out, escaped.chars);
}

function isListLine(line: string): boolean {
  if (isThematicBreak(line)) {
    return false;
  }
  return /^\s*([-*+]|\d+\.)(?:[ \t]+|$)/.test(line);
}

function isOrderedListLine(line: string): boolean {
  // Callers only pass lines that already passed isListLine (which rejects HR).
  return /^\s*\d+\.(?:[ \t]+|$)/.test(line);
}

/** After escapeHtml, markdown `>` becomes `&gt;` (possibly repeated). */
function isBlockquoteLine(line: string): boolean {
  return /^(?:&gt;)+(?:[ \t]|$)/.test(line);
}

function stripBlockquoteMarker(line: string): string {
  return line.replace(/^(?:&gt;[ \t]?)+/, "");
}

function markdownToHtml(
  input: string,
  fences: string[],
  indentBlocks: string[],
): string {
  // Fences/indents already protected. Resolve links BEFORE invisible-char
  // stripping so ZWSP/Cf in destinations still fail isSafeHref (phishing).
  const protectedCodes = protectInlineCodes(input);
  const anchors: string[] = [];

  const withLinks = replaceMdLinksAndImages(protectedCodes.text, {
    // Empty alt keeps a non-trimming placeholder so image-only input isn't wiped.
    // U+FFFC survives invisible-strip (ZWSP would be removed) and trim().
    onImage: (alt) => (alt === "" ? "\uFFFC" : alt),
    onLink: (label, dest) => {
      const cleanLabel = stripInvisibleChars(label).text;
      const labelHtml = applyHtmlEmphasis(escapeHtml(cleanLabel));
      // Expand any inline-code tokens inside the destination to raw text (never HTML).
      const destExpanded = restoreInlineCodes(
        normalizeMdDestination(dest),
        protectedCodes.codes,
        (code) => code,
      );
      const rendered = renderMarkdownLink(labelHtml, destExpanded);
      const token = `${ANCHOR_TOKEN_PREFIX}${anchors.length}${TOKEN_SUFFIX}`;
      anchors.push(rendered);
      return token;
    },
  });

  const stripped = stripInvisibleChars(withLinks);
  const normalized = normalizeWhitespace(stripped.text);
  // Keep anchors/codes tokenized through emphasis/block transforms so hrefs stay intact.
  const escaped = escapeHtml(normalized.text);
  const lines = escaped.split("\n");

  const inline = (line: string): string => {
    let out = applyHtmlEmphasis(line);
    out = out.replace(/^######\s+(.+)$/g, "<h6>$1</h6>");
    out = out.replace(/^#####\s+(.+)$/g, "<h5>$1</h5>");
    out = out.replace(/^####\s+(.+)$/g, "<h4>$1</h4>");
    out = out.replace(/^###\s+(.+)$/g, "<h3>$1</h3>");
    out = out.replace(/^##\s+(.+)$/g, "<h2>$1</h2>");
    out = out.replace(/^#\s+(.+)$/g, "<h1>$1</h1>");
    return out;
  };

  const renderListRun = (listLines: string[]): string => {
    const items = listLines
      .map((line) => line.replace(/^\s*([-*+]|\d+\.)(?:[ \t]+|$)/, ""))
      .map((item) => `<li>${applyHtmlEmphasis(item)}</li>`)
      .join("");
    const ordered = isOrderedListLine(listLines[0]);
    if (!ordered) {
      return `<ul>${items}</ul>`;
    }
    const start = Number(/^\s*(\d+)\./.exec(listLines[0])![1]);
    return start > 1
      ? `<ol start="${start}">${items}</ol>`
      : `<ol>${items}</ol>`;
  };

  const renderNonListRun = (runLines: string[]): string => {
    const rendered = runLines.map(inline);
    const hasHeading = rendered.some((line) => /^<h[1-6]>/.test(line));
    if (hasHeading) {
      return rendered
        .map((line) => (/^<h[1-6]>/.test(line) ? line : `<p>${line}</p>`))
        .join("");
    }
    return `<p>${rendered.join("<br>")}</p>`;
  };

  const parts: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (lines[i].trim() === "") {
      i += 1;
      continue;
    }
    if (isFenceTokenLine(lines[i]) || isIndentTokenLine(lines[i])) {
      parts.push(lines[i]);
      i += 1;
      continue;
    }
    if (isThematicBreak(lines[i])) {
      parts.push("<hr>");
      i += 1;
      continue;
    }
    if (isBlockquoteLine(lines[i])) {
      const quoteLines: string[] = [];
      while (i < lines.length && isBlockquoteLine(lines[i])) {
        quoteLines.push(stripBlockquoteMarker(lines[i]));
        i += 1;
      }
      const inner = quoteLines.map(inline).join("<br>");
      parts.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }
    if (isListLine(lines[i])) {
      const orderedRun = isOrderedListLine(lines[i]);
      const listLines: string[] = [];
      while (i < lines.length) {
        if (lines[i].trim() === "") {
          // After normalizeWhitespace, at most one blank line separates items.
          const next = lines[i + 1];
          if (
            next !== undefined &&
            isListLine(next) &&
            isOrderedListLine(next) === orderedRun
          ) {
            i += 1;
            continue;
          }
          break;
        }
        if (
          !isListLine(lines[i]) ||
          isOrderedListLine(lines[i]) !== orderedRun
        ) {
          break;
        }
        listLines.push(lines[i]);
        i += 1;
      }
      parts.push(renderListRun(listLines));
      continue;
    }

    const run: string[] = [];
    while (i < lines.length && lines[i].trim() !== "") {
      if (
        isListLine(lines[i]) ||
        isThematicBreak(lines[i]) ||
        isBlockquoteLine(lines[i]) ||
        isFenceTokenLine(lines[i]) ||
        isIndentTokenLine(lines[i])
      ) {
        break;
      }
      run.push(lines[i]);
      i += 1;
    }
    parts.push(renderNonListRun(run));
  }

  // Join without separators so adjacent runs in one tight block stay compact
  // (e.g. list immediately followed by a heading).
  const withAnchors = restoreAnchors(parts.join(""), anchors);
  const withCodes = restoreInlineCodes(
    withAnchors,
    protectedCodes.codes,
    (code) => `<code>${escapeHtml(code)}</code>`,
  );
  const withIndents = restoreIndentedCode(
    withCodes,
    indentBlocks,
    (body) => `<pre><code>${escapeHtml(body)}</code></pre>`,
  );
  return restoreFences(
    withIndents,
    fences.map((fence) => fenceToHtml(fence)),
  );
}

function normalizeWhitespace(input: string): {
  text: string;
  nbspReplacedCount: number;
} {
  const nbsp = normalizeNbsp(input);
  return {
    text: collapseExcessBlankLines(trimTrailingSpacesPerLine(nbsp.text)),
    nbspReplacedCount: nbsp.replacedCount,
  };
}

export function cleanAiOutput(input: string, options: CleanOptions): CleanResult {
  if (input === "") {
    return { text: "", removedInvisibleCount: 0 };
  }

  const normalizedInput = normalizeNewlines(input);
  // Protect fences/indents before NBSP→space so pasted NBSP indent is not code.
  // Do not strip invisibles yet — link destinations must be judged with ZWSP/Cf.
  const fenced = protectFences(stripPrivateTokens(normalizedInput));
  const indented = protectIndentedCode(fenced.text);

  const strippedForCount = stripInvisibleChars(indented.text);
  const normalizedForCount = normalizeWhitespace(strippedForCount.text);
  const removedInvisibleCount =
    strippedForCount.removedCount + normalizedForCount.nbspReplacedCount;

  if (normalizedForCount.text.trim() === "") {
    return { text: "", removedInvisibleCount };
  }

  // Normalize NBSP inside stored fence/indent bodies as well.
  const fences = fenced.fences.map((fence) => {
    const withoutInvisible = stripInvisibleChars(fence).text;
    return trimTrailingSpacesPerLine(normalizeNbsp(withoutInvisible).text);
  });
  const indentBlocks = indented.blocks.map((block) => {
    const withoutInvisible = stripInvisibleChars(block).text;
    return trimTrailingSpacesPerLine(normalizeNbsp(withoutInvisible).text);
  });

  if (options.mode === "html") {
    return {
      text: markdownToHtml(indented.text, fences, indentBlocks),
      removedInvisibleCount,
    };
  }

  return {
    text: stripMarkdownToPlain(indented.text, fences, indentBlocks),
    removedInvisibleCount,
  };
}
