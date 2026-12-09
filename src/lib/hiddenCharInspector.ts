import { normalizeNbsp, stripInvisibleChars } from "./unicode";

export type HiddenCategory =
  | "zeroWidth"
  | "bidi"
  | "joiner"
  | "specialSpace"
  | "control"
  | "format";

export interface HiddenFinding {
  index: number;
  codePoint: number;
  hex: string;
  name: string;
  shortLabel: string;
  category: HiddenCategory;
  stripSafe: boolean;
}

export interface HiddenInventoryRow {
  hex: string;
  name: string;
  shortLabel: string;
  category: HiddenCategory;
  count: number;
  stripSafe: boolean;
}

export interface InspectResult {
  findings: HiddenFinding[];
  inventory: HiddenInventoryRow[];
  totalCount: number;
  stripSafeCount: number;
  annotatedHtml: string;
  cleanedText: string;
  reportText: string;
}

interface CharInfo {
  name: string;
  shortLabel: string;
  category: HiddenCategory;
  stripSafe: boolean;
}

const KNOWN: Record<number, CharInfo> = {
  0x00a0: {
    name: "No-Break Space",
    shortLabel: "NBSP",
    category: "specialSpace",
    stripSafe: true,
  },
  0x00ad: {
    name: "Soft Hyphen",
    shortLabel: "SHY",
    category: "zeroWidth",
    stripSafe: true,
  },
  0x2007: {
    name: "Figure Space",
    shortLabel: "FIG SP",
    category: "specialSpace",
    stripSafe: true,
  },
  0x200b: {
    name: "Zero Width Space",
    shortLabel: "ZWSP",
    category: "zeroWidth",
    stripSafe: true,
  },
  0x200c: {
    name: "Zero Width Non-Joiner",
    shortLabel: "ZWNJ",
    category: "joiner",
    stripSafe: false,
  },
  0x200d: {
    name: "Zero Width Joiner",
    shortLabel: "ZWJ",
    category: "joiner",
    stripSafe: false,
  },
  0x200e: {
    name: "Left-to-Right Mark",
    shortLabel: "LRM",
    category: "bidi",
    stripSafe: true,
  },
  0x200f: {
    name: "Right-to-Left Mark",
    shortLabel: "RLM",
    category: "bidi",
    stripSafe: true,
  },
  0x202a: {
    name: "Left-to-Right Embedding",
    shortLabel: "LRE",
    category: "bidi",
    stripSafe: true,
  },
  0x202b: {
    name: "Right-to-Left Embedding",
    shortLabel: "RLE",
    category: "bidi",
    stripSafe: true,
  },
  0x202c: {
    name: "Pop Directional Formatting",
    shortLabel: "PDF",
    category: "bidi",
    stripSafe: true,
  },
  0x202d: {
    name: "Left-to-Right Override",
    shortLabel: "LRO",
    category: "bidi",
    stripSafe: true,
  },
  0x202e: {
    name: "Right-to-Left Override",
    shortLabel: "RLO",
    category: "bidi",
    stripSafe: true,
  },
  0x202f: {
    name: "Narrow No-Break Space",
    shortLabel: "NNBSP",
    category: "specialSpace",
    stripSafe: true,
  },
  0x2060: {
    name: "Word Joiner",
    shortLabel: "WJ",
    category: "zeroWidth",
    stripSafe: true,
  },
  0x2066: {
    name: "Left-to-Right Isolate",
    shortLabel: "LRI",
    category: "bidi",
    stripSafe: true,
  },
  0x2067: {
    name: "Right-to-Left Isolate",
    shortLabel: "RLI",
    category: "bidi",
    stripSafe: true,
  },
  0x2068: {
    name: "First Strong Isolate",
    shortLabel: "FSI",
    category: "bidi",
    stripSafe: true,
  },
  0x2069: {
    name: "Pop Directional Isolate",
    shortLabel: "PDI",
    category: "bidi",
    stripSafe: true,
  },
  0xfeff: {
    name: "Byte Order Mark / Zero Width No-Break Space",
    shortLabel: "BOM",
    category: "zeroWidth",
    stripSafe: true,
  },
};

