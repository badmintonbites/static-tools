/** Locale UI strings for localized tool pages (runtime-only packs). */

import de from "../../locales/ui/de.json";
import en from "../../locales/ui/en.json";
import es from "../../locales/ui/es.json";
import fr from "../../locales/ui/fr.json";
import ja from "../../locales/ui/ja.json";
import ptBr from "../../locales/ui/pt-br.json";

export type ToolUiMessages = {
  clear: string;
  copy: string;
  copied: string;
  copyFailed: string;
  clipboardDenied: string;
  softPaste: string;
  download?: string;
  privacyNav?: string;
  relatedTitle?: string;
  aiTableCsv: {
    empty: string;
    noTable: string;
    ofTables: string;
    tableOne: string;
    tableMany: string;
    fromFence: string;
    fromGfm: string;
  };
  promptDiff: {
    empty: string;
    bothSides: string;
    unchanged: string;
  };
  emailReply: {
    empty: string;
    chars: string;
    subject: string;
    subjectOver: string;
  };
  paste: {
    aiOutputCleaner: {
      noneRemoved: string;
      removedOne: string;
      removedMany: string;
    };
    citationStripper: {
      empty: string;
      none: string;
    };
    aiJsonFixer: {
      noJson: string;
      empty?: string;
    };
    meetingActions: {
      none: string;
      empty?: string;
    };
    hiddenCharInspector: {
      none: string;
      empty?: string;
    };
    aiToDocs: {
      clipboardDenied: string;
    };
  };
  text?: Record<string, Record<string, string>>;
  util?: Record<string, Record<string, string>>;
  socialPost?: Record<string, string>;
  tokenCost?: Record<string, string>;
  media?: {
    imageConverter: Record<string, string>;
    sizeCompressor: Record<string, string>;
    subtitle: Record<string, string>;
    grid: Record<string, string>;
    safeZone: Record<string, string>;
  };
};

export function formatCount(template: string, n: number): string {
  return template.replaceAll("{n}", String(n));
}

const PACKS: Record<string, ToolUiMessages> = {
  en: en as ToolUiMessages,
  de: de as ToolUiMessages,
  ja: ja as ToolUiMessages,
  es: es as ToolUiMessages,
  "pt-br": ptBr as ToolUiMessages,
  fr: fr as ToolUiMessages,
};

export function resolveLocaleId(lang: string | null | undefined): string {
  const raw = (lang ?? "en").trim().toLowerCase();
  if (raw.startsWith("pt")) {
    return "pt-br";
  }
  const base = raw.split("-")[0] || "en";
  if (Object.hasOwn(PACKS, base)) {
    return base;
  }
  return "en";
}

export function getUiMessages(lang?: string | null): ToolUiMessages {
  const fromDom =
    typeof document !== "undefined" ? document.documentElement.lang : "en";
  const id = resolveLocaleId(lang ?? fromDom);
  return PACKS[id]!;
}

export function formatSoftPaste(template: string, charCount: number): string {
  return template.replaceAll("{n}", charCount.toLocaleString());
}
