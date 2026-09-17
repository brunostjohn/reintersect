import type { RenderedMemoryEntry } from "#memory/types";
import { describe, expect, it } from "vitest";
import { memoryPersonalExtraction } from "#memory/conversationSource";

const OWNER_MEMBER_ID = "member-owner";
const CONVERSATION_ID = "conversation-1";

const conversation = (overrides: Record<string, unknown> = {}) =>
  ({
    id: CONVERSATION_ID,
    memberId: OWNER_MEMBER_ID,
    hasMultipleParticipants: false,
    purpose: "chat",
    sharedWithCircles: [],
    _count: { sharedWithMembers: 0, sharedWithCircles: 0 },
    ...overrides,
  }) as Parameters<typeof memoryPersonalExtraction>[0]["conversation"];

const entry = (authorMemberId: string | null) =>
  ({
    placement: "new",
    eventId: "a1",
    sortPath: "a1",
    role: authorMemberId === null ? "agent" : "person",
    authorMemberId,
    servingRequestOfMemberId: null,
    observedOn: "2026-09-14T09:00:00.000Z",
    context: false,
    evidenceFor: null,
    repositoryHandle: null,
    text: "Something worth remembering about the week.",
    identity: {
      kind: "agentConversation",
      conversationId: CONVERSATION_ID,
      messageId: null,
      eventId: "a1",
      authorMemberId,
    },
  }) satisfies RenderedMemoryEntry;

describe("memoryPersonalExtraction", () => {
  it("is on for a private chat the owner is alone in", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation(),
        entries: [entry(OWNER_MEMBER_ID), entry(null)],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(true);
  });

  it("is off once the conversation is shared with a member", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation({ _count: { sharedWithMembers: 1, sharedWithCircles: 0 } }),
        entries: [entry(OWNER_MEMBER_ID)],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(false);
  });

  it("is off once the conversation is shared with a circle", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation({ _count: { sharedWithMembers: 0, sharedWithCircles: 1 } }),
        entries: [entry(OWNER_MEMBER_ID)],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(false);
  });

  it("is off for an execute run", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation({ purpose: "execute" }),
        entries: [entry(OWNER_MEMBER_ID)],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(false);
  });

  it("is off when somebody other than the owner wrote in the window", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation(),
        entries: [entry(OWNER_MEMBER_ID), entry("member-other")],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(false);
  });
});
