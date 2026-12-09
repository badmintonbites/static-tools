import { afterEach, describe, expect, it } from "vitest";
import {
  formatCount,
  formatSoftPaste,
  getUiMessages,
  resolveLocaleId,
} from "../src/lib/uiMessages";

describe("resolveLocaleId", () => {
  it("maps lang tags", () => {
    expect(resolveLocaleId(null)).toBe("en");
    expect(resolveLocaleId(undefined)).toBe("en");
    expect(resolveLocaleId("de")).toBe("de");
    expect(resolveLocaleId("ja-JP")).toBe("ja");
    expect(resolveLocaleId("pt-BR")).toBe("pt-br");
    expect(resolveLocaleId("pt")).toBe("pt-br");
    expect(resolveLocaleId("fr-FR")).toBe("fr");
    expect(resolveLocaleId("xx")).toBe("en");
    expect(resolveLocaleId("")).toBe("en");
    expect(resolveLocaleId("---")).toBe("en");
  });
});

describe("getUiMessages", () => {
  const originalDocument = globalThis.document;

  afterEach(() => {
    if (originalDocument === undefined) {
      Reflect.deleteProperty(globalThis, "document");
    } else {
      globalThis.document = originalDocument;
    }
  });

  it("returns localized copy strings", () => {
    expect(getUiMessages("de").copy).toBe("Kopieren");
    expect(getUiMessages("ja").clear).toBe("クリア");
    expect(getUiMessages("es").copyFailed).toBe("Error al copiar");
    expect(getUiMessages("pt-br").copied).toBe("Copiado");
    expect(getUiMessages("fr").clear).toBe("Effacer");
    expect(getUiMessages("en").aiTableCsv.noTable).toBe("No table found.");
  });

  it("reads document lang when arg omitted", () => {
    globalThis.document = {
      documentElement: { lang: "de" },
    } as Document;
    expect(getUiMessages().copy).toBe("Kopieren");
  });

  it("falls back when document is missing", () => {
    Reflect.deleteProperty(globalThis, "document");
    expect(getUiMessages().copy).toBe("Copy");
  });
});

describe("formatSoftPaste", () => {
  it("interpolates count", () => {
    expect(formatSoftPaste("Large ({n})", 12)).toBe("Large (12)");
  });
});

describe("formatCount", () => {
  it("interpolates n", () => {
    expect(formatCount("Removed {n} invisible characters.", 3)).toBe(
      "Removed 3 invisible characters.",
    );
  });
});

describe("paste status locales", () => {
  it("exposes localized paste status", () => {
    expect(getUiMessages("de").paste.aiOutputCleaner.noneRemoved).toContain(
      "unsichtbaren",
    );
    expect(getUiMessages("ja").paste.aiJsonFixer.noJson).toContain("JSON");
    expect(getUiMessages("fr").paste.citationStripper.none).toContain(
      "citation",
    );
  });
});

describe("split UI packs", () => {
  it("loads text and util status from ui packs", () => {
    expect(getUiMessages("en").text?.pdf.none).toMatch(/mid-sentence/i);
    expect(getUiMessages("de").text?.csv.empty).toBeTruthy();
    expect(getUiMessages("ja").util?.timezone.empty).toBeTruthy();
    expect(getUiMessages("fr").socialPost?.empty).toBeTruthy();
    expect(getUiMessages("es").tokenCost?.empty).toBeTruthy();
  });
});
