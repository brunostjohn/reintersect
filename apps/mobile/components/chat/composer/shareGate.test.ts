/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { MentionedConversationAccess, ShareGateCircle } from "./shareGate";
import { everyoneLockedOut, gatedConversations, shareableConversations } from "./shareGate";

const circle: ShareGateCircle = { kind: "circle", id: "team-launch", name: "Launch", emoji: "🚀" };

const conversation = (
  id: string,
  overrides: Partial<MentionedConversationAccess> = {},
): MentionedConversationAccess => ({
  id,
  title: `Chat ${id}`,
  ownerMemberId: "member-viewer",
  sharedCircleIds: [],
  ...overrides,
});

describe("gatedConversations", () => {
  it("asks about agent chats the circle can't open, and skips ones already shared with it", () => {
    const gated = gatedConversations({
      circle,
      conversations: [
        conversation("hidden"),
        conversation("shared", { sharedCircleIds: ["team-launch"] }),
      ],
      viewerMemberId: "member-viewer",
    });

    expect(gated).toEqual([
      { id: "hidden", title: "Chat hidden", canShare: true, missingCircles: [circle] },
    ]);
  });

  it("only lets the owner share an agent chat", () => {
    const gated = gatedConversations({
      circle,
      conversations: [conversation("theirs", { ownerMemberId: "member-ada" })],
      viewerMemberId: "member-viewer",
    });

    expect(gated.map(({ canShare }) => canShare)).toEqual([false]);
    expect(shareableConversations(gated)).toEqual([]);
    expect(everyoneLockedOut(gated)).toBe(true);
  });

  it("offers sharing when at least one chat is the viewer's", () => {
    const gated = gatedConversations({
      circle,
      conversations: [
        conversation("mine"),
        conversation("theirs", { ownerMemberId: "member-ada" }),
      ],
      viewerMemberId: "member-viewer",
    });

    expect(shareableConversations(gated).map(({ id }) => id)).toEqual(["mine"]);
    expect(everyoneLockedOut(gated)).toBe(false);
  });
});
