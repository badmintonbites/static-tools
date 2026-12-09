import { describe, expect, it } from "vitest";
import {
  errorMessage,
  extractAndFixJson,
  extractFencedJson,
  fixJsonCandidate,
  parseAndFormat,
  scanFirstJsonValue,
  straightenQuotes,
  stripJsonComments,
  stripTrailingCommas,
} from "../src/lib/aiJsonFixer";

describe("extractFencedJson", () => {
  it("skips non-json fences and empty bodies", () => {
    expect(extractFencedJson("```js\nconsole.log(1)\n```")).toEqual([]);
    expect(extractFencedJson("```json\n\n```")).toEqual([]);
    expect(extractFencedJson("```\n[1,2]\n```")).toEqual(["[1,2]"]);
    expect(extractFencedJson("```JSON\n{\"z\":1}\n```")).toEqual(['{"z":1}']);
    // Non-json lang whose body still looks like JSON is kept
    expect(extractFencedJson("```python\n{\"x\":1}\n```")).toEqual([
      '{"x":1}',
    ]);
    expect(extractFencedJson("```python\nprint(1)\n```")).toEqual([]);
    // Tagged json but body is not object/array — skipped
    expect(extractFencedJson("```json\nhello\n```")).toEqual([]);
    expect(extractFencedJson("```jsonc\n{\"a\":1}\n```")).toEqual([
      '{"a":1}',
    ]);
    expect(extractFencedJson("```json5\n[1]\n```")).toEqual(["[1]"]);
  });
});

describe("scanFirstJsonValue", () => {
  it("finds arrays and returns null when none", () => {
    expect(scanFirstJsonValue("go [1, 2] end")).toBe("[1, 2]");
    expect(scanFirstJsonValue("no json here")).toBeNull();
  });

  it("handles escapes, nesting, and mismatched brackets", () => {
    expect(scanFirstJsonValue('{"a": "say \\"hi\\""}')).toBe(
      '{"a": "say \\"hi\\""}',
    );
    expect(scanFirstJsonValue('{"a":{"b":1}}')).toBe('{"a":{"b":1}}');
    expect(scanFirstJsonValue("[1, [2, 3]]")).toBe("[1, [2, 3]]");
    // Mismatched closer resets; later valid value is found
    expect(scanFirstJsonValue("{] then [1]")).toBe("[1]");
  });
});

describe("fix helpers", () => {
  it("straightens curly singles and doubles", () => {
    expect(straightenQuotes("\u201Cx\u201D").text).toBe('"x"');
    expect(straightenQuotes("\u2018y\u2019").text).toBe("'y'");
  });

  it("strips comments with escapes and unclosed blocks", () => {
    expect(stripJsonComments('{"a":"a\\"//keep"}').text).toBe(
      '{"a":"a\\"//keep"}',
    );
    expect(stripJsonComments('{"a":1}/*unclosed').text).toBe('{"a":1}');
    expect(stripJsonComments('{"a":1}//z\n').text).toContain('"a"');
  });

  it("strips trailing commas with escapes and multiples", () => {
    expect(stripTrailingCommas('{"a":"x\\",",}').text).toBe('{"a":"x\\","}');
    expect(stripTrailingCommas('{"a":1,"b":2,}').text).toBe('{"a":1,"b":2}');
    expect(stripTrailingCommas('{"a":1,}').text).toBe('{"a":1}');
  });

  it("fixJsonCandidate notes singular and plural fixes", () => {
    const oneQuote = fixJsonCandidate("{\u201Ca\":1}");
    expect(oneQuote.notes).toContain("straightened 1 curly quote");

    const manyQuotes = fixJsonCandidate("{\u201Ca\u201D:1}");
    expect(manyQuotes.notes).toContain("straightened 2 curly quotes");

    const oneComment = fixJsonCandidate('{"a":1}//c\n');
    expect(oneComment.notes).toContain("removed 1 comment");

    const manyComments = fixJsonCandidate('{"a":1}//c\n/*d*/');
    expect(manyComments.notes).toContain("removed 2 comments");

    const oneComma = fixJsonCandidate('{"a":1,}');
    expect(oneComma.notes).toContain("removed 1 trailing comma");

    const manyCommas = fixJsonCandidate('{"a":[1,], "b":2,}');
    expect(manyCommas.notes).toContain("removed 2 trailing commas");
  });

  it("parseAndFormat pretty and compact", () => {
    expect(parseAndFormat('{"a":1}', true).ok).toBe(true);
    const compact = parseAndFormat('{"a":1}', false);
    expect(compact.ok && compact.text).toBe('{"a":1}');
    const bad = parseAndFormat("{", true);
    expect(bad.ok).toBe(false);
  });

  it("errorMessage handles Error and non-Error", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
    expect(errorMessage("nope")).toBe("Invalid JSON");
  });
});

describe("extractAndFixJson modes", () => {
  it("whole mode parses the entire paste", () => {
    const result = extractAndFixJson('{"ok":true}', { mode: "whole" });
    expect(result.source).toBe("whole");
    expect(result.valid).toBe(true);
  });

  it("all-fences falls back to scan when no fences", () => {
    const result = extractAndFixJson("x {\"a\":1} y", { mode: "all-fences" });
    expect(result.source).toBe("scan");
    expect(JSON.parse(result.text)).toEqual({ a: 1 });
  });

  it("all-fences with no fences and no scan yields none", () => {
    const result = extractAndFixJson("hello only", { mode: "all-fences" });
    expect(result.source).toBe("none");
    expect(result.text).toBe("");
  });

  it("all-fences reports invalid when every fence fails", () => {
    const paste = "```json\n{bad}\n```\n```json\n{also}\n```";
    const result = extractAndFixJson(paste, { mode: "all-fences" });
    expect(result.valid).toBe(false);
    expect(result.fenceCount).toBe(2);
    expect(result.usedFenceCount).toBe(0);
    expect(result.error).toBeTruthy();
  });

  it("all-fences returns first valid when mixed", () => {
    const paste = "```json\n{bad}\n```\n```json\n{\"ok\":1}\n```";
    const result = extractAndFixJson(paste, { mode: "all-fences" });
    expect(result.valid).toBe(true);
    expect(result.usedFenceCount).toBe(1);
    expect(result.fenceCount).toBe(2);
    expect(JSON.parse(result.text)).toEqual({ ok: 1 });
  });

  it("all-fences pretty false joins compact array", () => {
    const paste = "```json\n{\"a\":1}\n```\n```json\n{\"b\":2}\n```";
    const result = extractAndFixJson(paste, {
      mode: "all-fences",
      pretty: false,
    });
    expect(result.valid).toBe(true);
    expect(result.text).toBe('[{"a":1},{"b":2}]');
  });

  it("first mode with no json yields empty", () => {
    const result = extractAndFixJson("hello only");
    expect(result.source).toBe("none");
    expect(result.text).toBe("");
  });

  it("pretty false returns compact json", () => {
    const result = extractAndFixJson('{"a":1}', {
      mode: "whole",
      pretty: false,
    });
    expect(result.text).toBe('{"a":1}');
  });
});
