import type { MentionedConversationAccess, ShareGateCircle } from "./types";
import { describe, expect, it } from "vitest";
import { gatedConversations, memberRecipient, shareableConversations } from "./shareGate";

const owner = memberRecipient("member-1", { name: "Austin Powers" });
const fabia = memberRecipient("member-2", { name: "Fabia Becaus", image: "/fabia.png" });
const bruno = memberRecipient("member-3", { name: "Bruno St John" });
const product: ShareGateCircle = { kind: "circle", id: "circle-1", name: "Product", emoji: "🎨" };
const engineering: ShareGateCircle = {
  kind: "circle",
  id: "circle-9",
  name: "Engineering",
  emoji: "🛠️",
};

const conversation = (
  overrides: Partial<MentionedConversationAccess>,
): MentionedConversationAccess => ({
  id: "conversation-1",
  title: "Pricing rethink",
  ownerMemberId: owner.id,
  sharedMemberIds: [],
  sharedCircleIds: [],
  ...overrides,
});

describe("gatedConversations", () => {
  it("preserves the missing circle's name and emoji when posting into another chat", () => {
    expect(
      gatedConversations({
        audience: { kind: "conversation", members: [owner], circles: [engineering] },
        conversations: [conversation({ sharedCircleIds: [product.id] })],
        viewerMemberId: owner.id,
      }),
    ).toStrictEqual([
      {
        id: "conversation-1",
        title: "Pricing rethink",
        canShare: true,
        missingMembers: [],
        missingCircles: [engineering],
      },
    ]);
  });

  it("passes a conversation the circle already sees", () => {
    expect(
      gatedConversations({
        audience: product,
        conversations: [conversation({ sharedCircleIds: [product.id] })],
        viewerMemberId: owner.id,
      }),
    ).toStrictEqual([]);
  });

  it("gates a conversation the circle cannot see and marks the owner as able to share", () => {
    expect(
      gatedConversations({
        audience: product,
        conversations: [conversation({ sharedCircleIds: [engineering.id] })],
        viewerMemberId: owner.id,
      }),
    ).toStrictEqual([
      {
        id: "conversation-1",
        title: "Pricing rethink",
        canShare: true,
        missingMembers: [],
        missingCircles: [product],
      },
    ]);
  });

  it("refuses to offer sharing for a conversation someone else owns", () => {
    const gated = gatedConversations({
      audience: product,
      conversations: [conversation({ ownerMemberId: fabia.id })],
      viewerMemberId: owner.id,
    });

    expect(gated).toStrictEqual([
      {
        id: "conversation-1",
        title: "Pricing rethink",
        canShare: false,
        missingMembers: [],
        missingCircles: [product],
      },
    ]);
    expect(shareableConversations(gated)).toStrictEqual([]);
  });

  it("only includes the people needing access", () => {
    expect(
      gatedConversations({
        audience: { kind: "conversation", members: [owner, fabia, bruno], circles: [] },
        conversations: [conversation({ sharedMemberIds: [fabia.id] })],
        viewerMemberId: owner.id,
      }),
    ).toStrictEqual([
      {
        id: "conversation-1",
        title: "Pricing rethink",
        canShare: true,
        missingMembers: [bruno],
        missingCircles: [],
      },
    ]);
  });

  it("passes when every audience member already reads it", () => {
    expect(
      gatedConversations({
        audience: { kind: "conversation", members: [owner, fabia], circles: [] },
        conversations: [conversation({ sharedMemberIds: [fabia.id] })],
        viewerMemberId: owner.id,
      }),
    ).toStrictEqual([]);
  });

  it("still requests a circle grant when its current members have individual shares", () => {
    const [gated] = gatedConversations({
      audience: product,
      conversations: [conversation({ sharedMemberIds: [fabia.id, bruno.id] })],
      viewerMemberId: owner.id,
    });

    expect(gated).toMatchObject({
      missingMembers: [],
      missingCircles: [product],
    });
  });

  it("compares people by identity, even when their display names match", () => {
    const otherFabia = { ...fabia, id: "member-4" };
    const [gated] = gatedConversations({
      audience: { kind: "conversation", members: [fabia, otherFabia], circles: [] },
      conversations: [conversation({ sharedMemberIds: [fabia.id] })],
      viewerMemberId: owner.id,
    });

    expect(gated?.missingMembers).toStrictEqual([otherFabia]);
  });
});

describe("memberRecipient", () => {
  it("retains an unresolved member's identity without inventing a name", () => {
    expect(memberRecipient("member-unavailable", undefined)).toStrictEqual({
      kind: "member",
      id: "member-unavailable",
      name: "Person unavailable",
      user: null,
    });
  });
});
