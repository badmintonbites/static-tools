import { describe, expect, it } from "vitest";
import {
  extractAiTables,
  extractFencedTables,
  extractGfmTables,
} from "../src/lib/aiTableCsv";

describe("extractGfmTables", () => {
  it("skips lines that are not tables", () => {
    expect(extractGfmTables("no pipes here").length).toBe(0);
    expect(extractGfmTables("| alone").length).toBe(0);
    expect(extractGfmTables("|  |  |\n| - | - |\n").length).toBe(0);
  });

  it("requires a separator row", () => {
    expect(extractGfmTables("| A | B |\n| 1 | 2 |\n").length).toBe(0);
  });

  it("stops body at a second separator and accepts no trailing pipe", () => {
    const paste = `A | B
---|---
1 | 2
---|---
`;
    const tables = extractGfmTables(paste);
    expect(tables.length).toBe(1);
    expect(tables[0]!.rows.length).toBe(2);
    // Explicit single-pipe row detection
    expect(extractGfmTables("Only|OneCol\n---\nx\n").length).toBe(0);
  });
});

describe("extractFencedTables", () => {
  it("reads tsv fences and skips other langs", () => {
    expect(extractFencedTables("```tsv\na\tb\n1\t2\n```").length).toBe(1);
    expect(extractFencedTables("```js\n1,2\n```").length).toBe(0);
    expect(extractFencedTables("```csv\n\n```").length).toBe(0);
  });
});

describe("extractAiTables", () => {
  it("returns none for prose without tables", () => {
    expect(extractAiTables("hello").source).toBe("none");
  });

  it("prefers gfm before fences in combined paste for first mode", () => {
    const paste = `| A | B |
| - | - |
| 1 | 2 |

\`\`\`csv
x,y
3,4
\`\`\`
`;
    const result = extractAiTables(paste, { mode: "first" });
    expect(result.source).toBe("gfm");
    expect(result.tableCount).toBe(2);
  });

  it("all-mode mixed sources", () => {
    const paste = `| A | B |
| - | - |
| 1 | 2 |

\`\`\`csv
x,y
3,4
\`\`\`
`;
    const result = extractAiTables(paste, { mode: "all" });
    expect(result.usedCount).toBe(2);
    expect(result.source).toBe("gfm");
  });

  it("all-mode fence-only reports fence source", () => {
    const paste = "```csv\na,b\n1,2\n```\n\n```tsv\nc\td\n3\t4\n```";
    const result = extractAiTables(paste, { mode: "all" });
    expect(result.source).toBe("fence");
    expect(result.usedCount).toBe(2);
  });

  it("handles tab lang alias", () => {
    expect(extractFencedTables("```tab\na\tb\n```").length).toBe(1);
  });
});
