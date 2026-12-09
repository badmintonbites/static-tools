import { describe, expect, it } from "vitest";
import {
  SOFT_CHAR_COUNT,
  extractMeetingActions,
  softPasteWarning,
  isSoftPaste,
} from "../src/lib/meetingActions";

describe("checklist: empty", () => {
  it("returns empty", () => {
    expect(extractMeetingActions("").count).toBe(0);
  });
});

describe("checklist: checklist lines", () => {
  it("extracts - [ ] items", () => {
    const result = extractMeetingActions("- [ ] Ship docs\n- [x] Done already");
    expect(result.count).toBe(2);
    expect(result.text).toContain("Ship docs");
  });
});

describe("checklist: prefix labels", () => {
  it("extracts Action: and TODO:", () => {
    const result = extractMeetingActions("Action: Call vendor\nTODO: Send invoice");
    expect(result.count).toBe(2);
    expect(result.matchedBy.prefix).toBe(2);
  });
});

describe("checklist: next steps section", () => {
  it("takes bullets under Next steps until next heading", () => {
    const paste = `## Next steps
- Follow up with Ada
- Book room

## Notes
- Ignore me
`;
    const result = extractMeetingActions(paste);
    expect(result.count).toBe(2);
    expect(result.text).not.toContain("Ignore");
  });
});

describe("checklist: modes and dedupe", () => {
  it("checklist and tsv modes; dedupes", () => {
    const paste = "- [ ] Same item\nAction: Same item";
    const bullets = extractMeetingActions(paste);
    expect(bullets.count).toBe(1);
    const check = extractMeetingActions(paste, { mode: "checklist" });
    expect(check.text.startsWith("- [ ]")).toBe(true);
    const tsv = extractMeetingActions("Owner: @Ada Fix bug", { mode: "tsv" });
    expect(tsv.text).toContain("item\towner");
    expect(tsv.text).toContain("Ada");
  });
});

describe("checklist: soft warning", () => {
  it("warns on large paste", () => {
    expect(softPasteWarning(SOFT_CHAR_COUNT + 1)).toBeNull();
    expect(isSoftPaste(SOFT_CHAR_COUNT)).toBe(false);
    expect(isSoftPaste(SOFT_CHAR_COUNT + 1)).toBe(true);
    expect(extractMeetingActions(" ".repeat(SOFT_CHAR_COUNT + 2)).warning).toBeUndefined();
  });
});
