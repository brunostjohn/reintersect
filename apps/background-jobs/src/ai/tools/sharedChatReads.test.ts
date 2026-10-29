import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { AnalyticsService, CurrentUser, MeilisearchService } from "@reintersect/effect/services";
import { at, createAllDbsLayer, seedConversation } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { readableCallsWhere } from "#ai/calls/index";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { ReintersectSearch } from "#services/reintersectSearch/service";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { searchResultId } from "#testFixtures/searchResults";
import { Audience, ChatReaders, readableCircleWhere, ToolAudience } from "./audience";
import { loadChatReaders } from "./chatReaders";
import { GetCirclesLive } from "./getCircles";
import { GetConversationsLive } from "./getConversations";
import { ListCircleBookmarksLive } from "./listCircleBookmarks";
import { ReadConversationLive } from "./readConversationLive";
import { SearchConversationsLive } from "./searchConversations";

const BRUNO = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const SHARED_WITH_FABIA = "ltcvsharedactive";

const TIMEOUT = { timeout: 60_000 };

const EVERY_READER = {
  conversationId: SHARED_WITH_FABIA,
  organizationId: REINTERSECT_ORG_ID,
  memberIds: [BRUNO_MEMBER_ID],
  circleIds: [ALL_HANDS_TEAM_ID],
};

const BRUNO_TOOL_SERVICES = Layer.mergeAll(
  Layer.succeed(CurrentUser, BRUNO),
  MemorySchedulingNoop,
  Layer.succeed(AnalyticsService, { forSubject: () => ({ capture: () => Effect.void }) } as never),
);

const asBruno = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.provide(effect, BRUNO_TOOL_SERVICES);

const inSharedChat = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.flatMap(loadChatReaders({ conversationId: SHARED_WITH_FABIA, user: BRUNO }), (readers) =>
    Effect.provideService(effect, ChatReaders, Option.some(readers)),
  );

const circleIds = asBruno(GetCirclesLive()).pipe(
  Effect.map(({ circles }) => Array.map(circles, ({ id }) => id)),
);

const openConversation = (conversationId: string) =>
  asBruno(ReadConversationLive({ conversationId, position: { kind: "latest" }, limit: 1 }));

const seedPrivateChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversationId = yield* seedConversation({
    memberId: BRUNO_MEMBER_ID,
    lastMessageAt: at(1),
  });
  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: `${conversationId}-message`,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      createdAt: at(1),
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "My own plan." }] }],
      },
    },
  });

  return conversationId;
});

const refusalShape = (conversationId: string) =>
  Effect.flip(openConversation(conversationId)).pipe(
    Effect.map(({ _tag, message }) => ({ _tag, message: message.replace(conversationId, "<id>") })),
  );

describe("readableCircleWhere in a shared agent chat", () => {
  it.effect("narrows the caller's circles to the ones every reader is in", () =>
    Effect.gen(function* () {
      const shared = Effect.provideService(ChatReaders, Option.some(EVERY_READER));

      expect(yield* readableCircleWhere(BRUNO).pipe(shared)).toStrictEqual({
        ...activeCircleWhere(BRUNO),
        AND: [{ id: { in: [ALL_HANDS_TEAM_ID] } }],
      });
      expect(yield* readableCircleWhere(BRUNO)).toStrictEqual(activeCircleWhere(BRUNO));
      expect(
        yield* readableCircleWhere(BRUNO).pipe(
          shared,
          Effect.provideService(
            ToolAudience,
            Audience.Circle({
              allowedCircleIds: [FRENS_TEAM_ID],
              circleId: FRENS_TEAM_ID,
              sourcePostId: testPostId(0),
              sourceReplyId: Option.none(),
            }),
          ),
        ),
      ).toStrictEqual({ ...activeCircleWhere(BRUNO), AND: [{ id: { in: [FRENS_TEAM_ID] } }] });
    }),
  );

  it.effect("reads calls only in those circles", () =>
    Effect.gen(function* () {
      expect(
        yield* readableCallsWhere.pipe(
          Effect.provideService(ChatReaders, Option.some(EVERY_READER)),
          Effect.provideService(CurrentUser, BRUNO),
        ),
      ).toStrictEqual({
        organizationId: REINTERSECT_ORG_ID,
        team: { ...activeCircleWhere(BRUNO), AND: [{ id: { in: [ALL_HANDS_TEAM_ID] } }] },
      });
    }),
  );
});

