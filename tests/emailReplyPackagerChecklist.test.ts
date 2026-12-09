import { describe, expect, it } from "vitest";
import {
  SOFT_CHAR_COUNT,
  SUBJECT_SOFT,
  packageEmailReply,
  softPasteWarning,
  isSoftPaste,
} from "../src/lib/emailReplyPackager";

describe("checklist: empty", () => {
  it("returns empty body", () => {
    const result = packageEmailReply("");
    expect(result.text).toBe("");
    expect(result.chars).toBe(0);
  });
});

describe("checklist: soft breaks and markdown", () => {
  it("joins soft breaks and strips bold", () => {
    const result = packageEmailReply("**Hello**\nworld\n\nNext");
    expect(result.text).toBe("Hello world\n\nNext");
  });
});

describe("checklist: reply preset", () => {
  it("strips On wrote and > quotes", () => {
    const paste = `Thanks!

On Mon, Ada wrote:
> old quote
> more
`;
    const result = packageEmailReply(paste, { preset: "reply" });
    expect(result.text).toBe("Thanks!");
    expect(result.text).not.toContain("old quote");
  });

  it("strips DE/JA/ES/PT/FR reply headers", () => {
    const samples = [
      "Am Mo., 1. Jan. 2024 um 12:00 schrieb Ada <a@x.com>:",
      "Am 1. Januar hat Ada geschrieben:",
      "山田さんのメッセージ:",
      "2024年1月1日(月) 12:00 Ada <a@x.com>:",
      "El lun, 1 ene 2024 a las 12:00, Ada escribió:",
      "Em seg., 1 de jan. de 2024 às 12:00, Ada escreveu:",
      "Le lun. 1 janv. 2024 à 12:00, Ada a écrit :",
    ];
    for (const header of samples) {
      const result = packageEmailReply(`Hi\n\n${header}\n> quoted`, {
        preset: "reply",
      });
      expect(result.text).toBe("Hi");
    }
  });
});

describe("checklist: subject soft limit", () => {
  it("reports overSubjectBy without truncating", () => {
    const subject = "x".repeat(SUBJECT_SOFT + 5);
    const result = packageEmailReply("Hi", { subject });
    expect(result.overSubjectBy).toBe(5);
    expect(result.subjectChars).toBe(SUBJECT_SOFT + 5);
  });
});

describe("checklist: soft paste warning", () => {
  it("warns on large paste", () => {
    expect(softPasteWarning(SOFT_CHAR_COUNT + 1)).toBeNull();
    expect(isSoftPaste(SOFT_CHAR_COUNT)).toBe(false);
    expect(isSoftPaste(SOFT_CHAR_COUNT + 1)).toBe(true);
    expect(
      packageEmailReply(" ".repeat(SOFT_CHAR_COUNT + 2)).warning,
    ).toBeUndefined();
  });
});
