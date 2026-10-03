import { describe, expect, it } from "vitest";
import {
  AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
  AGENT_CONVERSATION_MESSAGES_LIMIT,
  APP_CONVERSATIONS_PAGE_SIZE,
  CIRCLE_FEED_MOBILE_PAGE_SIZE,
  CIRCLE_FEED_PAGE_SIZE,
  getAgentChainItemDetailQuery,
  getAgentChainItemsQuery,
  getAgentConversationEventPageQuery,
  getAgentConversationOpenQueries,
  getAgentConversationRunningTasksQuery,
  getAgentConversationTasksQuery,
  getAppConversationPageQuery,
  getCircleFeedPageQuery,
  getConversationEventPageQuery,
  getInitialAgentConversationEventPageQuery,
  getInitialAgentConversationMessagesQuery,
  getInitialAppConversationPageQuery,
  getInitialCircleFeedQuery,
  queries,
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
  it("shares the two-hundred-event entry window with the conversation list", () => {
    const prefetched = getInitialAgentConversationEventPageQuery({ conversationId: "chat-1" });
    expect(prefetched.args).toEqual({
      conversationId: "chat-1",
      dir: "backward",
      limit: 200,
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

describe("getInitialAgentConversationMessagesQuery", () => {
  it("windows the latest two hundred root events", () => {
    const initial = getInitialAgentConversationMessagesQuery({ conversationId: "chat-1" });
    expect(JSON.stringify(initial.args)).toBe(
      JSON.stringify({
        conversationId: "chat-1",
        dir: "backward",
        limit: 200,
        start: null,
      }),
    );
    expect(initial).toEqual(
      queries.ai.conversationMessages({
        conversationId: "chat-1",
        dir: "backward",
        limit: AGENT_CONVERSATION_MESSAGES_LIMIT,
        start: null,
      }),
    );
  });
});

interface QueryIdentitySource {
  query: { queryName: string };
  args: unknown;
}

const queryIdentity = ({ query, args }: QueryIdentitySource) =>
  `${query.queryName}:${JSON.stringify(args)}`;

describe("getAgentConversationOpenQueries", () => {
  it("names every query an opened chat mounts on its first frame", () => {
    const open = getAgentConversationOpenQueries({ conversationId: "chat-1" });

    expect(queryIdentity(open.conversation)).toBe(
      queryIdentity(queries.ai.conversation({ id: "chat-1" })),
    );
    expect(queryIdentity(open.rootMessages)).toBe(
      queryIdentity(getInitialAgentConversationMessagesQuery({ conversationId: "chat-1" })),
    );
    expect(queryIdentity(open.firstEventPage)).toBe(
      queryIdentity(
        getAgentConversationEventPageQuery({
          conversationId: "chat-1",
          limit: AGENT_CONVERSATION_EVENTS_PAGE_SIZE,
          start: null,
          dir: "backward",
        }),
      ),
    );
    expect(queryIdentity(open.queuedMessages)).toBe(
      queryIdentity(queries.ai.queuedMessages({ conversationId: "chat-1" })),
    );
    expect(queryIdentity(open.panelTabs)).toBe(
      queryIdentity(queries.panelTabs.forConversation({ conversationId: "chat-1" })),
    );
    expect(open.startedFromPost).toBeUndefined();
    expect(open.copiedFrom).toBeUndefined();
    expect(open.tasks).toBeUndefined();
    expect(open.runningTasks).toBeUndefined();
  });

  it("adds the activity queries only when the conversation shows activity", () => {
    const open = getAgentConversationOpenQueries({ conversationId: "chat-1", activity: true });
    const bare = getAgentConversationOpenQueries({ conversationId: "chat-1", activity: false });

    expect(open.tasks && queryIdentity(open.tasks)).toBe(
      queryIdentity(queries.ai.conversationTasks({ conversationId: "chat-1" })),
    );
    expect(open.runningTasks && queryIdentity(open.runningTasks)).toBe(
      queryIdentity(queries.ai.conversationRunningTasks({ conversationId: "chat-1" })),
    );
    expect(open.tasks).toEqual(getAgentConversationTasksQuery({ conversationId: "chat-1" }));
    expect(open.runningTasks).toEqual(
      getAgentConversationRunningTasksQuery({ conversationId: "chat-1" }),
    );
    expect(bare.tasks).toBeUndefined();
    expect(bare.runningTasks).toBeUndefined();
  });

  it("adds the header chips' queries only when the conversation has an origin", () => {
    const open = getAgentConversationOpenQueries({
      conversationId: "chat-1",
      initiatedFromPostId: "post-1",
      copiedFromId: "chat-0",
    });
    const bare = getAgentConversationOpenQueries({
      conversationId: "chat-1",
      initiatedFromPostId: null,
      copiedFromId: null,
    });

    expect(open.startedFromPost && queryIdentity(open.startedFromPost)).toBe(
      queryIdentity(queries.posts.recent({ postIds: ["post-1"] })),
    );
    expect(open.copiedFrom && queryIdentity(open.copiedFrom)).toBe(
      queryIdentity(queries.ai.conversation({ id: "chat-0" })),
    );
    expect(bare.startedFromPost).toBeUndefined();
    expect(bare.copiedFrom).toBeUndefined();
  });
});

describe("chain disclosure query identity", () => {
  it("gives the open query and the hover prefetch the same chain items arguments", () => {
    const opened = getAgentChainItemsQuery({ conversationId: "chat-1", segmentId: "segment-1" });
    const prefetched = getAgentChainItemsQuery({
      segmentId: "segment-1",
      conversationId: "chat-1",
    });
    expect(JSON.stringify(prefetched.args)).toBe(JSON.stringify(opened.args));
    expect(opened.args).toEqual({ conversationId: "chat-1", segmentId: "segment-1" });
  });

  it("gives the open query and the hover prefetch the same item detail arguments", () => {
    const opened = getAgentChainItemDetailQuery({ conversationId: "chat-1", itemId: "message:3" });
    const prefetched = getAgentChainItemDetailQuery({
      itemId: "message:3",
      conversationId: "chat-1",
    });
    expect(JSON.stringify(prefetched.args)).toBe(JSON.stringify(opened.args));
    expect(opened.args).toEqual({ conversationId: "chat-1", itemId: "message:3" });
  });
});
