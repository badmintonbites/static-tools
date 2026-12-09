/** Pure helpers: format paste for LinkedIn / X with soft-break join and char count. */

export const SOFT_CHAR_COUNT = 200_000;

export const LINKEDIN_LIMIT = 3000;
export const X_LIMIT = 280;

export function softPasteWarning(charCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void charCount;
  return null;
}

export function isSoftPaste(charCount: number): boolean {
  return charCount > SOFT_CHAR_COUNT;
}

export type SocialPreset = "linkedin" | "x";

export type SocialOptions = {
  preset?: SocialPreset;
  /** When true, markdown links keep the URL instead of the label. */
  keepUrls?: boolean;
};

export type SocialResult = {
  text: string;
  chars: number;
  limit: number;
  overBy: number;
  preset: SocialPreset;
  warning?: string;
};

export function limitForPreset(preset: SocialPreset): number {
  return preset === "x" ? X_LIMIT : LINKEDIN_LIMIT;
}

/** UTF-16 code-unit length (JavaScript string length). */
export function countUtf16(text: string): number {
  return text.length;
}

/**
 * Strip light markdown aimed at social posts (not a full MD cleaner).
 */
export function stripPostMarkdown(
  input: string,
  keepUrls: boolean,
): string {
  let text = input;

  // Images → alt text
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");

  // Links → label or URL
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
    return keepUrls ? String(url) : String(label);
  });

  // Headings
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, "");

  // Blockquotes
  text = text.replace(/^\s{0,3}>\s?/gm, "");

  // Unordered / ordered list markers
  text = text.replace(/^\s{0,3}[-*+]\s+/gm, "");
  text = text.replace(/^\s{0,3}\d+\.\s+/gm, "");

  // Bold / italic / strike (non-greedy, multiline-safe per segment)
  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, "$1");
  text = text.replace(/\*\*([^*]+)\*\*/g, "$1");
  text = text.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1");
  text = text.replace(/___([^_]+)___/g, "$1");
  text = text.replace(/__([^_]+)__/g, "$1");
  text = text.replace(/(?<!_)_([^_\n]+)_(?!_)/g, "$1");
  text = text.replace(/~~([^~]+)~~/g, "$1");

  // Inline code
  text = text.replace(/`([^`]+)`/g, "$1");

  return text;
}

/**
 * Join soft line wraps: single \\n → space; keep \\n\\n; collapse 3+ → \\n\\n.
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
    // Lines in `current` are already non-blank (blank lines trigger flush).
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
 * Format paste for LinkedIn or X posting.
 */
export function packageSocialPost(
  input: string,
  options: SocialOptions = {},
): SocialResult {
  const preset = options.preset ?? "linkedin";
  const keepUrls = options.keepUrls === true;
  const limit = limitForPreset(preset);
  const warning = softPasteWarning(input.length) ?? undefined;

  if (input.trim() === "") {
    return {
      text: "",
      chars: 0,
      limit,
      overBy: 0,
      preset,
      warning,
    };
  }

  const stripped = stripPostMarkdown(input, keepUrls);
  const text = joinSoftBreaks(stripped);
  const chars = countUtf16(text);
  const overBy = chars > limit ? chars - limit : 0;

  return {
    text,
    chars,
    limit,
    overBy,
    preset,
    warning,
  };
}
