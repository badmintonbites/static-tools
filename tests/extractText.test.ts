import { describe, expect, it } from "vitest";
import {
  extractBareNumbers,
  extractContacts,
  extractMoney,
  extractNumbersAndPrices,
  extractUrls,
  formatCentsMoney,
  isTrackingParam,
  normalizePhoneDisplay,
  parseAmountToCents,
  rootDomain,
  stripTrackingParams,
} from "../src/lib/extractText";

describe("phone normalize", () => {
  it("keeps plus when present", () => {
    expect(normalizePhoneDisplay("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalizePhoneDisplay("(202) 555-0199")).toBe("2025550199");
  });
});

describe("contacts modes", () => {
  it("filters by mode", () => {
    const src = "x@y.co +12025550199";
    expect(extractContacts(src, "emails").phones).toEqual([]);
    expect(extractContacts(src, "phones").emails).toEqual([]);
    expect(extractContacts(src, "both").emails.length).toBe(1);
  });
});

describe("url helpers", () => {
  it("detects tracking keys and handles bad urls", () => {
    expect(isTrackingParam("utm_campaign")).toBe(true);
    expect(isTrackingParam("id")).toBe(false);
    expect(stripTrackingParams("not a url")).toBe("not a url");
    expect(rootDomain("not a url")).toBeNull();
    expect(rootDomain("https://WWW.Example.COM/a")).toBe("example.com");
    expect(stripTrackingParams("www.example.com/?utm_source=x")).toMatch(
      /^www\.example\.com/,
    );
    expect(extractUrls("", "full").items).toEqual([]);
  });
});

describe("money parse", () => {
  it("formats and parses codes", () => {
    expect(parseAmountToCents("1,234.5")).toBe(123450);
    expect(formatCentsMoney(105, "USD")).toBe("$1.05");
    expect(formatCentsMoney(-5, "EUR")).toBe("-€0.05");
    expect(formatCentsMoney(100, "GBP")).toBe("£1.00");
    expect(formatCentsMoney(100, "OTHER")).toBe("1.00");
    const hits = extractMoney(
      "USD 12.00 and EUR 3.25 and GBP 4 and 9.50 EUR and $1 and £2",
    );
    expect(hits.some((h) => h.currency === "EUR" && h.cents === 325)).toBe(true);
    expect(hits.some((h) => h.currency === "GBP" && h.cents === 400)).toBe(true);
    expect(hits.length).toBeGreaterThanOrEqual(4);
    expect(extractBareNumbers("price $9.99 and 3.5").map((h) => h.value)).toEqual([
      3.5,
    ]);
    expect(extractBareNumbers("1,234,567").map((h) => h.value)).toEqual([
      1234567,
    ]);
    const empty = extractNumbersAndPrices("");
    expect(empty.text).toBe("");
    expect(empty.money).toEqual([]);
    const bothOnlyPhones = extractContacts("no contact here", "phones");
    expect(bothOnlyPhones.text).toBe("");
    const bothOnlyEmails = extractContacts("hi@there.co", "both");
    expect(bothOnlyEmails.text).toContain("Emails:");
    expect(bothOnlyEmails.text).not.toContain("Phones:");
    const phonesOnlyBlock = extractContacts("+12025550100", "both");
    expect(phonesOnlyBlock.text).toContain("Phones:");
    expect(phonesOnlyBlock.text).not.toContain("Emails:");
  });
});
