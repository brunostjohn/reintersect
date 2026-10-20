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
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order, pipe } from "effect";
import { vi } from "vitest";
import { loadCircleAudience } from "#circleAgent/circleAudience";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { ReintersectSearch } from "#services/reintersectSearch/service";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { searchResultId } from "#testFixtures/searchResults";
import { Audience, readableCircleWhere, ToolAudience } from "./audience";
import { GetCirclesLive } from "./getCircles";
import { GetConversationsLive } from "./getConversations";
import { ListCircleBookmarksLive } from "./listCircleBookmarks";
import { ReadConversationLive } from "./readConversationLive";

const BRUNO = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const ALL_HANDS_AUDIENCE = Audience.Circle({
  allowedCircleIds: [ALL_HANDS_TEAM_ID],
  circleId: ALL_HANDS_TEAM_ID,
  sourcePostId: ALL_HANDS_DISCUSSION_POST_ID,
  sourceReplyId: Option.none(),
});

const BRUNO_TOOL_SERVICES = Layer.mergeAll(
  Layer.succeed(CurrentUser, BRUNO),
  MemorySchedulingNoop,
  Layer.succeed(AnalyticsService, { forSubject: () => ({ capture: () => Effect.void }) } as never),
);

const asBruno = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.provide(effect, BRUNO_TOOL_SERVICES);

const inAllHands = Effect.provideService(ToolAudience, ALL_HANDS_AUDIENCE);

const sortedIds = (rows: ReadonlyArray<{ readonly id: string }>) =>
  Array.sort(
    Array.map(rows, ({ id }) => id),
    Order.string,
  );

const circleIds = asBruno(GetCirclesLive()).pipe(Effect.map(({ circles }) => sortedIds(circles)));

const openConversation = (conversationId: string) =>
  asBruno(ReadConversationLive({ conversationId, position: { kind: "latest" }, limit: 1 }));

const refusalShape = (conversationId: string) =>
  Effect.flip(openConversation(conversationId)).pipe(
    Effect.map(({ _tag, message }) => ({ _tag, message: message.replace(conversationId, "<id>") })),
  );

describe("readableCircleWhere", () => {
  it.effect("returns the caller's active circles unchanged by default", () =>
    Effect.gen(function* () {
      expect(yield* readableCircleWhere(BRUNO)).toStrictEqual(activeCircleWhere(BRUNO));
      expect(
        yield* readableCircleWhere(BRUNO).pipe(
          Effect.provideService(ToolAudience, Audience.Caller()),
        ),
      ).toStrictEqual(activeCircleWhere(BRUNO));
    }),
  );

  it.effect("narrows the caller's active circles to the allowed set under a circle", () =>
    Effect.gen(function* () {
      expect(yield* readableCircleWhere(BRUNO).pipe(inAllHands)).toStrictEqual({
        ...activeCircleWhere(BRUNO),
        AND: [{ id: { in: [ALL_HANDS_TEAM_ID] } }],
      });
    }),
  );
});

