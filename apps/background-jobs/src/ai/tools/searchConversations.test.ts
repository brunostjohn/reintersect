import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser, MeilisearchService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { SearchConversations, SearchConversationsLive } from "./searchConversations";

interface SearchQuery {
  readonly filter?: string;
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

const searchLayer = (hits: ReadonlyArray<unknown>) => {
  const queries: SearchQuery[] = [];
  const multiSearch = vi.fn((params: SearchParams) => {
    queries.push(...params.queries);

    return Effect.succeed({ results: [{ hits }] });
  });
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, SUBJECT),
    Layer.succeed(MeilisearchService, { multiSearch } as never),
    Layer.succeed(PrismaService, {
      member: {
        findMany: () => Effect.succeed([{ id: SUBJECT.memberId, timeZone: "Europe/Lisbon" }]),
      },
      team: { findMany: () => Effect.succeed([{ id: "circle-1" }, { id: "circle-2" }]) },
      teamMessageBoardPost: {
        findMany: () => Effect.succeed([{ id: "post-1", team: { slug: "launch" } }]),
      },
    } as never),
  );

  return { layer, queries };
};

describe("SearchConversations", () => {
  it.effect("filters by the member, their Circles, the kind, and the local day bounds", () => {
    const { layer, queries } = searchLayer([]);

    return SearchConversationsLive({
      query: "deploy plan",
      kind: "post",
      circleId: "circle-1",
      from: "2026-09-01",
      to: "2026-09-01",
    }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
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

  it.effect("asks for the default page and leaves the date filters out", () => {
    const { layer, queries } = searchLayer([]);

    return SearchConversationsLive({ query: "deploy plan" }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(queries[0]?.limit).toBe(24);
          expect(queries[0]?.filter).toBe(
            'orgId = "org-1" AND (memberIds = "member-1" OR circleIds IN ["circle-1","circle-2"])',
          );
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("returns each hit with its date and a permalink the person can open", () => {
    const { layer } = searchLayer([AGENT_HIT, REPLY_HIT]);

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
