/**
 * Upfront adversarial checklist for Token Cost Calculator (pricing).
 */
import { describe, expect, it } from "vitest";
import type { EncodingId } from "../src/lib/tokenCounter";
import {
  PRICING_AS_OF,
  buildCostSummary,
  estimateModelCosts,
  formatUsd,
  listModels,
} from "../src/lib/tokenPricing";

const tokens: Record<EncodingId, number> = {
  o200k: 1000,
  cl100k: 1100,
  claudeEstimate: 900,
  geminiEstimate: 800,
};

describe("checklist: precision labels", () => {
  it("marks OpenAI exact and Anthropic/Google estimate", () => {
    const rows = estimateModelCosts(tokens, 100);
    for (const row of rows) {
      if (row.model.provider === "OpenAI") {
        expect(row.precision).toBe("exact");
      } else {
        expect(row.precision).toBe("estimate");
      }
    }
  });
});

describe("checklist: output token sanitization", () => {
  it("floors fractional and zeros non-finite output tokens", () => {
    expect(estimateModelCosts(tokens, 1.9)[0].outputTokens).toBe(1);
    expect(estimateModelCosts(tokens, Number.POSITIVE_INFINITY)[0].outputTokens).toBe(
      0,
    );
    expect(estimateModelCosts(tokens, -0)[0].outputTokens).toBe(0);
    expect(estimateModelCosts(tokens, Number.NaN)[0].outputTokens).toBe(0);
  });
});

describe("checklist: formatUsd edges", () => {
  it("handles micro costs, boundary at 0.01, and zero", () => {
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(0.009999)).toMatch(/^\$0\.00/);
    expect(formatUsd(0.01)).toBe("$0.01");
    expect(formatUsd(-0.0005)).toBe("$-0.0005");
  });
});

describe("checklist: listModels defensive copy and as-of", () => {
  it("does not share mutable catalog rows and stamps PRICING_AS_OF", () => {
    const first = listModels();
    first[0].name = "mutated";
    first[0].inputPerMillionUsd = -1;
    const second = listModels();
    expect(second[0].name).not.toBe("mutated");
    expect(second[0].inputPerMillionUsd).toBeGreaterThan(0);
    expect(second.every((m) => m.asOf === PRICING_AS_OF)).toBe(true);
  });
});

describe("checklist: summary honesty", () => {
  it("includes Estimate labels and pricing as-of in the report", () => {
    const rows = estimateModelCosts(tokens, 50);
    const summary = buildCostSummary(rows, { chars: 120, asOf: PRICING_AS_OF });
    expect(summary).toContain(`prices as of ${PRICING_AS_OF}`);
    expect(summary).toContain("estimate");
    expect(summary).toContain("exact");
    expect(summary).toMatch(/Anthropic/);
    expect(summary).toMatch(/Google/);
    expect(summary).toContain("Characters: 120");
    expect(summary).toContain("Completion tokens: 50");
  });
});
