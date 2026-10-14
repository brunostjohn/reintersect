import { describe, expect, it } from "vitest";
import { CIRCLE_AGENT_ACTOR_ID } from "#circleAgent";
import { chatPromotionRows, promotesChatConversation } from "#circleChat/promotion";

describe("promotesChatConversation", () => {
  it("promotes an unpromoted chat conversation on a person's reply", () => {
    expect(promotesChatConversation({ fromChat: true, promotedAt: null }, "member-ada")).toBe(true);
  });

  it("never promotes twice, for the agent, or outside chat", () => {
    expect(promotesChatConversation({ fromChat: true, promotedAt: 1 }, "member-ada")).toBe(false);
    expect(
      promotesChatConversation({ fromChat: true, promotedAt: null }, CIRCLE_AGENT_ACTOR_ID),
    ).toBe(false);
    expect(promotesChatConversation({ fromChat: false, promotedAt: null }, "member-ada")).toBe(
      false,
    );
  });
});

describe("chatPromotionRows", () => {
  it("anchors the feed row and its activity on the promoting reply's event", () => {
    const rows = chatPromotionRows({
      post: { id: "post-1", teamId: "circle-1" },
      eventId: "01K7EVENT",
      createdAt: 42,
      promotedByMemberId: "member-ada",
    });

    expect(rows.feedEvent).toEqual({
      id: "01K7EVENT",
      teamId: "circle-1",
      postId: "post-1",
      sortPath: "01K7EVENT",
      activitySortPath: "01K7EVENT",
    });
    expect(rows.post).toEqual({ promotedAt: 42, promotedByMemberId: "member-ada" });
  });
});
