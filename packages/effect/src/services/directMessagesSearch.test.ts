import { describe, expect, it } from "@effect/vitest";
import { directMessagesAccessFilter } from "./directMessagesSearch";

describe("directMessagesAccessFilter", () => {
  it("limits hits to the workspace and the member's own conversations", () => {
    expect(directMessagesAccessFilter({ memberId: "member_1", orgId: "org_1" })).toBe(
      'orgId = "org_1" AND participantMemberIds = "member_1"',
    );
  });

  it("quotes ids so a crafted id can't widen the filter", () => {
    expect(directMessagesAccessFilter({ memberId: 'x" OR orgId = "other', orgId: "org_1" })).toBe(
      'orgId = "org_1" AND participantMemberIds = "x\\" OR orgId = \\"other"',
    );
  });
});
