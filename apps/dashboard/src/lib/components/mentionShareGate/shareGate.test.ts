import type { MentionedConversationAccess } from "./types";
import { describe, expect, it } from "vitest";
import { gatedConversations, shareableConversations } from "./shareGate";

const conversation = (
  overrides: Partial<MentionedConversationAccess>,
): MentionedConversationAccess => ({
  id: "conversation-1",
  title: "Pricing rethink",
  ownerMemberId: "member-1",
  sharedMemberIds: [],
  sharedCircleIds: [],
  ...overrides,
});

describe("gatedConversations", () => {
  it("gates a circle the conversation audience can reach but the mention is not shared with", () => {
    expect(
      gatedConversations({
        audience: {
          kind: "conversation",
          memberIds: ["member-1"],
          teamIds: ["circle-9"],
          name: "this conversation",
        },
        conversations: [conversation({ sharedCircleIds: ["circle-1"] })],
        viewerMemberId: "member-1",
      }),
    ).toStrictEqual([
      {
        id: "conversation-1",
        title: "Pricing rethink",
        canShare: true,
        missingMemberIds: [],
        missingTeamIds: ["circle-9"],
      },
    ]);
  });

  it("passes a conversation the circle already sees", () => {
    expect(
      gatedConversations({
        audience: { kind: "circle", teamId: "circle-1", name: "Product" },
        conversations: [conversation({ sharedCircleIds: ["circle-1"] })],
        viewerMemberId: "member-1",
      }),
    ).toStrictEqual([]);
  });

  it("gates a conversation the circle cannot see and marks the owner as able to share", () => {
    expect(
      gatedConversations({
        audience: { kind: "circle", teamId: "circle-1", name: "Product" },
        conversations: [conversation({ sharedCircleIds: ["circle-2"] })],
        viewerMemberId: "member-1",
      }),
    ).toStrictEqual([
      {
        id: "conversation-1",
        title: "Pricing rethink",
        canShare: true,
        missingMemberIds: [],
        missingTeamIds: ["circle-1"],
      },
    ]);
  });

  it("refuses to offer sharing for a conversation someone else owns", () => {
    const gated = gatedConversations({
      audience: { kind: "circle", teamId: "circle-1", name: "Product" },
      conversations: [conversation({ ownerMemberId: "member-2" })],
      viewerMemberId: "member-1",
    });

    expect(gated).toStrictEqual([
      {
        id: "conversation-1",
        title: "Pricing rethink",
        canShare: false,
        missingMemberIds: [],
        missingTeamIds: ["circle-1"],
      },
    ]);
    expect(shareableConversations(gated)).toStrictEqual([]);
  });

  it("reports only the audience members who cannot already read it", () => {
    expect(
      gatedConversations({
        audience: {
          kind: "conversation",
          memberIds: ["member-1", "member-2", "member-3"],
          teamIds: [],
          name: "this thread",
        },
        conversations: [conversation({ sharedMemberIds: ["member-2"] })],
        viewerMemberId: "member-1",
      }),
    ).toStrictEqual([
      {
        id: "conversation-1",
        title: "Pricing rethink",
        canShare: true,
        missingMemberIds: ["member-3"],
        missingTeamIds: [],
      },
    ]);
  });

  it("passes when every audience member already reads it", () => {
    expect(
      gatedConversations({
        audience: {
          kind: "conversation",
          memberIds: ["member-1", "member-2"],
          teamIds: [],
          name: "this thread",
        },
        conversations: [conversation({ sharedMemberIds: ["member-2"] })],
        viewerMemberId: "member-1",
      }),
    ).toStrictEqual([]);
  });
});
