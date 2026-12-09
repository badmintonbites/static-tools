/**
 * Upfront adversarial checklist for Receipt / Bill Splitter.
 */
import { describe, expect, it } from "vitest";
import {
  formatChatSummary,
  formatCents,
  parseMoneyToCents,
  parsePasteLines,
  splitBill,
  type LineItem,
  type Person,
} from "../src/lib/receiptSplitter";

const people: Person[] = [
  { id: "a", name: "Alice" },
  { id: "b", name: "Bob" },
];

describe("checklist: proportional tax and tip", () => {
  it("splits uneven items with percent tax and tip", () => {
    const items: LineItem[] = [
      { id: "1", label: "Steak", amountCents: 4000, personIds: ["a"] },
      { id: "2", label: "Salad", amountCents: 1000, personIds: ["b"] },
    ];
    const result = splitBill({
      people,
      items,
      extras: {
        tax: { mode: "percent", value: 10 },
        tip: { mode: "percent", value: 20 },
      },
    });
    expect(result.subtotalCents).toBe(5000);
    expect(result.taxCents).toBe(500);
    expect(result.tipCents).toBe(1000);
    expect(result.grandTotalCents).toBe(6500);
    const alice = result.perPerson.find((p) => p.personId === "a")!;
    const bob = result.perPerson.find((p) => p.personId === "b")!;
    expect(alice.subtotalCents).toBe(4000);
    expect(bob.subtotalCents).toBe(1000);
    expect(alice.totalCents + bob.totalCents).toBe(result.grandTotalCents);
    // 4:1 weights → tax 400/100, tip 800/200
    expect(alice.taxCents).toBe(400);
    expect(bob.taxCents).toBe(100);
  });
});

describe("checklist: shared item even split", () => {
  it("splits a shared appetizer evenly before tax", () => {
    const items: LineItem[] = [
      { id: "1", label: "Nachos", amountCents: 1501, personIds: ["a", "b"] },
    ];
    const result = splitBill({
      people,
      items,
      extras: {
        tax: { mode: "fixed", value: 0 },
        tip: { mode: "fixed", value: 0 },
      },
    });
    const alice = result.perPerson.find((p) => p.personId === "a")!;
    const bob = result.perPerson.find((p) => p.personId === "b")!;
    expect(alice.subtotalCents + bob.subtotalCents).toBe(1501);
    expect(Math.abs(alice.subtotalCents - bob.subtotalCents)).toBeLessThanOrEqual(1);
  });
});

describe("checklist: fixed tax percent tip", () => {
  it("handles fixed tax dollars and percent tip", () => {
    const items: LineItem[] = [
      { id: "1", label: "Tea", amountCents: 200, personIds: ["a"] },
      { id: "2", label: "Coffee", amountCents: 300, personIds: ["b"] },
    ];
    const result = splitBill({
      people,
      items,
      extras: {
        tax: { mode: "fixed", value: 1.5 },
        tip: { mode: "percent", value: 10 },
      },
    });
    expect(result.taxCents).toBe(150);
    expect(result.tipCents).toBe(50);
    expect(
      result.perPerson.reduce((s, p) => s + p.totalCents, 0),
    ).toBe(result.grandTotalCents);
  });
});

describe("checklist: cent rounding identity", () => {
  it("keeps person totals equal to grand total", () => {
    const items: LineItem[] = [
      { id: "1", label: "A", amountCents: 333, personIds: ["a"] },
      { id: "2", label: "B", amountCents: 334, personIds: ["b"] },
      { id: "3", label: "Share", amountCents: 100, personIds: ["a", "b"] },
    ];
    const result = splitBill({
      people,
      items,
      extras: {
        tax: { mode: "percent", value: 8.875 },
        tip: { mode: "percent", value: 18 },
      },
    });
    expect(
      result.perPerson.reduce((s, p) => s + p.totalCents, 0),
    ).toBe(result.grandTotalCents);
  });
});

describe("checklist: empty and zero", () => {
  it("returns zeros without NaN", () => {
    const result = splitBill({
      people,
      items: [],
      extras: {
        tax: { mode: "percent", value: 10 },
        tip: { mode: "percent", value: 20 },
      },
    });
    expect(result.grandTotalCents).toBe(0);
    expect(result.perPerson.every((p) => p.totalCents === 0)).toBe(true);
  });
});

describe("checklist: fixed extras with zero subtotal", () => {
  it("splits fixed tax and tip evenly so person totals match grand total", () => {
    const result = splitBill({
      people,
      items: [],
      extras: {
        tax: { mode: "fixed", value: 3 },
        tip: { mode: "fixed", value: 5 },
      },
    });
    expect(result.subtotalCents).toBe(0);
    expect(result.taxCents).toBe(300);
    expect(result.tipCents).toBe(500);
    expect(result.grandTotalCents).toBe(800);
    expect(
      result.perPerson.reduce((s, p) => s + p.totalCents, 0),
    ).toBe(result.grandTotalCents);
    expect(result.perPerson.every((p) => p.totalCents > 0)).toBe(true);
  });
});

describe("checklist: chat summary", () => {
  it("includes names totals and item lines", () => {
    const items: LineItem[] = [
      { id: "1", label: "Burger", amountCents: 1200, personIds: ["a"] },
    ];
    const extras = {
      tax: { mode: "percent" as const, value: 10 },
      tip: { mode: "fixed" as const, value: 2 },
    };
    const result = splitBill({ people, items, extras });
    const text = formatChatSummary(result, people, extras);
    expect(text).toContain("Alice");
    expect(text).toContain("Burger");
    expect(text).toContain(formatCents(result.grandTotalCents));
  });
});

describe("gap iter 2: paste lines parser", () => {
  it("parses amount-first and label-first lines", () => {
    const rows = parsePasteLines("12.50 Pizza\nSalad $9\n");
    expect(rows).toEqual([
      { label: "Pizza", amountCents: 1250 },
      { label: "Salad", amountCents: 900 },
    ]);
    expect(parseMoneyToCents("$1,234.5")).toBe(123450);
  });
});

describe("checklist: money parse comma decimals", () => {
  it("treats European comma decimals and US thousands correctly", () => {
    expect(parseMoneyToCents("12,50")).toBe(1250);
    expect(parseMoneyToCents("1.234,56")).toBe(123456);
    expect(parseMoneyToCents("1,234.56")).toBe(123456);
    expect(parseMoneyToCents("1,234")).toBe(123400);
    expect(parseMoneyToCents("12,345,67")).toBeNull();
  });
});
