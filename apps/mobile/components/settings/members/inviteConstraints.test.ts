/// <reference types="jest" />

import { circleMemberIdsOf, stageInviteTokens } from "@/components/settings/inviteEmailChips";
import { inviteConstraintsOf } from "./inviteConstraints";

const MEMBERS = [
  { id: "member-1", user: { email: "Me@Example.com" } },
  { id: "member-2", user: { email: " Teammate@Example.com " } },
  { id: "member-3", user: { email: null } },
  { id: "member-4", user: null },
];

describe("inviteConstraintsOf", () => {
  it("normalizes your email, member emails and pending invite emails", () => {
    const constraints = inviteConstraintsOf({
      currentUserEmail: " Me@Example.com",
      members: MEMBERS,
      pendingEmails: ["Pending@Example.com", ""],
      circleVisibility: undefined,
    });

    expect(constraints.currentUserEmail).toBe("me@example.com");
    expect([...constraints.memberEmails]).toEqual(["me@example.com", "teammate@example.com"]);
    expect([...constraints.pendingInviteEmails]).toEqual(["pending@example.com"]);
    expect(constraints.circleMemberIds).toBeUndefined();
  });

  it("maps member emails to ids only for a private target circle", () => {
    const privateCircle = inviteConstraintsOf({
      currentUserEmail: "me@example.com",
      members: MEMBERS,
      pendingEmails: [],
      circleVisibility: "private",
    });
    const publicCircle = inviteConstraintsOf({
      currentUserEmail: "me@example.com",
      members: MEMBERS,
      pendingEmails: [],
      circleVisibility: "public",
    });

    expect(privateCircle.circleMemberIds?.get("teammate@example.com")).toBe("member-2");
    expect(publicCircle.circleMemberIds).toBeUndefined();
  });
});

describe("circle member chips", () => {
  it("stages workspace members as circle additions and still rejects yourself", () => {
    const constraints = inviteConstraintsOf({
      currentUserEmail: "me@example.com",
      members: MEMBERS,
      pendingEmails: [],
      circleVisibility: "private",
    });
    const chips = stageInviteTokens({
      chips: [],
      constraints,
      tokens: ["teammate@example.com", "me@example.com", "new@example.com"],
    });

    expect(chips).toEqual([
      { email: "teammate@example.com", memberId: "member-2", status: "member" },
      { email: "me@example.com", reason: "currentUser", status: "rejected" },
      { email: "new@example.com", status: "valid" },
    ]);
    expect(circleMemberIdsOf(chips)).toEqual(["member-2"]);
  });

  it("rejects workspace members without a private target circle", () => {
    const chips = stageInviteTokens({
      chips: [],
      constraints: inviteConstraintsOf({
        currentUserEmail: "me@example.com",
        members: MEMBERS,
        pendingEmails: [],
        circleVisibility: "public",
      }),
      tokens: ["teammate@example.com"],
    });

    expect(chips).toEqual([
      { email: "teammate@example.com", reason: "workspaceMember", status: "rejected" },
    ]);
    expect(circleMemberIdsOf(chips)).toEqual([]);
  });
});
