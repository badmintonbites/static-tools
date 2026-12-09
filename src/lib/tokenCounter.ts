export type EncodingId =
  | "o200k"
  | "cl100k"
  | "claudeEstimate"
  | "geminiEstimate";

export type TokenEncoder = (text: string) => number;

export interface TokenEncoders {
  o200k?: TokenEncoder;
  cl100k?: TokenEncoder;
}

export interface CharCounts {
  chars: number;
  codePoints: number;
}

/** UTF-16 length + Unicode code-point length. */
export function countChars(text: string): CharCounts {
  let codePoints = 0;
  for (const _ of text) {
    codePoints += 1;
  }
  return { chars: text.length, codePoints };
}

function estimateByChars(text: string, charsPerToken: number): number {
  // Caller (countTokens) already returns 0 for empty input.
  return Math.max(1, Math.ceil(text.length / charsPerToken));
}

/**
 * Count tokens for an encoding. OpenAI encodings use injected or default
 * gpt-tokenizer encoders; Claude/Gemini use documented character estimates.
 */
export function countTokens(
  text: string,
  encoding: EncodingId,
  encoders?: TokenEncoders,
): number {
  if (text === "") {
    return 0;
  }

  if (encoding === "claudeEstimate") {
    return estimateByChars(text, 3.5);
  }
  if (encoding === "geminiEstimate") {
    return estimateByChars(text, 4);
  }

  const encoder = encoders?.[encoding];
  if (encoder) {
    return encoder(text);
  }

  // Lazy sync require via dynamic import is async — production entry wires
  // encoders. Falling through without an encoder throws to avoid silent wrong counts.
  throw new Error(
    `Missing ${encoding} encoder. Pass TokenEncoders or use createDefaultEncoders().`,
  );
}

/** Count tokens for every encoding id used by the pricing table. */
export function countAllEncodings(
  text: string,
  encoders?: TokenEncoders,
): Record<EncodingId, number> {
  return {
    o200k: countTokens(text, "o200k", encoders),
    cl100k: countTokens(text, "cl100k", encoders),
    claudeEstimate: countTokens(text, "claudeEstimate", encoders),
    geminiEstimate: countTokens(text, "geminiEstimate", encoders),
  };
}

/** Build gpt-tokenizer-backed encoders (call from the page entry / integration tests). */
export async function createDefaultEncoders(): Promise<TokenEncoders> {
  const [{ encode: encodeO200k }, { encode: encodeCl100k }] = await Promise.all([
    import("gpt-tokenizer/encoding/o200k_base"),
    import("gpt-tokenizer/encoding/cl100k_base"),
  ]);
  return {
    o200k: (text) => encodeO200k(text).length,
    cl100k: (text) => encodeCl100k(text).length,
  };
}
