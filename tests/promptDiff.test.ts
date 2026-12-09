import { describe, expect, it } from "vitest";
import { diffLines, diffPrompts } from "../src/lib/promptDiff";

describe("diffLines", () => {
  it("handles pure inserts and deletes", () => {
    expect(diffLines([], ["a"]).map((o) => o.type)).toEqual(["add"]);
    expect(diffLines(["a"], []).map((o) => o.type)).toEqual(["del"]);
  });
});

describe("diffPrompts", () => {
  it("can keep trailing whitespace when disabled", () => {
    const result = diffPrompts("hi  ", "hi", { ignoreTrailingWs: false });
    expect(result.removed + result.added).toBeGreaterThan(0);
  });

  it("formats unified output", () => {
    const result = diffPrompts("one", "two");
    expect(result.text.split("\n")).toEqual(["-one", "+two"]);
  });
});
