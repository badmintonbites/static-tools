/** Pure helpers for extracting emails, phones, URLs, and prices from messy text. */

export const SOFT_CHAR_COUNT = 200_000;

export function softPasteWarning(charCount: number): string | null {
  // Localized soft-paste copy is applied in entry modules via uiMessages.
  void charCount;
  return null;
}

export function isSoftPaste(charCount: number): boolean {
  return charCount > SOFT_CHAR_COUNT;
}

function dedupePreserveOrder(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (seen.has(item)) {
      continue;
    }
    seen.add(item);
    out.push(item);
  }
  return out;
}

// --- Emails ---

const EMAIL_RE =
  /(?:mailto:)?([a-z0-9](?:[a-z0-9._%+-]*[a-z0-9])?@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,})/gi;

export function extractEmails(input: string): string[] {
  const found: string[] = [];
  const re = new RegExp(EMAIL_RE.source, EMAIL_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    found.push(match[1]!.toLowerCase());
  }
  return dedupePreserveOrder(found);
}

// --- Phones ---

const PHONE_CANDIDATE_RE =
  /(?:\+?\d[\d\s().-]{5,}\d|\(\d{2,4}\)[\d\s().-]{4,}\d)/g;

export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function normalizePhoneDisplay(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  const digits = digitsOnly(trimmed);
  if (trimmed.startsWith("+") || /^\+\d/.test(trimmed)) {
    return `+${digits}`;
  }
  return digits;
}

function phoneDedupeKeys(digits: string): string[] {
  const keys = [digits];
  // NANP: treat +1XXXXXXXXXX and XXXXXXXXXX as the same number.
  if (digits.length === 11 && digits.startsWith("1")) {
    keys.push(digits.slice(1));
  } else if (digits.length === 10) {
    keys.push(`1${digits}`);
  }
  return keys;
}

export function extractPhones(input: string): string[] {
  const found: string[] = [];
  const seenDigits = new Set<string>();
  const re = new RegExp(PHONE_CANDIDATE_RE.source, PHONE_CANDIDATE_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    const raw = match[0]!;
    const digits = digitsOnly(raw);
    if (digits.length < 7 || digits.length > 15) {
      continue;
    }
    const keys = phoneDedupeKeys(digits);
    if (keys.some((k) => seenDigits.has(k))) {
      continue;
    }
    for (const k of keys) {
      seenDigits.add(k);
    }
    found.push(normalizePhoneDisplay(raw));
  }
  return found;
}

export type ContactMode = "emails" | "phones" | "both";

export type ContactExtractResult = {
  text: string;
  emails: string[];
  phones: string[];
  warning?: string;
};

export function extractContacts(
  input: string,
  mode: ContactMode,
): ContactExtractResult {
  const emails = mode === "phones" ? [] : extractEmails(input);
  const phones = mode === "emails" ? [] : extractPhones(input);
  const warning = softPasteWarning(input.length) ?? undefined;
  let text = "";
  if (mode === "emails") {
    text = emails.join("\n");
  } else if (mode === "phones") {
    text = phones.join("\n");
  } else {
    const blocks: string[] = [];
    if (emails.length > 0) {
      blocks.push("Emails:", ...emails);
    }
    if (phones.length > 0) {
      if (blocks.length > 0) {
        blocks.push("");
      }
      blocks.push("Phones:", ...phones);
    }
    text = blocks.join("\n");
  }
  return { text, emails, phones, warning };
}

// --- URLs ---

export type UrlExtractMode = "full" | "strip-tracking" | "domains";

const TRACKING_PARAM =
  /^(utm_|fbclid$|gclid$|mc_|ref$|yclid$|msclkid$|_ga$|_gl$)/i;

const URL_RE =
  /\b(?:https?:\/\/[^\s<>"'{}|\\^`[\]]+|www\.[^\s<>"'{}|\\^`[\]]+)/gi;

export function isTrackingParam(key: string): boolean {
  return TRACKING_PARAM.test(key);
}

export function stripTrackingParams(urlString: string): string {
  let raw = urlString.trim();
  // Trim common trailing punctuation from prose.
  raw = raw.replace(/[),.]+$/g, "");
  const forParse = raw.startsWith("www.") ? `https://${raw}` : raw;
  try {
    const url = new URL(forParse);
    const keys = [...url.searchParams.keys()];
    for (const key of keys) {
      if (isTrackingParam(key)) {
        url.searchParams.delete(key);
      }
    }
    let out = url.toString();
    // Prefer no trailing slash difference noise for bare origins with empty path.
    if (url.pathname === "/" && !url.search && !url.hash) {
      out = `${url.protocol}//${url.host}`;
    }
    if (raw.startsWith("www.") && out.startsWith("https://www.")) {
      return out.slice("https://".length);
    }
    return out;
  } catch {
    return raw;
  }
}

export function rootDomain(urlString: string): string | null {
  let raw = urlString.trim().replace(/[),.]+$/g, "");
  const forParse = raw.startsWith("www.") ? `https://${raw}` : raw;
  try {
    const host = new URL(forParse).hostname.toLowerCase();
    return host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export type UrlExtractResult = {
  text: string;
  items: string[];
  warning?: string;
};

export function extractUrls(
  input: string,
  mode: UrlExtractMode,
): UrlExtractResult {
  const found: string[] = [];
  const re = new RegExp(URL_RE.source, URL_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    let raw = match[0]!.replace(/[),.]+$/g, "");
    if (mode === "domains") {
      const domain = rootDomain(raw);
      if (domain === null) {
        continue;
      }
      found.push(domain);
    } else if (mode === "strip-tracking") {
      found.push(stripTrackingParams(raw));
    } else {
      found.push(raw);
    }
  }
  const items = dedupePreserveOrder(found);
  return {
    text: items.join("\n"),
    items,
    warning: softPasteWarning(input.length) ?? undefined,
  };
}

// --- Numbers & prices ---

export type CurrencyCode = "USD" | "EUR" | "GBP" | "OTHER";

export type MoneyHit = {
  raw: string;
  cents: number;
  currency: CurrencyCode;
};

export type BareNumberHit = {
  raw: string;
  value: number;
};

const MONEY_RE =
  /(?:([$€£])\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)|(?:(USD|EUR|GBP)\s+)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)|(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(USD|EUR|GBP))/gi;