export function toHex(codePoint: number): string {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function isC0Control(codePoint: number): boolean {
  return (
    (codePoint >= 0x00 && codePoint <= 0x08) ||
    codePoint === 0x0b ||
    codePoint === 0x0c ||
    (codePoint >= 0x0e && codePoint <= 0x1f) ||
    codePoint === 0x7f
  );
}

function isOtherFormat(codePoint: number): boolean {
  // Extra Cf / variation selectors not in the primary strip set.
  return (
    (codePoint >= 0x180b && codePoint <= 0x180d) ||
    codePoint === 0x180e ||
    (codePoint >= 0x2061 && codePoint <= 0x2064) ||
    (codePoint >= 0x206a && codePoint <= 0x206f) ||
    (codePoint >= 0xfe00 && codePoint <= 0xfe0f)
  );
}

export function classifyCodePoint(codePoint: number): CharInfo | null {
  const known = KNOWN[codePoint];
  if (known) {
    return known;
  }

  if (isC0Control(codePoint)) {
    return {
      name: "Control Character",
      shortLabel: "CTRL",
      category: "control",
      // Highlighted but not removed by stripHiddenChars (unicode baseline).
      stripSafe: false,
    };
  }

  if (isOtherFormat(codePoint)) {
    return {
      name: "Format Character",
      shortLabel: "FMT",
      category: "format",
      stripSafe: false,
    };
  }

  return null;
}

function markHtml(finding: HiddenFinding): string {
  const title = escapeHtml(`${finding.hex} ${finding.name}`);
  const label = escapeHtml(finding.shortLabel);
  return `<mark class="hidden-mark hidden-mark--${finding.category}" title="${title}">${label}</mark>`;
}

function inventorySorted(findings: HiddenFinding[]): HiddenInventoryRow[] {
  const map = new Map<string, HiddenInventoryRow>();
  for (const finding of findings) {
    const existing = map.get(finding.hex);
    if (existing) {
      existing.count += 1;
      continue;
    }
    map.set(finding.hex, {
      hex: finding.hex,
      name: finding.name,
      shortLabel: finding.shortLabel,
      category: finding.category,
      count: 1,
      stripSafe: finding.stripSafe,
    });
  }
  return [...map.values()].sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return parseInt(a.hex.slice(2), 16) - parseInt(b.hex.slice(2), 16);
  });
}

function buildReport(
  findings: HiddenFinding[],
  inventory: HiddenInventoryRow[],
): string {
  if (findings.length === 0) {
    return "No hidden or special Unicode characters found.";
  }
  const lines = [
    `Found ${findings.length} hidden/special character${
      findings.length === 1 ? "" : "s"
    } (${inventory.length} unique).`,
    "",
    "Inventory:",
  ];
  for (const row of inventory) {
    const flag = row.stripSafe ? "safe to strip" : "keep (script/emoji)";
    lines.push(
      `- ${row.hex} ${row.name} (${row.shortLabel}) ×${row.count} — ${flag}`,
    );
  }
  lines.push("", "Positions (0-based index):");
  for (const finding of findings) {
    lines.push(
      `- ${finding.index}: ${finding.hex} ${finding.shortLabel} [${finding.category}]`,
    );
  }
  return lines.join("\n");
}

export function inspectHiddenChars(input: string): InspectResult {
  if (input === "") {
    return {
      findings: [],
      inventory: [],
      totalCount: 0,
      stripSafeCount: 0,
      annotatedHtml: "",
      cleanedText: "",
      reportText: "Paste text to scan for invisible Unicode.",
    };
  }

  const findings: HiddenFinding[] = [];
  let annotated = "";
  let i = 0;

  while (i < input.length) {
    const codePoint = input.codePointAt(i)!;
    const char = String.fromCodePoint(codePoint);
    const width = char.length;
    const info = classifyCodePoint(codePoint);

    if (info) {
      const finding: HiddenFinding = {
        index: i,
        codePoint,
        hex: toHex(codePoint),
        name: info.name,
        shortLabel: info.shortLabel,
        category: info.category,
        stripSafe: info.stripSafe,
      };
      findings.push(finding);
      annotated += markHtml(finding);
    } else if (char === "\n") {
      annotated += "<br>";
    } else {
      annotated += escapeHtml(char);
    }

    i += width;
  }

  const inventory = inventorySorted(findings);
  const stripSafeCount = findings.filter((f) => f.stripSafe).length;
  const cleaned = stripHiddenChars(input);

  return {
    findings,
    inventory,
    totalCount: findings.length,
    stripSafeCount,
    annotatedHtml: annotated,
    cleanedText: cleaned.text,
    reportText: buildReport(findings, inventory),
  };
}

/** Strip strip-safe invisibles and normalize special spaces (cleaner baseline). */
export function stripHiddenChars(input: string): {
  text: string;
  removedCount: number;
} {
  const stripped = stripInvisibleChars(input);
  const normalized = normalizeNbsp(stripped.text);
  return {
    text: normalized.text,
    removedCount: stripped.removedCount + normalized.replacedCount,
  };
}
