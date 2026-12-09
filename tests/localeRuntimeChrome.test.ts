import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = join(import.meta.dirname, "../src");
const FORBIDDEN = [
  "Copy failed",
  "Clipboard permission denied or unavailable",
  "Could not read that file.",
  "Loading tokenizer…",
  "Nothing to output for this input and mode.",
  "Conversion cancelled.",
  "Compression cancelled.",
  "Split cancelled.",
  "Ready to split.",
  "Maximum 8 people.",
  "Maximum 12 people.",
  "Paste text to scan for invisible Unicode.",
];

describe("locale runtime chrome", () => {
  it("keeps entry modules free of raw EN status/copy literals", () => {
    const files = readdirSync(SRC_DIR).filter(
      (f) => f.endsWith(".ts") && f !== "hub.ts",
    );
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(join(SRC_DIR, file), "utf8");
      for (const needle of FORBIDDEN) {
        if (text.includes(`"${needle}"`) || text.includes(`\`${needle}`)) {
          offenders.push(`${file}: ${needle}`);
        }
      }
      // bare assignment patterns
      if (/"Copy failed"/.test(text) || /'Copy failed'/.test(text)) {
        offenders.push(`${file}: Copy failed`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