const BARE_NUMBER_RE =
  /(?<![$€£\w])(\d{1,3}(?:,\d{3})+\.\d{1,2}|\d+\.\d{1,2}|\d{1,3}(?:,\d{3})+)(?!\s*(?:USD|EUR|GBP)|\w)/g;

function symbolToCurrency(sym: string): CurrencyCode {
  if (sym === "$") {
    return "USD";
  }
  if (sym === "€") {
    return "EUR";
  }
  return "GBP";
}

function codeToCurrency(code: string): CurrencyCode {
  const upper = code.toUpperCase();
  if (upper === "EUR") {
    return "EUR";
  }
  if (upper === "GBP") {
    return "GBP";
  }
  return "USD";
}

export function parseAmountToCents(amount: string): number {
  const cleaned = amount.replace(/,/g, "");
  return Math.round(Number(cleaned) * 100);
}

export function formatCentsMoney(cents: number, currency: CurrencyCode): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const num = `${dollars}.${String(rem).padStart(2, "0")}`;
  if (currency === "USD") {
    return `${sign}$${num}`;
  }
  if (currency === "EUR") {
    return `${sign}€${num}`;
  }
  if (currency === "GBP") {
    return `${sign}£${num}`;
  }
  return `${sign}${num}`;
}

export function extractMoney(input: string): MoneyHit[] {
  const hits: MoneyHit[] = [];
  const re = new RegExp(MONEY_RE.source, MONEY_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    const raw = match[0]!;
    let amount = "";
    let currency: CurrencyCode = "OTHER";
    if (match[1] && match[2]) {
      currency = symbolToCurrency(match[1]);
      amount = match[2];
    } else if (match[3] && match[4]) {
      currency = codeToCurrency(match[3]);
      amount = match[4];
    } else {
      amount = match[5]!;
      currency = codeToCurrency(match[6]!);
    }
    hits.push({
      raw: raw.trim(),
      cents: parseAmountToCents(amount),
      currency,
    });
  }
  return hits;
}

export function extractBareNumbers(input: string): BareNumberHit[] {
  // Mask money spans so bare regex does not double-count them.
  const masked = input.replace(MONEY_RE, (m) => " ".repeat(m.length));
  const hits: BareNumberHit[] = [];
  const re = new RegExp(BARE_NUMBER_RE.source, BARE_NUMBER_RE.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(masked)) !== null) {
    const raw = match[1]!;
    const value = Number(raw.replace(/,/g, ""));
    hits.push({ raw, value });
  }
  return hits;
}

export type NumberExtractOptions = {
  includeBareNumbers?: boolean;
};

export type NumberExtractResult = {
  text: string;
  money: MoneyHit[];
  bare: BareNumberHit[];
  totalsByCurrency: Partial<Record<CurrencyCode, number>>;
  bareSum: number;
  warning?: string;
};

export function extractNumbersAndPrices(
  input: string,
  opts: NumberExtractOptions = {},
): NumberExtractResult {
  const money = extractMoney(input);
  const bare = opts.includeBareNumbers ? extractBareNumbers(input) : [];
  const totalsByCurrency: Partial<Record<CurrencyCode, number>> = {};
  for (const hit of money) {
    totalsByCurrency[hit.currency] =
      (totalsByCurrency[hit.currency] || 0) + hit.cents;
  }
  const bareSum = bare.reduce((s, h) => s + h.value, 0);

  const lines: string[] = [];
  for (const hit of money) {
    lines.push(hit.raw);
  }
  for (const hit of bare) {
    lines.push(hit.raw);
  }
  if (money.length > 0 || bare.length > 0) {
    lines.push("");
    lines.push("Totals:");
    const currencies = Object.keys(totalsByCurrency) as CurrencyCode[];
    for (const currency of currencies) {
      const cents = totalsByCurrency[currency]!;
      lines.push(`  ${currency}: ${formatCentsMoney(cents, currency)}`);
    }
    if (bare.length > 0) {
      lines.push(`  Numbers: ${bareSum}`);
    }
    if (currencies.length > 1) {
      lines.push("  (mixed currencies — not combined)");
    }
  }

  return {
    text: lines.join("\n"),
    money,
    bare,
    totalsByCurrency,
    bareSum,
    warning: softPasteWarning(input.length) ?? undefined,
  };
}