describe("read tools in a shared agent chat", () => {
  it.effect(
    "list only circles and conversations every reader can see",
    () =>
      Effect.gen(function* () {
        const own = yield* circleIds;
        const shared = yield* inSharedChat(circleIds);
        const { conversations } = yield* asBruno(GetConversationsLive({ limit: 50 })).pipe(
          inSharedChat,
        );
        const outsideCursor = yield* Effect.flip(
          asBruno(GetConversationsLive({ cursor: testPostId(0) })).pipe(inSharedChat),
        );

        expect(own).toContain(BRUNO_TEAM_ID);
        expect(own).toContain(FRENS_TEAM_ID);
        expect(shared).toContain(ALL_HANDS_TEAM_ID);
        expect(shared).not.toContain(BRUNO_TEAM_ID);
        expect(shared).not.toContain(FRENS_TEAM_ID);
        expect(conversations).not.toHaveLength(0);
        expect(Array.every(conversations, ({ circle }) => circle.id !== FRENS_TEAM_ID)).toBe(true);
        expect(outsideCursor._tag).toBe("InvalidGetConversationsCursorError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );

  it.effect(
    "refuse a conversation only the asker can read exactly like a missing one",
    () =>
      Effect.gen(function* () {
        const allowed = yield* openConversation(ALL_HANDS_DISCUSSION_POST_ID).pipe(inSharedChat);
        const outside = yield* refusalShape(testPostId(0)).pipe(inSharedChat);
        const missing = yield* refusalShape("missing-conversation").pipe(inSharedChat);

        expect(allowed.id).toBe(ALL_HANDS_DISCUSSION_POST_ID);
        expect(outside._tag).toBe("ConversationNotFoundError");
        expect(outside).toEqual(missing);
        expect((yield* openConversation(testPostId(0))).id).toBe(testPostId(0));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );

  it.effect(
    "open the shared chat itself and refuse the asker's private agent chats",
    () =>
      Effect.gen(function* () {
        const privateChat = yield* seedPrivateChat;

        const sharedChat = yield* openConversation(SHARED_WITH_FABIA).pipe(inSharedChat);
        const outside = yield* refusalShape(privateChat).pipe(inSharedChat);
        const missing = yield* refusalShape("missing-conversation").pipe(inSharedChat);

        expect(sharedChat.id).toBe(SHARED_WITH_FABIA);
        expect(outside).toEqual(missing);
        expect((yield* openConversation(privateChat)).id).toBe(privateChat);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );

  it.effect(
    "refuse bookmarks for a circle only the asker is in exactly like a missing one",
    () =>
      Effect.gen(function* () {
        const listBookmarks = (circleId: string) =>
          asBruno(ListCircleBookmarksLive({ circleId })).pipe(inSharedChat);

        const allowed = yield* listBookmarks(ALL_HANDS_TEAM_ID);
        const outside = yield* Effect.flip(listBookmarks(FRENS_TEAM_ID));
        const missing = yield* Effect.flip(listBookmarks("missing-circle"));

        expect(allowed.circle.id).toBe(ALL_HANDS_TEAM_ID);
        expect(outside).toEqual(missing);
        expect(
          (yield* asBruno(ListCircleBookmarksLive({ circleId: FRENS_TEAM_ID }))).circle.id,
        ).toBe(FRENS_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );
});

const conversationHit = (id: string) => ({
  id,
  betterTitle: "A conversation",
  _federation: { indexUid: "posts", queriesPosition: 0, weightedRankingScore: 0.9 },
});

interface FederatedRequest {
  readonly queries: ReadonlyArray<{ readonly filter?: string; readonly indexUid: string }>;
}

const makeFederatedSearch = (hits: ReadonlyArray<unknown>) =>
  vi.fn((_request: FederatedRequest) => Effect.succeed({ hits }));

type FederatedSearch = ReturnType<typeof makeFederatedSearch>;

const searchAsBruno = (federatedSearch: FederatedSearch) =>
  Effect.flatMap(ReintersectSearch, (search) =>
    search.search({ input: { query: "launch" }, subject: BRUNO }),
  ).pipe(
    Effect.provide(
      ReintersectSearch.DefaultWithoutDependencies.pipe(
        Layer.provide(Layer.succeed(MeilisearchService, { federatedSearch } as never)),
      ),
    ),
  );

const filterFor = (federatedSearch: FederatedSearch, indexUid: string) =>
  federatedSearch.mock.lastCall?.[0].queries.find((query) => query.indexUid === indexUid)?.filter;

describe("ReintersectSearch in a shared agent chat", () => {
  it.effect(
    "keeps the asker's own circles and files out of queries and results",
    () => {
      const federatedSearch = makeFederatedSearch([
        conversationHit(ALL_HANDS_DISCUSSION_POST_ID),
        conversationHit(testPostId(0)),
      ]);

      return Effect.gen(function* () {
        const shared = yield* searchAsBruno(federatedSearch).pipe(inSharedChat);

        expect(Array.map(shared.results, searchResultId)).toEqual([ALL_HANDS_DISCUSSION_POST_ID]);
        expect(filterFor(federatedSearch, "posts")).not.toContain(FRENS_TEAM_ID);
        expect(filterFor(federatedSearch, "posts")).toContain(ALL_HANDS_TEAM_ID);
        expect(filterFor(federatedSearch, "assets")).not.toContain("ownerMemberId");
        expect(filterFor(federatedSearch, "assets")).not.toContain("sharedWithMembers");

        yield* searchAsBruno(federatedSearch);

        expect(filterFor(federatedSearch, "posts")).toContain(FRENS_TEAM_ID);
        expect(filterFor(federatedSearch, "assets")).toContain(
          `ownerMemberId = "${BRUNO_MEMBER_ID}"`,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true })));
    },
    TIMEOUT,
  );
});

const agentHit = (conversationId: string) => ({
  id: `agent_${conversationId}`,
  conversationId,
  conversationKind: "agent",
  authorMemberId: BRUNO_MEMBER_ID,
  role: "person",
  text: "We settled on deploying from dev.",
  title: "Deploy plan",
  createdAt: 1_756_684_800,
  parentReplyId: null,
  _rankingScore: 0.9,
});

interface MultiSearchRequest {
  readonly queries: ReadonlyArray<{ readonly filter?: string; readonly indexUid: string }>;
}

describe("SearchConversations in a shared agent chat", () => {
  it.effect(
    "drops agent chats some reader can't open and searches only shared circles",
    () =>
      Effect.gen(function* () {
        const privateChat = yield* seedPrivateChat;
        const multiSearch = vi.fn((request: MultiSearchRequest) =>
          Effect.succeed({
            results: Array.map(request.queries, ({ indexUid }) => ({
              hits:
                indexUid === "agentMessages"
                  ? [agentHit(SHARED_WITH_FABIA), agentHit(privateChat)]
                  : [],
            })),
          }),
        );

        const { hits } = yield* SearchConversationsLive({ query: "deploy plan" }).pipe(
          inSharedChat,
          Effect.provideService(MeilisearchService, { multiSearch } as never),
          Effect.provideService(CurrentUser, BRUNO),
        );
        const agentFilter = multiSearch.mock.calls
          .flatMap(([request]) => request.queries)
          .find(({ indexUid }) => indexUid === "agentMessages")?.filter;

        expect(Array.map(hits, ({ conversationId }) => conversationId)).toEqual([
          SHARED_WITH_FABIA,
        ]);
        expect(agentFilter).toContain(ALL_HANDS_TEAM_ID);
        expect(agentFilter).not.toContain(FRENS_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );
});
