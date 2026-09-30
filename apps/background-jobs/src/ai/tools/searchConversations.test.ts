import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser, MeilisearchService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { INDEXABLE_CALL_WHERE } from "#jobs/meilisearch/callTranscriptDocuments";
import { SearchConversations, SearchConversationsLive } from "./searchConversations";

interface SearchQuery {
  readonly filter?: string;
  readonly indexUid: string;
  readonly limit?: number;
}

interface SearchParams {
  readonly queries: ReadonlyArray<SearchQuery>;
}

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const LISBON_SEPTEMBER_MIDNIGHT = Math.floor(Date.parse("2026-08-31T23:00:00Z") / 1000);
const SECONDS_PER_DAY = 86_400;

const AGENT_HIT = {
  id: "agent_message-1",
  conversationId: "conversation-1",
  conversationKind: "agent",
  authorMemberId: SUBJECT.memberId,
  role: "person",
  text: "We settled on deploying from dev.",
  title: "Deploy plan",
  createdAt: 1_756_684_800,
  parentReplyId: null,
  _formatted: { text: "We settled on deploying from dev." },
  _rankingScore: 0.9,
};

const REPLY_HIT = {
  id: "reply_reply-1",
  conversationId: "post-1",
  conversationKind: "post",
  authorMemberId: "member-2",
  role: "person",
  text: "The readiness review comes first.",
  title: "Launch plan",
  createdAt: 1_756_771_200,
  parentReplyId: null,
  _rankingScore: 0.7,
};

const CALL_HIT = {
  id: "callturn_call-1_4",
  kind: "turn",
  callId: "call-1",
  postId: "post-7",
  teamSlug: "launch",
  title: "Launch sync",
  text: "We ship on Friday after the review.",
  createdAt: 1_756_857_600_000,
  speakerName: "Dara Quinn",
  summaryKind: null,
  segmentSeq: 4,
  messageId: null,
  _rankingScore: 0.8,
};

const CALL_SUMMARY_HIT = {
  ...CALL_HIT,
  id: "callsum_call-1_agreement_0",
  kind: "summary",
  text: "Ship on Friday after the review.",
  speakerName: null,
  summaryKind: "agreement",
  segmentSeq: 7,
};

const CALL_CHAT_PART_HIT = {
  ...CALL_HIT,
  id: "callchat_chat-3_p1",
  kind: "chat",
  text: "The launch doc is pinned.",
  segmentSeq: null,
  messageId: "chat-3",
};

const UNREADABLE_CALL_HIT = {
  ...CALL_CHAT_PART_HIT,
  id: "callchat_chat-9",
  callId: "call-9",
  messageId: "chat-9",
};

interface IndexedHits {
  readonly agentMessages?: ReadonlyArray<unknown>;
  readonly calls?: ReadonlyArray<unknown>;
}

const searchLayer = ({ agentMessages = [], calls = [] }: IndexedHits) => {
  const findCalls = vi.fn(() =>
    Effect.succeed([{ id: "call-1", postId: "post-7", team: { slug: "launch" } }]),
  );
  const queries: SearchQuery[] = [];
  const multiSearch = vi.fn((params: SearchParams) => {
    queries.push(...params.queries);

    return Effect.succeed({
      results: params.queries.map(({ indexUid }) => ({
        hits: indexUid === "calls" ? calls : agentMessages,
      })),
    });
  });
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, SUBJECT),
    Layer.succeed(MeilisearchService, { multiSearch } as never),
    Layer.succeed(PrismaService, {
      call: { findMany: findCalls },
      member: {
        findMany: () => Effect.succeed([{ id: SUBJECT.memberId, timeZone: "Europe/Lisbon" }]),
      },
      team: { findMany: () => Effect.succeed([{ id: "circle-1" }, { id: "circle-2" }]) },
      teamMessageBoardPost: {
        findMany: () => Effect.succeed([{ id: "post-1", team: { slug: "launch" } }]),
      },
    } as never),
  );

  return { findCalls, layer, queries };
};

