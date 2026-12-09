/**
 * Upfront adversarial checklist for Token Cost Calculator (token counting).
 */
import { describe, expect, it } from "vitest";
import {
  countAllEncodings,
  countChars,
  countTokens,
  type TokenEncoders,
} from "../src/lib/tokenCounter";

const stubEncoders: TokenEncoders = {
  o200k: (text) => (text === "" ? 0 : text.split(/\s+/).filter(Boolean).length),
  cl100k: (text) => (text === "" ? 0 : text.length),
};

describe("checklist: empty input", () => {
  it("returns 0 tokens for every encoding", () => {
    expect(countTokens("", "o200k", stubEncoders)).toBe(0);
    expect(countTokens("", "cl100k", stubEncoders)).toBe(0);
    expect(countTokens("", "claudeEstimate")).toBe(0);
    expect(countTokens("", "geminiEstimate")).toBe(0);
    expect(countAllEncodings("", stubEncoders)).toEqual({
      o200k: 0,
      cl100k: 0,
      claudeEstimate: 0,
      geminiEstimate: 0,
    });
  });
});

describe("checklist: Claude and Gemini estimate floors", () => {
  it("never returns 0 for non-empty short strings", () => {
    expect(countTokens("a", "claudeEstimate")).toBe(1);
    expect(countTokens("ab", "claudeEstimate")).toBe(1);
    expect(countTokens("abc", "claudeEstimate")).toBe(1);
    expect(countTokens("a", "geminiEstimate")).toBe(1);
    expect(countTokens("abc", "geminiEstimate")).toBe(1);
  });

  it("scales with character length", () => {
    expect(countTokens("abcdefg", "claudeEstimate")).toBe(2); // 7 / 3.5
    expect(countTokens("abcdefgh", "geminiEstimate")).toBe(2); // 8 / 4
  });
});

describe("checklist: UTF-16 vs code points", () => {
  it("estimates Claude/Gemini from UTF-16 length, not code points", () => {
    const emoji = "🙂"; // 1 code point, 2 UTF-16 units
    expect(countChars(emoji)).toEqual({ chars: 2, codePoints: 1 });
    // ceil(2 / 3.5) = 1, ceil(2 / 4) = 1
    expect(countTokens(emoji, "claudeEstimate")).toBe(1);
    expect(countTokens(emoji, "geminiEstimate")).toBe(1);
  });
});

describe("checklist: missing OpenAI encoder fails closed", () => {
  it("throws instead of returning a silent partial map", () => {
    expect(() => countTokens("hi", "o200k")).toThrow(/Missing o200k encoder/);
    expect(() => countAllEncodings("hi")).toThrow(/Missing o200k encoder/);
    expect(() => countAllEncodings("hi", {})).toThrow(/Missing o200k encoder/);
  });
});

describe("checklist: whitespace and CJK non-empty", () => {
  it("counts spaces and CJK as non-zero estimates", () => {
    expect(countTokens(" ", "claudeEstimate")).toBe(1);
    expect(countTokens("你好", "claudeEstimate")).toBe(1);
    expect(countTokens("你好世界", "geminiEstimate")).toBe(1); // 4 chars / 4
  });
});
