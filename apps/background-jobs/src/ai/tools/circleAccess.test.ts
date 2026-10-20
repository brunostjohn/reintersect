import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { AnalyticsService, CurrentUser, MeilisearchService } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { ReintersectSearch } from "#services/reintersectSearch/service";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";
import { GetCirclesLive } from "./getCircles";
import { GetConversationsLive } from "./getConversations";
import { ReadConversationLive } from "./readConversationLive";

const BRUNO = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const BRUNO_TOOL_SERVICES = Layer.mergeAll(
  Layer.succeed(CurrentUser, BRUNO),
  MemorySchedulingNoop,
  Layer.succeed(AnalyticsService, { forSubject: () => ({ capture: () => Effect.void }) } as never),
);

const asBruno = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.provide(effect, BRUNO_TOOL_SERVICES);

const circleIds = asBruno(GetCirclesLive()).pipe(
  Effect.map(({ circles }) => circles.map(({ id }) => id)),
);

const frensConversations = asBruno(GetConversationsLive({ circleIds: [FRENS_TEAM_ID] })).pipe(
  Effect.map(({ conversations }) => conversations),
);

const firstFrensPost = asBruno(
  ReadConversationLive({
    conversationId: testPostId(0),
    position: { kind: "latest" },
    limit: 1,
  }),
);

const allHandsConversation = asBruno(
  ReadConversationLive({
    conversationId: ALL_HANDS_DISCUSSION_POST_ID,
    position: { kind: "latest" },
  }),
);

const disableTeamMember = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.update({
      where: { teamId_memberId: { teamId, memberId: BRUNO_MEMBER_ID } },
      data: { disabled: true },
    }),
  );

const deactivateMember = Effect.flatMap(PrismaService, (db) =>
  db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } }),
);

describe("agent tool circle access", () => {
  it.effect(
    "stops serving a circle once the member is removed from it",
    () =>
      Effect.gen(function* () {
        expect(yield* circleIds).toEqual(
          expect.arrayContaining([FRENS_TEAM_ID, ALL_HANDS_TEAM_ID]),
        );
        expect(yield* frensConversations).not.toHaveLength(0);
        expect((yield* firstFrensPost).id).toBe(testPostId(0));

        yield* disableTeamMember(FRENS_TEAM_ID);

        const remainingCircles = yield* circleIds;

        expect(remainingCircles).not.toContain(FRENS_TEAM_ID);
        expect(remainingCircles).toContain(ALL_HANDS_TEAM_ID);
        expect(yield* frensConversations).toHaveLength(0);
        expect((yield* Effect.flip(firstFrensPost))._tag).toBe("ConversationNotFoundError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "stops serving a conversation's replies once the member is removed from its circle",
    () =>
      Effect.gen(function* () {
        expect((yield* allHandsConversation).messages).not.toHaveLength(0);

        yield* disableTeamMember(ALL_HANDS_TEAM_ID);

        expect((yield* Effect.flip(allHandsConversation))._tag).toBe("ConversationNotFoundError");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "stops serving every circle once the member is removed from the workspace",
    () => {
      const federatedSearch = vi.fn(() => Effect.succeed({ hits: [] }));
      const searchPeople = Effect.flatMap(ReintersectSearch, (search) =>
        search.search({ input: { kinds: ["person"], query: "Bruno" }, subject: BRUNO }),
      ).pipe(
        Effect.provide(
          ReintersectSearch.DefaultWithoutDependencies.pipe(
            Layer.provide(Layer.succeed(MeilisearchService, { federatedSearch } as never)),
          ),
        ),
      );

      return Effect.gen(function* () {
        expect(yield* circleIds).not.toHaveLength(0);
        yield* searchPeople;
        expect(federatedSearch).toHaveBeenCalledOnce();

        yield* deactivateMember;

        expect(yield* circleIds).toHaveLength(0);
        expect(yield* frensConversations).toHaveLength(0);
        expect((yield* Effect.flip(allHandsConversation))._tag).toBe("ConversationNotFoundError");
        expect((yield* Effect.flip(firstFrensPost))._tag).toBe("ConversationNotFoundError");
        expect(yield* searchPeople).toEqual({ hasMore: false, results: [] });
        expect(federatedSearch).toHaveBeenCalledOnce();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true })));
    },
    { timeout: 60_000 },
  );
});