describe("SearchConversations", () => {
  it.effect("filters by the member, their Circles, the kind, and the local day bounds", () => {
    const { layer, queries } = searchLayer({});

    return SearchConversationsLive({
      query: "deploy plan",
      kind: "post",
      circleId: "circle-1",
      from: "2026-09-01",
      to: "2026-09-01",
    }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(queries.map(({ indexUid }) => indexUid)).toStrictEqual(["agentMessages"]);
          expect(queries[0]?.filter).toBe(
            [
              'orgId = "org-1" AND (memberIds = "member-1" OR circleIds IN ["circle-1","circle-2"])',
              'conversationKind = "post"',
              'circleIds = "circle-1"',
              `createdAt >= ${LISBON_SEPTEMBER_MIDNIGHT}`,
              `createdAt <= ${LISBON_SEPTEMBER_MIDNIGHT + SECONDS_PER_DAY - 1}`,
            ].join(" AND "),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("asks both indexes for the default page and leaves the date filters out", () => {
    const { layer, queries } = searchLayer({});

    return SearchConversationsLive({ query: "deploy plan" }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(queries).toHaveLength(2);
          expect(queries).toContainEqual(
            expect.objectContaining({
              indexUid: "agentMessages",
              limit: 24,
              filter:
                'orgId = "org-1" AND (memberIds = "member-1" OR circleIds IN ["circle-1","circle-2"])',
            }),
          );
          expect(queries).toContainEqual(
            expect.objectContaining({
              indexUid: "calls",
              limit: 24,
              filter: 'orgId = "org-1" AND circleIds IN ["circle-1","circle-2"]',
            }),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("searches only the calls index, in milliseconds, for a call search", () => {
    const { layer, queries } = searchLayer({});

    return SearchConversationsLive({
      query: "ship date",
      kind: "call",
      from: "2026-09-01",
      to: "2026-09-01",
    }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(queries.map(({ indexUid }) => indexUid)).toStrictEqual(["calls"]);
          expect(queries[0]?.filter).toBe(
            [
              'orgId = "org-1" AND circleIds IN ["circle-1","circle-2"]',
              `createdAt >= ${LISBON_SEPTEMBER_MIDNIGHT * 1000}`,
              `createdAt <= ${(LISBON_SEPTEMBER_MIDNIGHT + SECONDS_PER_DAY) * 1000 - 1}`,
            ].join(" AND "),
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("interleaves conversation and call hits by score", () => {
    const { layer } = searchLayer({ agentMessages: [AGENT_HIT, REPLY_HIT], calls: [CALL_HIT] });

    return SearchConversationsLive({ query: "ship date" }).pipe(
      Effect.tap(({ hits }) =>
        Effect.sync(() => {
          expect(hits.map(({ messageId }) => messageId)).toStrictEqual([
            "agent_message-1",
            "callturn_call-1_4",
            "reply_reply-1",
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("returns each hit with its date and a permalink the person can open", () => {
    const { layer } = searchLayer({ agentMessages: [AGENT_HIT, REPLY_HIT] });

    return SearchConversationsLive({ query: "deploy plan" }).pipe(
      Effect.tap(({ hits }) =>
        Effect.sync(() => {
          expect(hits).toStrictEqual([
            {
              conversationId: "conversation-1",
              messageId: "agent_message-1",
              kind: "agent",
              title: "Deploy plan",
              date: new Date(AGENT_HIT.createdAt * 1000),
              snippet: "We settled on deploying from dev.",
              permalink: `${appUrl}/agents/conversation-1`,
            },
            {
              conversationId: "post-1",
              messageId: "reply_reply-1",
              kind: "post",
              title: "Launch plan",
              date: new Date(REPLY_HIT.createdAt * 1000),
              snippet: "The readiness review comes first.",
              permalink: `${appUrl}/circles/launch/conversation/post-1#reply-reply-1`,
            },
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect(
    "links a call passage to the recap transcript at its segment and drops calls they can't read",
    () => {
      const { findCalls, layer } = searchLayer({ calls: [CALL_HIT, UNREADABLE_CALL_HIT] });

      return SearchConversationsLive({ query: "ship date", kind: "call" }).pipe(
        Effect.tap(({ hits }) =>
          Effect.sync(() => {
            expect(findCalls).toHaveBeenCalledWith(
              expect.objectContaining({
                where: expect.objectContaining({
                  ...INDEXABLE_CALL_WHERE,
                  id: { in: ["call-1", "call-9"] },
                  organizationId: SUBJECT.orgId,
                }),
              }),
            );
            expect(hits).toStrictEqual([
              {
                conversationId: "call-1",
                messageId: "callturn_call-1_4",
                kind: "call",
                title: "Launch sync",
                date: new Date(CALL_HIT.createdAt),
                snippet: "We ship on Friday after the review.",
                permalink: `${appUrl}/circles/launch/conversation/post-7/call/call-1/summary?source=citation&pane=transcript&segment=4`,
              },
            ]);
          }),
        ),
        Effect.provide(layer),
      );
    },
  );

  it.effect("links a summary item to its cited segment and a chat part to its message", () => {
    const { layer } = searchLayer({ calls: [CALL_SUMMARY_HIT] });
    const chat = searchLayer({ calls: [CALL_CHAT_PART_HIT] });
    const recap = `${appUrl}/circles/launch/conversation/post-7/call/call-1/summary`;

    return Effect.all([
      SearchConversationsLive({ query: "ship date", kind: "call" }).pipe(Effect.provide(layer)),
      SearchConversationsLive({ query: "launch doc", kind: "call" }).pipe(
        Effect.provide(chat.layer),
      ),
    ]).pipe(
      Effect.tap(([summary, chatHits]) =>
        Effect.sync(() => {
          expect(summary.hits.map(({ permalink }) => permalink)).toStrictEqual([
            `${recap}?source=citation&segment=7`,
          ]);
          expect(chatHits.hits.map(({ permalink }) => permalink)).toStrictEqual([
            `${recap}?source=citation&pane=chat&message=chat-3`,
          ]);
        }),
      ),
    );
  });

  it("keeps the limit inside one to twenty and the dates on whole days", () => {
    const decode = Schema.decodeUnknownEither(SearchConversations.parametersSchema);

    expect(decode({ query: "deploy plan", limit: 20 })._tag).toBe("Right");
    expect(decode({ query: "deploy plan", limit: 21 })._tag).toBe("Left");
    expect(decode({ query: "deploy plan", limit: 0 })._tag).toBe("Left");
    expect(decode({ query: "deploy plan", from: "2026-09-01" })._tag).toBe("Right");
    expect(decode({ query: "deploy plan", from: "1 September" })._tag).toBe("Left");
    expect(decode({ query: "" })._tag).toBe("Left");
  });
});
