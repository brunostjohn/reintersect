import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { favouriteServerMutators } from "#mutations/server/favourite";

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

describe("committed favourite analytics", () => {
  it.effect(
    "captures changed durable outcomes and ignores repeated add/remove",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const id = createId();
        const target = { _tag: "team" as const, teamId: FRENS_TEAM_ID };
        yield* db.memberFavourite.deleteMany({ where: { ownerId: ctx.memberId } });
        yield* runMutator(favouriteServerMutators.add, {
          args: { id, target, position: "a0" },
          ctx,
        });
        yield* runMutator(favouriteServerMutators.add, {
          args: { id, target, position: "a0" },
          ctx,
        });
        expect(yield* db.memberFavourite.count({ where: { id } })).toBe(1);
        yield* runMutator(favouriteServerMutators.remove, { args: { target }, ctx });
        yield* runMutator(favouriteServerMutators.remove, { args: { target }, ctx });
        const captures = yield* posthog.getCapturedEvents;
        expect(captures.map(({ event }) => event)).toEqual(["favorite_added", "favorite_removed"]);
        expect(captures[0]?.properties).toMatchObject({
          target_kind: "team",
          target_id: FRENS_TEAM_ID,
          favorite_count: 1,
        });
        expect(captures[1]?.properties).toHaveProperty("favorite_count", 0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "retains drag and menu origins on committed moves",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const firstId = createId();
        const secondId = createId();
        yield* db.memberFavourite.deleteMany({ where: { ownerId: ctx.memberId } });
        yield* db.memberFavourite.createMany({
          data: [
            { id: firstId, ownerId: ctx.memberId, teamId: FRENS_TEAM_ID, position: "a0" },
            { id: secondId, ownerId: ctx.memberId, personId: AUSTIN_MEMBER_ID, position: "a1" },
          ],
        });
        yield* runMutator(favouriteServerMutators.reorder, {
          args: { id: secondId, position: "Zz", beforeId: null, afterId: firstId, method: "drag" },
          ctx,
        });
        yield* runMutator(favouriteServerMutators.reorder, {
          args: { id: secondId, position: "a2", beforeId: firstId, afterId: null, method: "menu" },
          ctx,
        });
        const captures = yield* posthog.getCapturedEvents;
        expect(captures.map(({ properties }) => properties?.method)).toEqual(["drag", "menu"]);
        expect(
          captures.map(({ properties }) => [properties?.from_index, properties?.to_index]),
        ).toEqual([
          [1, 0],
          [0, 1],
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "preserves the committed favourite when analytics fails",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const id = createId();
        yield* db.memberFavourite.deleteMany({ where: { ownerId: ctx.memberId } });
        yield* posthog.failCaptures;
        yield* runMutator(favouriteServerMutators.add, {
          args: { id, target: { _tag: "team", teamId: FRENS_TEAM_ID }, position: "a0" },
          ctx,
        });
        expect(yield* db.memberFavourite.count({ where: { id } })).toBe(1);
        expect(yield* posthog.getCapturedEvents).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
