import { describe, expect, it } from "vitest";
import {
  AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
  CIRCLE_FEED_PAGE_SIZE,
  getAgentConversationEventPageQuery,
  getConversationEventPageQuery,
  getInitialAgentConversationEventPageQuery,
  getInitialCircleFeedQuery,
} from "#queries/index";

describe("getInitialCircleFeedQuery", () => {
  it("includes the activity baseline in the canonical first-page arguments", () => {
    expect(
      getInitialCircleFeedQuery({
        afterActivityId: "activity-1",
        teamId: "team-1",
      }).args,
    ).toEqual({
      afterActivityId: "activity-1",
      dir: "backward",
      limit: CIRCLE_FEED_PAGE_SIZE,
      sort: "activity",
      start: null,
      teamId: "team-1",
    });
  });
});

describe("conversation navigation query identity", () => {
  it("preserves ordinary page argument identity and forwards explicit inclusion", () => {
    const args = {
      postId: "post",
      teamId: "team",
      dir: "forward" as const,
      limit: 25,
      start: { id: "event", sortPath: "event" },
    };
    expect(JSON.stringify(getConversationEventPageQuery(args).args)).toBe(JSON.stringify(args));
    expect(getConversationEventPageQuery({ ...args, inclusive: true }).args).toEqual({
      ...args,
      inclusive: true,
    });
  });
});

describe("getInitialAgentConversationEventPageQuery", () => {
  it("shares the thirty-event entry window with the conversation list", () => {
    const prefetched = getInitialAgentConversationEventPageQuery({ conversationId: "chat-1" });
    expect(prefetched.args).toEqual({
      conversationId: "chat-1",
      dir: "backward",
      limit: 30,
      start: null,
    });
    expect(prefetched).toEqual(
      getAgentConversationEventPageQuery({
        conversationId: "chat-1",
        dir: "backward",
        limit: AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
        start: null,
      }),
    );
  });
});
