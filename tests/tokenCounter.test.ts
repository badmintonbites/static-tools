import { describe, expect, it } from "vitest";
import {
  countAllEncodings,
  countChars,
  countTokens,
  createDefaultEncoders,
  type TokenEncoders,
} from "../src/lib/tokenCounter";

const stubEncoders: TokenEncoders = {
  o200k: (text) => (text === "" ? 0 : text.split(/\s+/).filter(Boolean).length),
  cl100k: (text) => (text === "" ? 0 : text.length),
};

describe("countChars", () => {
  it("counts UTF-16 length and code points", () => {
    expect(countChars("")).toEqual({ chars: 0, codePoints: 0 });
    expect(countChars("Hi")).toEqual({ chars: 2, codePoints: 2 });
    // Emoji is one code point, two UTF-16 code units.
    expect(countChars("🙂")).toEqual({ chars: 2, codePoints: 1 });
  });
});

describe("countTokens", () => {
  it("returns 0 for empty input across encodings", () => {
    expect(countTokens("", "o200k", stubEncoders)).toBe(0);
    expect(countTokens("", "cl100k", stubEncoders)).toBe(0);
    expect(countTokens("", "claudeEstimate")).toBe(0);
    expect(countTokens("", "geminiEstimate")).toBe(0);
  });

  it("uses injected OpenAI encoders", () => {
    expect(countTokens("one two three", "o200k", stubEncoders)).toBe(3);
    expect(countTokens("abcd", "cl100k", stubEncoders)).toBe(4);
  });

  it("estimates Claude and Gemini from character length", () => {
    // 7 chars / 3.5 = 2
    expect(countTokens("abcdefg", "claudeEstimate")).toBe(2);
    // 8 chars / 4 = 2
    expect(countTokens("abcdefgh", "geminiEstimate")).toBe(2);
    // Non-empty under one bucket still returns at least 1
    expect(countTokens("a", "claudeEstimate")).toBe(1);
    expect(countTokens("ab", "geminiEstimate")).toBe(1);
  });

  it("throws when OpenAI encoder is missing", () => {
    expect(() => countTokens("hi", "o200k")).toThrow(/Missing o200k encoder/);
    expect(() => countTokens("hi", "cl100k", {})).toThrow(/Missing cl100k encoder/);
  });
});

describe("countAllEncodings", () => {
  it("returns a map for every encoding id", () => {
    const counts = countAllEncodings("hello world", stubEncoders);
    expect(counts.o200k).toBe(2);
    expect(counts.cl100k).toBe(11);
    expect(counts.claudeEstimate).toBeGreaterThan(0);
    expect(counts.geminiEstimate).toBeGreaterThan(0);
  });
});

describe("createDefaultEncoders", () => {
  it("loads gpt-tokenizer encodings and counts Hello world", async () => {
    const encoders = await createDefaultEncoders();
    expect(encoders.o200k?.("Hello world")).toBe(2);
    expect(encoders.cl100k?.("Hello world")).toBe(2);
    expect(encoders.o200k?.("")).toBe(0);
  });
});
