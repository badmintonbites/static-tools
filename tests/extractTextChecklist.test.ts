/**
 * Upfront adversarial checklist for Extract From Messy Text utilities.
 */
import { describe, expect, it } from "vitest";
import {
  SOFT_CHAR_COUNT,
  extractContacts,
  extractEmails,
  extractNumbersAndPrices,
  extractPhones,
  extractUrls,
  softPasteWarning,
  isSoftPaste,
  stripTrackingParams,
} from "../src/lib/extractText";

describe("checklist: emails", () => {
  it("extracts, lowercases, strips mailto, and dedupes", () => {
    const text =
      "Hi Ada <mailto:Ada@Example.COM> and ada@example.com again. Also bob@x.co.";
    expect(extractEmails(text)).toEqual([
      "ada@example.com",
      "bob@x.co",
    ]);
  });

  it("returns empty for blank paste", () => {
    expect(extractEmails("")).toEqual([]);
    expect(extractContacts("", "emails").text).toBe("");
  });
});

describe("checklist: phones", () => {
  it("keeps 7–15 digit phones and dedupes by digits", () => {
    const text = "Call (415) 555-0100 or 415-555-0100 / +1 415 555 0100";
    const phones = extractPhones(text);
    expect(phones.length).toBe(1);
    expect(phones[0]).toMatch(/4155550100|\+14155550100/);
  });

  it("rejects too-short and too-long digit runs", () => {
    expect(extractPhones("code 12345 and 1234567890123456")).toEqual([]);
  });

  it("keeps short local numbers without NANP pairing", () => {
    expect(extractPhones("ext 555-1234")).toEqual(["5551234"]);
  });
});

describe("checklist: contacts both mode", () => {
  it("labels email and phone sections", () => {
    const out = extractContacts(
      "a@b.co and +1 (202) 555-0199",
      "both",
    );
    expect(out.text).toContain("Emails:");
    expect(out.text).toContain("a@b.co");
    expect(out.text).toContain("Phones:");
  });
});

describe("checklist: urls", () => {
  it("strips utm tracking and supports domain-only", () => {
    const raw =
      'See https://shop.example.com/path?utm_source=x&id=1&fbclid=abc and www.Other.com/page.';
    expect(stripTrackingParams(
      "https://shop.example.com/path?utm_source=x&id=1&fbclid=abc",
    )).toBe("https://shop.example.com/path?id=1");
    const full = extractUrls(raw, "full");
    expect(full.items.some((u) => u.includes("utm_source"))).toBe(true);
    const stripped = extractUrls(raw, "strip-tracking");
    expect(stripped.items.join("\n")).not.toMatch(/utm_source|fbclid/);
    const domains = extractUrls(raw, "domains");
    expect(domains.items).toContain("shop.example.com");
    expect(domains.items).toContain("other.com");
    expect(extractUrls("see https://%zz", "domains").items).toEqual([]);
  });
});

describe("checklist: money sum identity", () => {
  it("sums same-currency amounts in cents", () => {
    const out = extractNumbersAndPrices(
      "Subtotal $10.00 tax $1.50 tip $2.00",
    );
    expect(out.totalsByCurrency.USD).toBe(1350);
    expect(out.text).toContain("USD: $13.50");
  });

  it("does not merge mixed currencies", () => {
    const out = extractNumbersAndPrices("$5.00 and €3.00 and £2.00");
    expect(out.totalsByCurrency.USD).toBe(500);
    expect(out.totalsByCurrency.EUR).toBe(300);
    expect(out.totalsByCurrency.GBP).toBe(200);
    expect(out.text).toContain("mixed currencies");
  });

  it("sums bare numbers only when enabled", () => {
    const off = extractNumbersAndPrices("Total 1,234.50 units");
    expect(off.bare).toEqual([]);
    const on = extractNumbersAndPrices("Total 1,234.50 units", {
      includeBareNumbers: true,
    });
    expect(on.bareSum).toBe(1234.5);
  });
});

describe("checklist: soft paste warning", () => {
  it("warns above soft character threshold", () => {
    expect(softPasteWarning(SOFT_CHAR_COUNT)).toBeNull();
    expect(isSoftPaste(SOFT_CHAR_COUNT)).toBe(false);
    expect(isSoftPaste(SOFT_CHAR_COUNT + 1)).toBe(true);
    expect(softPasteWarning(SOFT_CHAR_COUNT + 1)).toBeNull();
    // Spaces avoid regex backtracking on huge pastes while still hitting the path.
    const big = " ".repeat(SOFT_CHAR_COUNT + 2);
    expect(extractContacts(big, "emails").warning).toBeUndefined();
    expect(extractUrls(big, "full").warning).toBeUndefined();
    expect(extractNumbersAndPrices(big).warning).toBeUndefined();
  });
});
