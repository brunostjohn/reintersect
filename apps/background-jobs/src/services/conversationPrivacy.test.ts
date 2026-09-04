import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  conversationPrivacySelect,
  isPrivateConversation,
  loadConversationPrivacy,
} from "./conversationPrivacy";

const OWNER = "member-owner";
const PRIVATE = {
  memberId: OWNER,
  hasMultipleParticipants: false,
  _count: { sharedWithMembers: 0, sharedWithCircles: 0 },
};

describe("isPrivateConversation", () => {
  it.each([
    ["owner, no participants, no grants", PRIVATE, OWNER, true],
    ["another requester", PRIVATE, "member-other", false],
    ["multiple participants", { ...PRIVATE, hasMultipleParticipants: true }, OWNER, false],
    [
      "shared with a member",
      { ...PRIVATE, _count: { sharedWithMembers: 1, sharedWithCircles: 0 } },
      OWNER,
      false,
    ],
    [
      "shared with a circle",
      { ...PRIVATE, _count: { sharedWithMembers: 0, sharedWithCircles: 1 } },
      OWNER,
      false,
    ],
    ["missing conversation", null, OWNER, false],
  ])("%s", (_label, conversation, requester, expected) => {
    expect(isPrivateConversation(conversation, requester)).toBe(expected);
  });
});

describe("loadConversationPrivacy", () => {
  it.effect("reads the privacy fields for the requester", () => {
    const findUnique = vi.fn(() => Effect.succeed(PRIVATE));
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, { memberId: OWNER, orgId: "org-1", userId: "user-1" }),
      Layer.succeed(PrismaService, { memberAgentConversation: { findUnique } } as never),
    );

    return Effect.gen(function* () {
      expect(yield* loadConversationPrivacy("conversation-1")).toBe(true);
      expect(findUnique).toHaveBeenCalledWith({
        where: { id: "conversation-1" },
        select: conversationPrivacySelect,
      });
    }).pipe(Effect.provide(layer));
  });
});
