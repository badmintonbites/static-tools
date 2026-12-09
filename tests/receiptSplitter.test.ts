import { describe, expect, it } from "vitest";
import {
  allocateByWeight,
  defaultPeople,
  formatCents,
  formatChatSummary,
  parseMoneyToCents,
  parsePasteLines,
  splitBill,
} from "../src/lib/receiptSplitter";

describe("parseMoneyToCents", () => {
  it("parses rejects and rounds", () => {
    expect(parseMoneyToCents("")).toBeNull();
    expect(parseMoneyToCents(".")).toBeNull();
    expect(parseMoneyToCents("abc")).toBeNull();
    expect(parseMoneyToCents("1.999")).toBe(200);
    expect(parseMoneyToCents("-2")).toBe(-200);
  });
});

describe("allocateByWeight", () => {
  it("handles empty and zero weights", () => {
    expect(allocateByWeight(100, [])).toEqual([]);
    expect(allocateByWeight(100, [0, 0])).toEqual([0, 0]);
    expect(allocateByWeight(0, [1, 2])).toEqual([0, 0]);
    expect(allocateByWeight(5, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(5);
  });
});

describe("formatCents", () => {
  it("formats negative", () => {
    expect(formatCents(-5)).toBe("-$0.05");
  });
});

describe("splitBill skips unknown people and empty assignees", () => {
  it("ignores items with no assignees and unknown ids", () => {
    const result = splitBill({
      people: defaultPeople(),
      items: [
        { id: "1", label: "X", amountCents: 100, personIds: [] },
        { id: "2", label: "Y", amountCents: 100, personIds: ["ghost"] },
        { id: "3", label: "Z", amountCents: 100, personIds: ["a"] },
      ],
      extras: {
        tax: { mode: "percent", value: 0 },
        tip: { mode: "fixed", value: 0 },
      },
    });
    expect(result.subtotalCents).toBe(100);
  });

  it("treats non-finite extras as zero", () => {
    const result = splitBill({
      people: defaultPeople(),
      items: [{ id: "1", label: "Z", amountCents: 100, personIds: ["a"] }],
      extras: {
        tax: { mode: "percent", value: Number.NaN },
        tip: { mode: "fixed", value: Number.NaN },
      },
    });
    expect(result.taxCents).toBe(0);
    expect(result.tipCents).toBe(0);
  });
});

describe("formatChatSummary percent and fixed labels", () => {
  it("labels fixed tip dollars", () => {
    const people = defaultPeople();
    const extras = {
      tax: { mode: "fixed" as const, value: 1 },
      tip: { mode: "percent" as const, value: 15 },
    };
    const result = splitBill({
      people,
      items: [{ id: "1", label: "Soup", amountCents: 1000, personIds: ["a"] }],
      extras,
    });
    const text = formatChatSummary(result, people, extras);
    expect(text).toContain("tax $1.00");
    expect(text).toContain("tip 15%");
  });

  it("falls back to person id when name missing", () => {
    const extras = {
      tax: { mode: "percent" as const, value: 0 },
      tip: { mode: "fixed" as const, value: 0 },
    };
    const result = splitBill({
      people: [{ id: "z", name: "Zed" }],
      items: [],
      extras,
    });
    result.perPerson[0]!.personId = "ghost";
    const text = formatChatSummary(result, [{ id: "z", name: "Zed" }], extras);
    expect(text).toContain("ghost");
  });
});

describe("parsePasteLines skips junk", () => {
  it("ignores blank and unparsable lines", () => {
    expect(parsePasteLines("\nhello\n")).toEqual([]);
  });
});
