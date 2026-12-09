export type Person = { id: string; name: string };

export type LineItem = {
  id: string;
  label: string;
  amountCents: number;
  personIds: string[];
};

export type MoneyMode = "percent" | "fixed";

export type ExtraInput = { mode: MoneyMode; value: number };

export type Extras = { tax: ExtraInput; tip: ExtraInput };

export type PersonShare = {
  personId: string;
  subtotalCents: number;
  taxCents: number;
  tipCents: number;
  totalCents: number;
  items: Array<{ label: string; shareCents: number }>;
};

export type SplitBillResult = {
  perPerson: PersonShare[];
  subtotalCents: number;
  taxCents: number;
  tipCents: number;
  grandTotalCents: number;
};

export function parseMoneyToCents(raw: string): number | null {
  let cleaned = raw.trim().replace(/[$€£\s]/g, "");
  if (
    !cleaned ||
    cleaned === "." ||
    cleaned === "-" ||
    cleaned === "," ||
    cleaned === "-." ||
    cleaned === "-,"
  ) {
    return null;
  }
  if (cleaned.includes(",") && cleaned.includes(".")) {
    const lastComma = cleaned.lastIndexOf(",");
    const lastDot = cleaned.lastIndexOf(".");
    if (lastComma > lastDot) {
      // European: 1.234,56
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      // US: 1,234.56
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    const decimal = /^(-?\d+),(\d{1,2})$/.exec(cleaned);
    if (decimal) {
      cleaned = `${decimal[1]}.${decimal[2]}`;
    } else if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, "");
    } else {
      return null;
    }
  }
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }
  return Math.round(Number(cleaned) * 100);
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}$${dollars}.${String(rem).padStart(2, "0")}`;
}

/**
 * Largest-remainder distribution of `total` cents across weights.
 */
export function allocateByWeight(
  totalCents: number,
  weights: number[],
): number[] {
  const n = weights.length;
  if (n === 0) {
    return [];
  }
  const sumW = weights.reduce((a, b) => a + b, 0);
  if (sumW <= 0 || totalCents === 0) {
    return weights.map(() => 0);
  }
  const exact = weights.map((w) => (totalCents * w) / sumW);
  const floors = exact.map((x) => Math.floor(x));
  let remaining = totalCents - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac);
  const out = [...floors];
  for (const { i } of order) {
    if (remaining <= 0) {
      break;
    }
    out[i]! += 1;
    remaining -= 1;
  }
  return out;
}

function itemShares(
  item: LineItem,
): Array<{ personId: string; cents: number; label: string }> {
  const ids = [...new Set(item.personIds.filter(Boolean))];
  if (ids.length === 0 || item.amountCents === 0) {
    return [];
  }
  const parts = allocateByWeight(
    item.amountCents,
    ids.map(() => 1),
  );
  return ids.map((personId, i) => ({
    personId,
    cents: parts[i]!,
    label: item.label,
  }));
}

function extrasCents(subtotalCents: number, extra: ExtraInput): number {
  if (extra.mode === "percent") {
    if (!Number.isFinite(extra.value) || extra.value <= 0) {
      return 0;
    }
    return Math.round((subtotalCents * extra.value) / 100);
  }
  // fixed dollars → cents via value as dollars
  if (!Number.isFinite(extra.value) || extra.value === 0) {
    return 0;
  }
  return Math.round(extra.value * 100);
}

export function splitBill(args: {
  people: Person[];
  items: LineItem[];
  extras: Extras;
}): SplitBillResult {
  const { people, items, extras } = args;
  const subtotals = new Map<string, number>();
  const itemLines = new Map<
    string,
    Array<{ label: string; shareCents: number }>
  >();
  for (const p of people) {
    subtotals.set(p.id, 0);
    itemLines.set(p.id, []);
  }

  for (const item of items) {
    for (const share of itemShares(item)) {
      if (!subtotals.has(share.personId)) {
        continue;
      }
      subtotals.set(
        share.personId,
        (subtotals.get(share.personId) || 0) + share.cents,
      );
      itemLines.get(share.personId)!.push({
        label: share.label,
        shareCents: share.cents,
      });
    }
  }

  const subtotalCents = [...subtotals.values()].reduce((a, b) => a + b, 0);
  const taxCents = extrasCents(subtotalCents, extras.tax);
  const tipCents = extrasCents(subtotalCents, extras.tip);
  const weights = people.map((p) => subtotals.get(p.id) || 0);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  // Fixed extras with $0 subtotal: split evenly so person totals still add up.
  const extraWeights = weightSum > 0 ? weights : people.map(() => 1);
  const taxParts = allocateByWeight(taxCents, extraWeights);
  const tipParts = allocateByWeight(tipCents, extraWeights);

  const perPerson: PersonShare[] = people.map((p, i) => {
    const sub = subtotals.get(p.id)!;
    const tax = taxParts[i]!;
    const tip = tipParts[i]!;
    return {
      personId: p.id,
      subtotalCents: sub,
      taxCents: tax,
      tipCents: tip,
      totalCents: sub + tax + tip,
      items: itemLines.get(p.id)!,
    };
  });

  return {
    perPerson,
    subtotalCents,
    taxCents,
    tipCents,
    grandTotalCents: subtotalCents + taxCents + tipCents,
  };
}

export function formatChatSummary(
  result: SplitBillResult,
  people: Person[],
  extras: Extras,
): string {
  const nameOf = (id: string): string =>
    people.find((p) => p.id === id)?.name || id;
  const taxLabel =
    extras.tax.mode === "percent"
      ? `tax ${extras.tax.value}%`
      : `tax ${formatCents(Math.round(extras.tax.value * 100))}`;
  const tipLabel =
    extras.tip.mode === "percent"
      ? `tip ${extras.tip.value}%`
      : `tip ${formatCents(Math.round(extras.tip.value * 100))}`;

  const lines = [
    `Bill split · subtotal ${formatCents(result.subtotalCents)} · ${taxLabel} · ${tipLabel}`,
    `Grand total ${formatCents(result.grandTotalCents)}`,
    "",
  ];
  for (const share of result.perPerson) {
    lines.push(`${nameOf(share.personId)} — ${formatCents(share.totalCents)}`);
    for (const item of share.items) {
      lines.push(`  • ${item.label}: ${formatCents(item.shareCents)}`);
    }
    if (share.taxCents || share.tipCents) {
      lines.push(
        `  • tax ${formatCents(share.taxCents)} · tip ${formatCents(share.tipCents)}`,
      );
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}

/** Optional paste helper: lines like "Pizza 12.50" or "12.50 Pizza". */
export function parsePasteLines(text: string): Array<{ label: string; amountCents: number }> {
  const out: Array<{ label: string; amountCents: number }> = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }
    const leading = /^(-?\$?\d+(?:\.\d{1,2})?)\s+(.+)$/.exec(line);
    const trailing = /^(.+?)\s+(-?\$?\d+(?:\.\d{1,2})?)$/.exec(line);
    let amountCents: number | null = null;
    let label = "";
    if (leading) {
      amountCents = parseMoneyToCents(leading[1]!);
      label = leading[2]!.trim();
    } else if (trailing) {
      amountCents = parseMoneyToCents(trailing[2]!);
      label = trailing[1]!.trim();
    }
    if (amountCents === null || !label) {
      continue;
    }
    out.push({ label, amountCents });
  }
  return out;
}

export function defaultPeople(): Person[] {
  return [
    { id: "a", name: "Alice" },
    { id: "b", name: "Bob" },
  ];
}
