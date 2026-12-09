import type { EncodingId } from "./tokenCounter";

export const PRICING_AS_OF = "2026-11";

export interface ModelPrice {
  id: string;
  name: string;
  provider: "OpenAI" | "Anthropic" | "Google";
  encoding: EncodingId;
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  asOf: string;
}

export interface CostBreakdown {
  inputCostUsd: number;
  outputCostUsd: number;
  totalCostUsd: number;
}

export interface CostRow extends CostBreakdown {
  model: ModelPrice;
  inputTokens: number;
  outputTokens: number;
  precision: "exact" | "estimate";
}

/** Illustrative public list prices (USD / 1M tokens); snapshot for UI + FAQ. */
const MODELS: ModelPrice[] = [
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "OpenAI",
    encoding: "o200k",
    inputPerMillionUsd: 2.5,
    outputPerMillionUsd: 10,
    asOf: PRICING_AS_OF,
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o mini",
    provider: "OpenAI",
    encoding: "o200k",
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
    asOf: PRICING_AS_OF,
  },
  {
    id: "gpt-4.1",
    name: "GPT-4.1",
    provider: "OpenAI",
    encoding: "o200k",
    inputPerMillionUsd: 2,
    outputPerMillionUsd: 8,
    asOf: PRICING_AS_OF,
  },
  {
    id: "claude-sonnet-4",
    name: "Claude Sonnet 4",
    provider: "Anthropic",
    encoding: "claudeEstimate",
    inputPerMillionUsd: 3,
    outputPerMillionUsd: 15,
    asOf: PRICING_AS_OF,
  },
  {
    id: "claude-haiku-4.5",
    name: "Claude Haiku 4.5",
    provider: "Anthropic",
    encoding: "claudeEstimate",
    inputPerMillionUsd: 1,
    outputPerMillionUsd: 5,
    asOf: PRICING_AS_OF,
  },
  {
    id: "claude-opus-4",
    name: "Claude Opus 4",
    provider: "Anthropic",
    encoding: "claudeEstimate",
    inputPerMillionUsd: 15,
    outputPerMillionUsd: 75,
    asOf: PRICING_AS_OF,
  },
  {
    id: "gemini-2.0-flash",
    name: "Gemini 2.0 Flash",
    provider: "Google",
    encoding: "geminiEstimate",
    inputPerMillionUsd: 0.1,
    outputPerMillionUsd: 0.4,
    asOf: PRICING_AS_OF,
  },
  {
    id: "gemini-1.5-pro",
    name: "Gemini 1.5 Pro",
    provider: "Google",
    encoding: "geminiEstimate",
    inputPerMillionUsd: 1.25,
    outputPerMillionUsd: 5,
    asOf: PRICING_AS_OF,
  },
];

export function listModels(): ModelPrice[] {
  return MODELS.map((model) => ({ ...model }));
}

export function isExactEncoding(encoding: EncodingId): boolean {
  return encoding === "o200k" || encoding === "cl100k";
}

export function estimateCost(
  inputTokens: number,
  outputTokens: number,
  model: ModelPrice,
): CostBreakdown {
  const inputCostUsd = (inputTokens / 1_000_000) * model.inputPerMillionUsd;
  const outputCostUsd = (outputTokens / 1_000_000) * model.outputPerMillionUsd;
  return {
    inputCostUsd,
    outputCostUsd,
    totalCostUsd: inputCostUsd + outputCostUsd,
  };
}

export function estimateModelCosts(
  inputTokensByEncoding: Record<EncodingId, number>,
  outputTokens: number,
  models: ModelPrice[] = listModels(),
): CostRow[] {
  const safeOutput =
    Number.isFinite(outputTokens) && outputTokens > 0
      ? Math.floor(outputTokens)
      : 0;

  return models.map((model) => {
    const inputTokens = inputTokensByEncoding[model.encoding] ?? 0;
    const costs = estimateCost(inputTokens, safeOutput, model);
    return {
      model,
      inputTokens,
      outputTokens: safeOutput,
      precision: isExactEncoding(model.encoding) ? "exact" : "estimate",
      ...costs,
    };
  });
}

/** Format USD for micro API costs. */
export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) {
    return "$0";
  }
  const abs = Math.abs(amount);
  const digits = abs < 0.01 ? 6 : 4;
  const fixed = amount.toFixed(digits);
  // Trim trailing zeros after decimal, keep at least one digit.
  const trimmed = fixed.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
  return `$${trimmed}`;
}

export function buildCostSummary(
  rows: CostRow[],
  meta: { chars: number; asOf: string },
): string {
  if (rows.length === 0) {
    return "No models configured.";
  }
  const lines = [
    `Token & API cost estimate (prices as of ${meta.asOf})`,
    `Characters: ${meta.chars}`,
    `Completion tokens: ${rows[0].outputTokens}`,
    "",
    "Provider | Model | Tokens | Input $ | Output $ | Total $ | Precision",
  ];
  for (const row of rows) {
    lines.push(
      `${row.model.provider} | ${row.model.name} | ${row.inputTokens} | ${formatUsd(row.inputCostUsd)} | ${formatUsd(row.outputCostUsd)} | ${formatUsd(row.totalCostUsd)} | ${row.precision}`,
    );
  }
  return lines.join("\n");
}
