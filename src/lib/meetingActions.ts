/** Pure helpers: deterministic action-item extraction from meeting notes. */

export const SOFT_CHAR_COUNT = 200_000;

export function softPasteWarning(charCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void charCount;
  return null;
}

export function isSoftPaste(charCount: number): boolean {
  return charCount > SOFT_CHAR_COUNT;
}

export type ActionOutputMode = "bullets" | "checklist" | "tsv";

export type MeetingActionsOptions = {
  mode?: ActionOutputMode;
  dedupe?: boolean;
};

export type MeetingActionsResult = {
  text: string;
  count: number;
  matchedBy: Record<string, number>;
  warning?: string;
};

export type ActionItem = {
  text: string;
  owner: string;
  source: string;
};

const CHECKLIST_RE = /^\s*[-*+]\s+\[([ xX])\]\s+(.+)$/;
const PREFIX_RE =
  /^\s*(?:[-*+]?\s*)?(Action(?:s)?|TODO|Follow-?up|AI|Owner|Assignee)\s*:\s*(.+)$/i;
// Whole-line headings only (avoid eating `TODO: do the thing` prefixes)
const HEADING_RE =
  /^(?:#{1,6}\s+)?(?:next steps|action items|follow-?ups|todos?)\s*:?\s*$/i;
const BULLET_RE = /^\s*[-*+]\s+(.+)$/;
const ORDERED_RE = /^\s*\d+\.\s+(.+)$/;

function normalizeKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseOwnerFromText(text: string): { item: string; owner: string } {
  const trimmed = text.trim();
  const atLead = /^@(\S+)\s+(.+)$/.exec(trimmed);
  if (atLead) {
    return { item: atLead[2]!.trim(), owner: atLead[1]! };
  }
  const dashOwner = /^(.+?)\s+[—–-]\s*@?([A-Za-z][\w.-]*)\s*$/.exec(trimmed);
  if (dashOwner) {
    return { item: dashOwner[1]!.trim(), owner: dashOwner[2]! };
  }
  return { item: trimmed, owner: "" };
}

/**
 * Extract action items using locked pattern set.
 */
export function extractMeetingActions(
  input: string,
  options: MeetingActionsOptions = {},
): MeetingActionsResult {
  const mode = options.mode ?? "bullets";
  const dedupe = options.dedupe !== false;
  const warning = softPasteWarning(input.length) ?? undefined;

  if (input.trim() === "") {
    return { text: "", count: 0, matchedBy: {}, warning };
  }

  const lines = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const items: ActionItem[] = [];
  const matchedBy: Record<string, number> = {
    checklist: 0,
    prefix: 0,
    section: 0,
  };

  let inActionSection = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }

    if (HEADING_RE.test(trimmed)) {
      inActionSection = true;
      continue;
    }
    if (/^#{1,6}\s+\S/.test(trimmed) && !HEADING_RE.test(trimmed)) {
      inActionSection = false;
    }

    const check = CHECKLIST_RE.exec(line);
    if (check) {
      const parsed = parseOwnerFromText(check[2]!);
      items.push({
        text: parsed.item,
        owner: parsed.owner,
        source: "checklist",
      });
      matchedBy.checklist += 1;
      continue;
    }

    const prefix = PREFIX_RE.exec(line);
    if (prefix) {
      const kind = prefix[1]!.toLowerCase();
      const raw = prefix[2]!.trim();
      let item = raw;
      let owner = "";
      if (kind === "owner" || kind === "assignee") {
        const at = /^@?(\S+)(?:\s+(.+))?$/.exec(raw)!;
        owner = at[1]!.replace(/^@/, "");
        item = (at[2] ?? raw).trim();
      } else {
        const parsed = parseOwnerFromText(raw);
        item = parsed.item;
        owner = parsed.owner;
      }
      items.push({ text: item, owner, source: "prefix" });
      matchedBy.prefix += 1;
      continue;
    }

    if (inActionSection) {
      const bullet = BULLET_RE.exec(line) ?? ORDERED_RE.exec(line);
      if (bullet) {
        const parsed = parseOwnerFromText(bullet[1]!);
        items.push({
          text: parsed.item,
          owner: parsed.owner,
          source: "section",
        });
        matchedBy.section += 1;
      }
    }
  }

  let finalItems = items;
  if (dedupe) {
    const seen = new Set<string>();
    finalItems = [];
    for (const item of items) {
      const key = normalizeKey(item.text);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      finalItems.push(item);
    }
  }

  if (finalItems.length === 0) {
    return { text: "", count: 0, matchedBy, warning };
  }

  let text = "";
  if (mode === "checklist") {
    text = finalItems.map((i) => `- [ ] ${i.text}`).join("\n");
  } else if (mode === "tsv") {
    text = [
      "item\towner",
      ...finalItems.map((i) => `${i.text.replace(/\t/g, " ")}\t${i.owner}`),
    ].join("\n");
  } else {
    text = finalItems.map((i) => `- ${i.text}`).join("\n");
  }

  return {
    text,
    count: finalItems.length,
    matchedBy,
    warning,
  };
}
