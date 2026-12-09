import { cleanAiOutput } from "./aiCleaner";

export interface RichTextOptions {
  stripEmojis: boolean;
  straightQuotes: boolean;
  removeDividers: boolean;
  flattenLists: boolean;
}

export interface RichTextMeta {
  removedInvisibleCount: number;
  removedEmojiCount: number;
  straightenedQuoteCount: number;
  removedDividerCount: number;
  flattenedListCount: number;
}

export interface RichTextResult {
  html: string;
  plain: string;
  meta: RichTextMeta;
}

/** Emoji + ZWJ sequences (keeps text ZWJ/ZWNJ for scripts). */
const EMOJI_PATTERN =
  /\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*/gu;

const CURLY_DOUBLE = /[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g;
const CURLY_SINGLE = /[\u2018\u2019\u201A\u201B\u2039\u203A]/g;

/** Markdown thematic-break lines (---, ***, ___). */
const MD_DIVIDER_LINE = /^[ \t]{0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm;

/** Presentation attrs that Docs/Word should never inherit from AI paste. */
const UNSAFE_ATTR_PATTERN =
  /\s(?:style|class|bgcolor|background|color|face|size)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

export function stripEmojis(input: string): {
  text: string;
  removedCount: number;
} {
  let removedCount = 0;
  const text = input.replace(EMOJI_PATTERN, () => {
    removedCount += 1;
    return "";
  });
  return { text, removedCount };
}

export function straightenQuotes(input: string): {
  text: string;
  replacedCount: number;
} {
  let replacedCount = 0;
  const text = input
    .replace(CURLY_DOUBLE, () => {
      replacedCount += 1;
      return '"';
    })
    .replace(CURLY_SINGLE, () => {
      replacedCount += 1;
      return "'";
    });
  return { text, replacedCount };
}

/** Drop markdown divider lines before conversion. */
export function removeMarkdownDividers(input: string): {
  text: string;
  removedCount: number;
} {
  let removedCount = 0;
  const text = input.replace(MD_DIVIDER_LINE, () => {
    removedCount += 1;
    return "";
  });
  return { text, removedCount };
}

/** De-indent nested markdown list markers to a single level. */
export function flattenListIndentation(input: string): {
  text: string;
  flattenedCount: number;
} {
  let flattenedCount = 0;
  const text = input
    .split("\n")
    .map((line) => {
      const match = /^([ \t]+)([-*+]|\d+\.)(?:[ \t]|$)(.*)$/.exec(line);
      if (!match) {
        return line;
      }
      flattenedCount += 1;
      const rest = match[3];
      return rest === ""
        ? match[2]
        : `${match[2]} ${rest.replace(/^[ \t]+/, "")}`;
    })
    .join("\n");
  return { text, flattenedCount };
}

/**
 * Unwrap nested &lt;ul&gt;/&lt;ol&gt; inside list items into sibling &lt;li&gt;s.
 * Runs repeatedly so multi-level nests collapse.
 */
export function flattenNestedListHtml(html: string): {
  html: string;
  flattenedCount: number;
} {
  let flattenedCount = 0;
  let out = html;

  const unwrapOnce = (source: string): string => {
    return source.replace(
      /<li(\s[^>]*)?>((?:(?!<\/li>).)*)<(ul|ol)(\s[^>]*)?>((?:(?!<\/\3>).)*)<\/\3>((?:(?!<\/li>).)*)<\/li>/gis,
      (_full, liAttrs, before, _listTag, _listAttrs, inner, after) => {
        flattenedCount += 1;
        const attrs = liAttrs ?? "";
        const prefix =
          before.trim() === "" ? "" : `<li${attrs}>${before}</li>`;
        const suffix =
          after.trim() === "" ? "" : `<li${attrs}>${after}</li>`;
        return `${prefix}${inner}${suffix}`;
      },
    );
  };

  for (let i = 0; i < 8; i += 1) {
    const next = unwrapOnce(out);
    if (next === out) {
      break;
    }
    out = next;
  }

  out = out.replace(/<(ul|ol)(\s[^>]*)?>\s*<\/\1>/gi, () => {
    flattenedCount += 1;
    return "";
  });

  return { html: out, flattenedCount };
}

/** Remove &lt;hr&gt; tags from converted HTML. */
export function removeHrTags(html: string): {
  html: string;
  removedCount: number;
} {
  let removedCount = 0;
  const next = html.replace(/<hr\s*\/?>/gi, () => {
    removedCount += 1;
    return "";
  });
  return { html: next, removedCount };
}

/** Strip presentation attributes so paste inherits destination styles. */
export function stripPresentationAttributes(html: string): string {
  return html.replace(UNSAFE_ATTR_PATTERN, "");
}

export function cleanForRichPaste(
  input: string,
  options: RichTextOptions,
): RichTextResult {
  if (input === "") {
    return {
      html: "",
      plain: "",
      meta: {
        removedInvisibleCount: 0,
        removedEmojiCount: 0,
        straightenedQuoteCount: 0,
        removedDividerCount: 0,
        flattenedListCount: 0,
      },
    };
  }

  let working = input;
  let removedEmojiCount = 0;
  let straightenedQuoteCount = 0;
  let removedDividerCount = 0;
  let flattenedListCount = 0;

  if (options.stripEmojis) {
    const emojis = stripEmojis(working);
    working = emojis.text;
    removedEmojiCount = emojis.removedCount;
  }

  if (options.straightQuotes) {
    const quotes = straightenQuotes(working);
    working = quotes.text;
    straightenedQuoteCount = quotes.replacedCount;
  }

  if (options.removeDividers) {
    const dividers = removeMarkdownDividers(working);
    working = dividers.text;
    removedDividerCount = dividers.removedCount;
  }

  if (options.flattenLists) {
    const flat = flattenListIndentation(working);
    working = flat.text;
    flattenedListCount += flat.flattenedCount;
  }

  const htmlResult = cleanAiOutput(working, { mode: "html" });
  const plainResult = cleanAiOutput(working, { mode: "plain" });

  let html = stripPresentationAttributes(htmlResult.text);

  if (options.removeDividers) {
    const hrs = removeHrTags(html);
    html = hrs.html;
    removedDividerCount += hrs.removedCount;
  }

  if (options.flattenLists) {
    const nested = flattenNestedListHtml(html);
    html = nested.html;
    flattenedListCount += nested.flattenedCount;
  }

  return {
    html,
    plain: plainResult.text,
    meta: {
      removedInvisibleCount: htmlResult.removedInvisibleCount,
      removedEmojiCount,
      straightenedQuoteCount,
      removedDividerCount,
      flattenedListCount,
    },
  };
}
