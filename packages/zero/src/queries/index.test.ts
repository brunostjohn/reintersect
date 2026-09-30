import { describe, expect, it } from "vitest";
import {
  AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
  APP_CONVERSATIONS_PAGE_SIZE,
  CIRCLE_FEED_MOBILE_PAGE_SIZE,
  CIRCLE_FEED_PAGE_SIZE,
  getAgentConversationEventPageQuery,
  getAppConversationPageQuery,
  getCircleFeedPageQuery,
  getConversationEventPageQuery,
  getInitialAgentConversationEventPageQuery,
  getInitialAppConversationPageQuery,
  getInitialCircleFeedQuery,
} from "#queries/index";

describe("getInitialCircleFeedQuery", () => {
  it.each([CIRCLE_FEED_MOBILE_PAGE_SIZE, CIRCLE_FEED_PAGE_SIZE])(
    "matches the mounted feed query with a stable %i-row page",
    (limit) => {
      const prefetch = getInitialCircleFeedQuery({
        limit,
        teamId: "team-1",
      });
      expect(prefetch.args).toEqual({
        dir: "backward",
        limit,
        sort: "activity",
        start: null,
        teamId: "team-1",
      });
      expect(JSON.stringify(prefetch.args)).toBe(
        JSON.stringify(
          getCircleFeedPageQuery({
            teamId: "team-1",
            sort: "activity",
            limit,
            start: null,
            dir: "backward",
          }).args,
        ),
      );
    },
  );
});

describe("getInitialAppConversationPageQuery", () => {
  it.each([
    { teamId: "team-1", appStreamId: "stream-1", excludedStreamIds: [] },
    { teamId: "team-1", excludedStreamIds: ["stream-2"] },
  ])("matches the mounted app conversations query", (options) => {
    const initial = getInitialAppConversationPageQuery(options);
    expect(initial.args).toMatchObject({
      ...options,
      dir: "backward",
      limit: APP_CONVERSATIONS_PAGE_SIZE,
      start: null,
    });
    expect(JSON.stringify(initial.args)).toBe(
      JSON.stringify(
        getAppConversationPageQuery({
          ...options,
          dir: "backward",
          limit: APP_CONVERSATIONS_PAGE_SIZE,
          start: null,
        }).args,
      ),
    );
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
