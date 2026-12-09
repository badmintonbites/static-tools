/** Pure helpers: format AI drafts for email replies. */

export const SOFT_CHAR_COUNT = 200_000;
export const SUBJECT_SOFT = 78;

export function softPasteWarning(charCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void charCount;
  return null;
}

export function isSoftPaste(charCount: number): boolean {
  return charCount > SOFT_CHAR_COUNT;
}

export type EmailPreset = "body" | "reply";

export type EmailOptions = {
  preset?: EmailPreset;
  keepUrls?: boolean;
  subject?: string;
};

export type EmailResult = {
  text: string;
  chars: number;
  subjectChars: number;
  overSubjectBy: number;
  preset: EmailPreset;
  warning?: string;
};

/** UTF-16 code-unit length. */
export function countUtf16(text: string): number {
  return text.length;
}

/**
 * Strip light markdown (cloned from social post packager; keep local).
 */
export function stripEmailMarkdown(
  input: string,
  keepUrls: boolean,
): string {
  let text = input;
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  text = text.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    (_m, label: string, url: string) => (keepUrls ? String(url) : String(label)),
  );
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  text = text.replace(/^\s{0,3}[-*+]\s+/gm, "");
  text = text.replace(/^\s{0,3}\d+\.\s+/gm, "");
  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, "$1");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  text = text.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1");
  text = text.replace(/___([^_]+)___/g, "$1");
  text = text.replace(/__([^_]+)__/g, "$1");
  text = text.replace(/(?<!_)_([^_\n]+)_(?!_)/g, "$1");
  text = text.replace(/~~([^~]+)~~/g, "$1");
  text = text.replace(/`([^`]+)`/g, "$1");
  return text;
}

/**
 * Join soft line wraps: single \\n → space; keep \\n\\n.
 */
export function joinSoftBreaks(input: string): string {
  const normalized = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n").map((line) => line.replace(/[ \t]+$/g, ""));
  const paragraphs: string[] = [];
  let current: string[] = [];

  const flush = (): void => {
    if (current.length === 0) {
      return;
    }
    paragraphs.push(current.map((part) => part.trim()).join(" "));
    current = [];
  };

  for (const line of lines) {
    if (line.trim() === "") {
      flush();
      continue;
    }
    current.push(line);
  }
  flush();
  return paragraphs.join("\n\n");
}

/**
 * Common “On … wrote:” style reply headers (EN/DE/JA/ES/PT/FR).
 * Match whole trimmed lines only.
 */
export const REPLY_HEADER_PATTERNS: RegExp[] = [
  /^on .+ wrote:\s*$/i,
  /^am .+ schrieb .+:\s*$/i,
  /^am .+ hat .+ geschrieben:\s*$/i,
  /^.+さんのメッセージ:\s*$/u,
  /^\d{4}年.+\s.+<[^>]+>:\s*$/u,
  /^el .+ escribió:\s*$/i,
  /^em .+ escreveu:\s*$/i,
  /^le .+ a écrit\s*:\s*$/i,
];

export function isReplyHeaderLine(trimmed: string): boolean {
  return REPLY_HEADER_PATTERNS.some((re) => re.test(trimmed));
}

/**
 * Strip leading email quote blocks and localized “On … wrote:” headers.
 */
export function stripReplyQuotes(input: string): string {
  const lines = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const kept: string[] = [];
  let skippingQuotes = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (isReplyHeaderLine(trimmed)) {
      skippingQuotes = true;
      continue;
    }
    if (trimmed.startsWith(">")) {
      skippingQuotes = true;
      continue;
    }
    if (skippingQuotes && trimmed === "") {
      continue;
    }
    skippingQuotes = false;
    kept.push(line);
  }

  return kept.join("\n").trim();
}

/**
 * Format paste for email body / reply.
 */
export function packageEmailReply(
  input: string,
  options: EmailOptions = {},
): EmailResult {
  const preset = options.preset ?? "body";
  const keepUrls = options.keepUrls === true;
  const subject = options.subject ?? "";
  const warning = softPasteWarning(input.length) ?? undefined;
  const subjectChars = countUtf16(subject);
  const overSubjectBy =
    subjectChars > SUBJECT_SOFT ? subjectChars - SUBJECT_SOFT : 0;

  if (input.trim() === "") {
    return {
      text: "",
      chars: 0,
      subjectChars,
      overSubjectBy,
      preset,
      warning,
    };
  }

  let text = input;
  if (preset === "reply") {
    text = stripReplyQuotes(text);
  }
  // For body preset, strip blockquotes as markdown; for reply, already removed
  if (preset === "body") {
    text = text.replace(/^\s{0,3}>\s?/gm, "");
  }
  text = stripEmailMarkdown(text, keepUrls);
  text = joinSoftBreaks(text);
  const chars = countUtf16(text);

  return {
    text,
    chars,
    subjectChars,
    overSubjectBy,
    preset,
    warning,
  };
}
