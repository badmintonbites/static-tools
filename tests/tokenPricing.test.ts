import { describe, expect, it } from "vitest";
import type { EncodingId } from "../src/lib/tokenCounter";
import {
  PRICING_AS_OF,
  buildCostSummary,
  estimateCost,
  estimateModelCosts,
  formatUsd,
  isExactEncoding,
  listModels,
} from "../src/lib/tokenPricing";

describe("listModels", () => {
  it("returns a non-empty dated catalog with positive rates", () => {
    const models = listModels();
    expect(models.length).toBeGreaterThanOrEqual(8);
    for (const model of models) {
      expect(model.asOf).toBe(PRICING_AS_OF);
      expect(model.inputPerMillionUsd).toBeGreaterThan(0);
      expect(model.outputPerMillionUsd).toBeGreaterThan(0);
      expect(model.encoding).toBeTruthy();
      expect(model.name).toBeTruthy();
    }
    // Defensive copy
    models[0].name = "mutated";
    expect(listModels()[0].name).not.toBe("mutated");
  });
});

describe("isExactEncoding", () => {
  it("marks OpenAI encodings exact and estimates otherwise", () => {
    expect(isExactEncoding("o200k")).toBe(true);
    expect(isExactEncoding("cl100k")).toBe(true);
    expect(isExactEncoding("claudeEstimate")).toBe(false);
    expect(isExactEncoding("geminiEstimate")).toBe(false);
  });
});

describe("estimateCost", () => {
  it("computes input and output USD from per-million rates", () => {
    const model = listModels().find((m) => m.id === "gpt-4o-mini")!;
    // 1_000_000 input @ 0.15 + 500_000 output @ 0.6
    const result = estimateCost(1_000_000, 500_000, model);
    expect(result.inputCostUsd).toBeCloseTo(0.15, 10);
    expect(result.outputCostUsd).toBeCloseTo(0.3, 10);
    expect(result.totalCostUsd).toBeCloseTo(0.45, 10);
  });
});

describe("estimateModelCosts", () => {
  const tokens: Record<EncodingId, number> = {
    o200k: 1000,
    cl100k: 1100,
    claudeEstimate: 900,
    geminiEstimate: 800,
  };

  it("picks the matching encoding count and precision", () => {
    const rows = estimateModelCosts(tokens, 200);
    const gpt4o = rows.find((r) => r.model.id === "gpt-4o")!;
    expect(gpt4o.inputTokens).toBe(1000);
    expect(gpt4o.outputTokens).toBe(200);
    expect(gpt4o.precision).toBe("exact");

    const claude = rows.find((r) => r.model.id === "claude-sonnet-4")!;
    expect(claude.inputTokens).toBe(900);
    expect(claude.precision).toBe("estimate");

    const gemini = rows.find((r) => r.model.id === "gemini-2.0-flash")!;
    expect(gemini.inputTokens).toBe(800);
    expect(gemini.precision).toBe("estimate");
  });

  it("treats non-positive output tokens as zero", () => {
    expect(estimateModelCosts(tokens, -5)[0].outputTokens).toBe(0);
    expect(estimateModelCosts(tokens, Number.NaN)[0].outputTokens).toBe(0);
    expect(estimateModelCosts(tokens, 0)[0].outputTokens).toBe(0);
  });

  it("defaults missing encoding counts to 0", () => {
    const partial = { o200k: 10 } as Record<EncodingId, number>;
    const rows = estimateModelCosts(partial, 0, [
      {
        id: "x",
        name: "X",
        provider: "Anthropic",
        encoding: "claudeEstimate",
        inputPerMillionUsd: 1,
        outputPerMillionUsd: 1,
        asOf: PRICING_AS_OF,
      },
    ]);
    expect(rows[0].inputTokens).toBe(0);
  });
});

describe("formatUsd", () => {
  it("formats zero and micro amounts", () => {
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(Number.NaN)).toBe("$0");
    expect(formatUsd(0.0000123)).toBe("$0.000012");
    expect(formatUsd(0.123456)).toBe("$0.1235");
    expect(formatUsd(1.2)).toBe("$1.2");
  });
});

describe("buildCostSummary", () => {
  it("builds a stable plain-text report", () => {
    const rows = estimateModelCosts(
      {
        o200k: 100,
        cl100k: 100,
        claudeEstimate: 100,
        geminiEstimate: 100,
      },
      50,
      listModels().slice(0, 1),
    );
    const summary = buildCostSummary(rows, { chars: 40, asOf: PRICING_AS_OF });
    expect(summary).toContain(`prices as of ${PRICING_AS_OF}`);
    expect(summary).toContain("Characters: 40");
    expect(summary).toContain("Completion tokens: 50");
    expect(summary).toContain("GPT-4o");
    expect(summary).toContain("exact");
  });

  it("handles empty rows", () => {
    expect(buildCostSummary([], { chars: 0, asOf: PRICING_AS_OF })).toBe(
      "No models configured.",
    );
  });
});