describe("read tools under the default caller audience", () => {
  it.effect(
    "list the same circles and conversations as the caller's own access",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const expectedCircles = yield* db.team.findMany({
          where: activeCircleWhere(BRUNO),
          select: { id: true },
        });
        const readablePosts = yield* db.teamMessageBoardPost.findMany({
          where: { team: activeCircleWhere(BRUNO), mergedIntoPostId: null },
          select: { id: true, createdAt: true, card: { select: { lastMessageAt: true } } },
        });
        const expectedConversations = pipe(
          readablePosts,
          Array.sort(
            Order.reverse(
              Order.combine(
                Order.mapInput(
                  Order.Date,
                  ({ card, createdAt }: (typeof readablePosts)[number]) =>
                    card?.lastMessageAt ?? createdAt,
                ),
                Order.mapInput(Order.string, ({ id }: (typeof readablePosts)[number]) => id),
              ),
            ),
          ),
          Array.take(50),
        );
        const conversations = yield* asBruno(GetConversationsLive({ limit: 50 }));

        expect(yield* circleIds).toEqual(sortedIds(expectedCircles));
        expect(
          yield* circleIds.pipe(Effect.provideService(ToolAudience, Audience.Caller())),
        ).toEqual(yield* circleIds);
        expect(Array.map(conversations.conversations, ({ id }) => id)).toEqual(
          Array.map(expectedConversations, ({ id }) => id),
        );
        expect((yield* openConversation(testPostId(0))).id).toBe(testPostId(0));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("read tools under a circle audience", () => {
  it.effect(
    "list only circles in the allowed set",
    () =>
      Effect.gen(function* () {
        expect(yield* circleIds.pipe(inAllHands)).toEqual([ALL_HANDS_TEAM_ID]);

        const allowedCircleIds = yield* loadCircleAudience({
          circleId: FRENS_TEAM_ID,
          orgId: REINTERSECT_ORG_ID,
        });
        const frensCircles = yield* circleIds.pipe(
          Effect.provideService(
            ToolAudience,
            Audience.Circle({
              allowedCircleIds,
              circleId: FRENS_TEAM_ID,
              sourcePostId: testPostId(0),
              sourceReplyId: Option.none(),
            }),
          ),
        );

        expect(frensCircles).toEqual(sortedIds([{ id: ALL_HANDS_TEAM_ID }, { id: FRENS_TEAM_ID }]));
        expect(frensCircles).not.toContain(BRUNO_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "list only conversations from the allowed set and reject a cursor outside it",
    () =>
      Effect.gen(function* () {
        const { conversations } = yield* asBruno(GetConversationsLive({ limit: 50 })).pipe(
          inAllHands,
        );
        const frens = yield* asBruno(GetConversationsLive({ circleIds: [FRENS_TEAM_ID] })).pipe(
          inAllHands,
        );
        const outsideCursor = yield* Effect.flip(
          asBruno(GetConversationsLive({ cursor: testPostId(0) })).pipe(inAllHands),
        );
        const missingCursor = yield* Effect.flip(
          asBruno(GetConversationsLive({ cursor: "missing-conversation" })).pipe(inAllHands),
        );

        expect(conversations).not.toHaveLength(0);
        expect(Array.every(conversations, ({ circle }) => circle.id === ALL_HANDS_TEAM_ID)).toBe(
          true,
        );
        expect(frens.conversations).toHaveLength(0);
        expect(outsideCursor._tag).toBe("InvalidGetConversationsCursorError");
        expect(outsideCursor.message).toBe(missingCursor.message);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "refuse a conversation outside the allowed set exactly like a missing one",
    () =>
      Effect.gen(function* () {
        const allowed = yield* openConversation(ALL_HANDS_DISCUSSION_POST_ID).pipe(inAllHands);
        const outside = yield* refusalShape(testPostId(0)).pipe(inAllHands);
        const missing = yield* refusalShape("missing-conversation").pipe(inAllHands);

        expect(allowed.id).toBe(ALL_HANDS_DISCUSSION_POST_ID);
        expect(outside._tag).toBe("ConversationNotFoundError");
        expect(outside).toEqual(missing);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "refuse bookmarks for a circle outside the allowed set exactly like a missing one",
    () =>
      Effect.gen(function* () {
        const listBookmarks = (circleId: string) =>
          asBruno(ListCircleBookmarksLive({ circleId })).pipe(inAllHands);

        const allowed = yield* listBookmarks(ALL_HANDS_TEAM_ID);
        const outside = yield* Effect.flip(listBookmarks(FRENS_TEAM_ID));
        const missing = yield* Effect.flip(listBookmarks("missing-circle"));

        expect(allowed.circle.id).toBe(ALL_HANDS_TEAM_ID);
        expect(outside._tag).toBe("ToolExecutionFailedError");
        expect(outside).toEqual(missing);
        expect(
          (yield* asBruno(ListCircleBookmarksLive({ circleId: FRENS_TEAM_ID }))).circle.id,
        ).toBe(FRENS_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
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

describe("ReintersectSearch under a circle audience", () => {
  it.effect(
    "keeps circle content outside the allowed set out of queries and results",
    () => {
      const federatedSearch = makeFederatedSearch([
        conversationHit(ALL_HANDS_DISCUSSION_POST_ID),
        conversationHit(testPostId(0)),
      ]);

      return Effect.gen(function* () {
        const asCaller = yield* searchAsBruno(federatedSearch);

        expect(Array.map(asCaller.results, searchResultId)).toEqual([
          ALL_HANDS_DISCUSSION_POST_ID,
          testPostId(0),
        ]);
        expect(filterFor(federatedSearch, "posts")).toContain(FRENS_TEAM_ID);
        expect(filterFor(federatedSearch, "assets")).toContain(
          `ownerMemberId = "${BRUNO_MEMBER_ID}"`,
        );

        const inCircle = yield* searchAsBruno(federatedSearch).pipe(inAllHands);

        expect(Array.map(inCircle.results, searchResultId)).toEqual([ALL_HANDS_DISCUSSION_POST_ID]);
        expect(filterFor(federatedSearch, "posts")).toBe(
          `orgId = "${REINTERSECT_ORG_ID}" AND teamId IN ["${ALL_HANDS_TEAM_ID}"]`,
        );
        expect(filterFor(federatedSearch, "circles")).not.toContain(FRENS_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true })));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "never searches files from agent conversations or member shares",
    () => {
      const federatedSearch = makeFederatedSearch([]);

      return Effect.gen(function* () {
        yield* searchAsBruno(federatedSearch).pipe(inAllHands);

        const circleOnly = `orgId = "${REINTERSECT_ORG_ID}" AND (teamId IN ["${ALL_HANDS_TEAM_ID}"])`;

        expect(filterFor(federatedSearch, "assets")).toBe(circleOnly);
        expect(filterFor(federatedSearch, "assetParts")).toBe(circleOnly);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true })));
    },
    { timeout: 60_000 },
  );
});
