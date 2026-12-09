import { describe, expect, it } from "vitest";
import { extractMeetingActions } from "../src/lib/meetingActions";

describe("extractMeetingActions", () => {
  it("parses @owner bullets and ordered section items", () => {
    const paste = `### Action items
1. @Bob Review PR
- Ship — Ada
plain chatter ignored
`;
    const result = extractMeetingActions(paste);
    expect(result.count).toBe(2);
    expect(result.matchedBy.section).toBe(2);
  });

  it("can disable dedupe", () => {
    const paste = "Action: One\nTODO: One";
    expect(extractMeetingActions(paste, { dedupe: false }).count).toBe(2);
  });

  it("parses Owner: without extra text and Assignee alias", () => {
    const result = extractMeetingActions("Owner: Ada\nAssignee: @Bob chore");
    expect(result.count).toBe(2);
    expect(result.text).toContain("Ada");
  });

  it("returns empty when no patterns match", () => {
    expect(extractMeetingActions("Just a paragraph.").count).toBe(0);
  });
});
