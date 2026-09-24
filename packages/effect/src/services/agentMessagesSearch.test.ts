import type { RecordAny } from "meilisearch";
import type { AgentMessagesAccess, SearchAgentMessagesOptions } from "./agentMessagesSearch";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { MeilisearchTest, MeilisearchTestLayer } from "#testFixtures/meilisearch";
import {
  agentMessagePermalink,
  agentMessagesAccessFilter,
  searchAgentMessages,
} from "./agentMessagesSearch";

const ORG_ID = "org-1";
const MEMBER_ID = "member-1";
const CIRCLE_ID = "circle-1";
const POST_ID = "post-1";
const CREATED_AT_EPOCH_SECONDS = Math.floor(Date.UTC(2026, 2, 14, 9) / 1000);

const ACCESS: AgentMessagesAccess = {
  circleIds: [CIRCLE_ID],
  memberId: MEMBER_ID,
  orgId: ORG_ID,
};

const indexedHit = (overrides: RecordAny): RecordAny => ({
  id: "agent_message-1",
  conversationId: "conversation-1",
  conversationKind: "agent",
  authorMemberId: MEMBER_ID,
  role: "person",
  text: "How did we decide the billing rollout",
  title: "Billing rollout",
  createdAt: CREATED_AT_EPOCH_SECONDS,
  parentReplyId: null,
  _rankingScore: 0.9,
  ...overrides,
});

const search = (options: Partial<SearchAgentMessagesOptions>) =>
  searchAgentMessages({
    access: ACCESS,
    keywordOnly: false,
    limit: 2,
    query: "billing rollout",
    ...options,
  });

describe("agentMessagesAccessFilter", () => {
  it("keeps the member's own messages beside the circles they can read", () => {
    expect(agentMessagesAccessFilter(ACCESS)).toBe(
      'orgId = "org-1" AND (memberIds = "member-1" OR circleIds IN ["circle-1"])',
    );
  });

  it("drops the circle arm when the member is in no circle", () => {
    expect(agentMessagesAccessFilter({ ...ACCESS, circleIds: [] })).toBe(
      'orgId = "org-1" AND memberIds = "member-1"',
    );
  });

  it("escapes quotes and backslashes in every value", () => {
    expect(
      agentMessagesAccessFilter({
        circleIds: ["circle\\one", 'circle "two"'],
        memberId: 'member "quoted"',
        orgId: "org\\one",
      }),
    ).toBe(
      'orgId = "org\\\\one" AND (memberIds = "member \\"quoted\\"" OR circleIds IN ["circle\\\\one","circle \\"two\\""])',
    );
  });
});

describe("searchAgentMessages", () => {
  it.effect("searches the agent messages index with the access filter and a cropped snippet", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([[]]);
      yield* search({});
      const [request] = yield* meilisearch.getSearchRequests;

      expect(request?.indexUid).toBe("agentMessages");
      expect(request?.q).toBe("billing rollout");
      expect(request?.filter).toBe(agentMessagesAccessFilter(ACCESS));
      expect(request?.limit).toBe(6);
      expect(request?.attributesToCrop).toStrictEqual(["text"]);
      expect(request?.cropLength).toBe(40);
      expect(request?.showRankingScore).toBe(true);
      expect(request?.hybrid).toStrictEqual({
        embedder: "agentMessages-text",
        semanticRatio: 0.5,
      });
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("narrows the filter by conversation kind, circle and date range", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([[]]);
      yield* search({
        circleId: CIRCLE_ID,
        fromEpoch: CREATED_AT_EPOCH_SECONDS,
        kind: "post",
        toEpoch: CREATED_AT_EPOCH_SECONDS + 3600,
      });
      const [request] = yield* meilisearch.getSearchRequests;

      expect(request?.filter).toBe(
        `${agentMessagesAccessFilter(ACCESS)} AND conversationKind = "post" AND circleIds = "circle-1" AND createdAt >= ${CREATED_AT_EPOCH_SECONDS} AND createdAt <= ${CREATED_AT_EPOCH_SECONDS + 3600}`,
      );
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("drops the hybrid leg when the caller asks for keywords only", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([[]]);
      yield* search({ keywordOnly: true });
      const [request] = yield* meilisearch.getSearchRequests;

      expect(request?.hybrid).toBeUndefined();
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );

  it.effect("keeps the best hit per conversation and honours the limit", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* meilisearch.setSearchResponses([
        [
          indexedHit({ _formatted: { text: "cropped billing rollout" } }),
          indexedHit({ id: "agent_message-2", _rankingScore: 0.5 }),
          indexedHit({
            id: "post_post-1",
            conversationId: POST_ID,
            conversationKind: "post",
            title: "Billing rollout plan",
            _rankingScore: 0.7,
          }),
          indexedHit({
            id: "agent_message-3",
            conversationId: "conversation-3",
            _rankingScore: 0.4,
          }),
        ],
      ]);
      const hits = yield* search({});

      expect(hits).toStrictEqual([
        {
          authorMemberId: MEMBER_ID,
          conversationId: "conversation-1",
          date: CREATED_AT_EPOCH_SECONDS,
          kind: "agent",
          messageId: "agent_message-1",
          parentReplyId: null,
          role: "person",
          score: 0.9,
          snippet: "cropped billing rollout",
          title: "Billing rollout",
        },
        {
          authorMemberId: MEMBER_ID,
          conversationId: POST_ID,
          date: CREATED_AT_EPOCH_SECONDS,
          kind: "post",
          messageId: "post_post-1",
          parentReplyId: null,
          role: "person",
          score: 0.7,
          snippet: "How did we decide the billing rollout",
          title: "Billing rollout plan",
        },
      ]);
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );
});

describe("agentMessagePermalink", () => {
  it("links an agent chat to its conversation", () => {
    const permalink = agentMessagePermalink({
      conversationId: "conversation-1",
      kind: "agent",
      messageId: "agent_message-1",
      parentReplyId: null,
      teamSlug: null,
    });

    expect(Option.getOrThrow(permalink).endsWith("/agents/conversation-1")).toBe(true);
  });

  it("links a post document to the post", () => {
    const permalink = agentMessagePermalink({
      conversationId: POST_ID,
      kind: "post",
      messageId: `post_${POST_ID}`,
      parentReplyId: null,
      teamSlug: "all-hands",
    });

    expect(
      Option.getOrThrow(permalink).endsWith(`/circles/all-hands/conversation/${POST_ID}`),
    ).toBe(true);
  });

  it("links a reply to its anchor inside the post", () => {
    const permalink = agentMessagePermalink({
      conversationId: POST_ID,
      kind: "post",
      messageId: "reply_reply-2",
      parentReplyId: "reply-1",
      teamSlug: "all-hands",
    });

    expect(
      Option.getOrThrow(permalink).endsWith(
        `/circles/all-hands/conversation/${POST_ID}#reply-reply-1-subreply-reply-2`,
      ),
    ).toBe(true);
  });

  it("has no link for a post without the circle it lives in", () => {
    expect(
      agentMessagePermalink({
        conversationId: POST_ID,
        kind: "post",
        messageId: `post_${POST_ID}`,
        parentReplyId: null,
        teamSlug: null,
      }),
    ).toStrictEqual(Option.none());
  });
});
