/** Pure helpers: line-based diff of two prompts / AI replies. */

export const SOFT_CHAR_COUNT = 200_000;

export function softPasteWarning(charCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void charCount;
  return null;
}

export function isSoftPaste(charCount: number): boolean {
  return charCount > SOFT_CHAR_COUNT;
}

export type PromptDiffOptions = {
  /** Ignore trailing whitespace per line (default true). */
  ignoreTrailingWs?: boolean;
};

export type PromptDiffResult = {
  text: string;
  added: number;
  removed: number;
  unchanged: number;
  warning?: string;
};

function normalizeLines(
  input: string,
  ignoreTrailingWs: boolean,
): string[] {
  const normalized = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  if (ignoreTrailingWs) {
    return lines.map((line) => line.replace(/[ \t]+$/g, ""));
  }
  return lines;
}

/**
 * Myers / LCS line diff → list of ops.
 */
export function diffLines(
  before: string[],
  after: string[],
): Array<{ type: "equal" | "add" | "del"; line: string }> {
  const n = before.length;
  const m = after.length;
  // DP LCS lengths
  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array.from({ length: m + 1 }, () => 0),
  );
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (before[i] === after[j]) {
        dp[i]![j] = dp[i + 1]![j + 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
      }
    }
  }
  const ops: Array<{ type: "equal" | "add" | "del"; line: string }> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      ops.push({ type: "equal", line: before[i]! });
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      ops.push({ type: "del", line: before[i]! });
      i += 1;
    } else {
      ops.push({ type: "add", line: after[j]! });
      j += 1;
    }
  }
  while (i < n) {
    ops.push({ type: "del", line: before[i]! });
    i += 1;
  }
  while (j < m) {
    ops.push({ type: "add", line: after[j]! });
    j += 1;
  }
  return ops;
}

function formatUnified(
  ops: Array<{ type: "equal" | "add" | "del"; line: string }>,
): string {
  return ops
    .map((op) => {
      if (op.type === "equal") {
        return ` ${op.line}`;
      }
      if (op.type === "add") {
        return `+${op.line}`;
      }
      return `-${op.line}`;
    })
    .join("\n");
}

/**
 * Diff two prompt / reply pastes line by line.
 */
export function diffPrompts(
  beforeRaw: string,
  afterRaw: string,
  options: PromptDiffOptions = {},
): PromptDiffResult {
  const ignoreTrailingWs = options.ignoreTrailingWs !== false;
  const totalChars = beforeRaw.length + afterRaw.length;
  const warning = softPasteWarning(totalChars) ?? undefined;

  if (beforeRaw.trim() === "" && afterRaw.trim() === "") {
    return {
      text: "",
      added: 0,
      removed: 0,
      unchanged: 0,
      warning,
    };
  }

  if (beforeRaw.trim() === "" || afterRaw.trim() === "") {
    return {
      text: "",
      added: 0,
      removed: 0,
      unchanged: 0,
      warning,
    };
  }

  const before = normalizeLines(beforeRaw, ignoreTrailingWs);
  const after = normalizeLines(afterRaw, ignoreTrailingWs);
  const ops = diffLines(before, after);
  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (const op of ops) {
    if (op.type === "add") {
      added += 1;
    } else if (op.type === "del") {
      removed += 1;
    } else {
      unchanged += 1;
    }
  }

  return {
    text: formatUnified(ops),
    added,
    removed,
    unchanged,
    warning,
  };
}
