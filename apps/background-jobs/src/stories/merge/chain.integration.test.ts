import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { MERGE_CHAIN_HOPS, resolveMergeChain } from "./chain.ts";
import { pointMergeAt } from "./testFixtures.ts";

const seedStories = (count: number) =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.forEach(Array.range(1, count), (index) =>
      Effect.map(
        db.story.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            audienceKind: "workspace",
            title: `Chained story ${index}`,
            createdByKind: "agent",
          },
          select: { id: true },
        }),
        ({ id }) => id,
      ),
    ),
  );

const linkChain = (ids: ReadonlyArray<string>) =>
  Effect.forEach(Array.zip(ids, Array.drop(ids, 1)), ([from, to]) => pointMergeAt(from, to), {
    discard: true,
  });

const resolve = (storyId: string, intoStoryId: string) =>
  resolveMergeChain({ organizationId: REINTERSECT_ORG_ID, storyId, intoStoryId });

describe("resolveMergeChain", () => {
  it.effect(
    "follows a merged target to the live end of its chain within five hops",
    () =>
      Effect.gen(function* () {
        const [source = "", ...targets] = yield* seedStories(MERGE_CHAIN_HOPS + 2);

        yield* linkChain(targets);

        const live = yield* resolve(source, targets[MERGE_CHAIN_HOPS] ?? "");
        const followed = yield* resolve(source, targets[0] ?? "");

        expect(live).toStrictEqual(Option.some([targets[MERGE_CHAIN_HOPS]]));
        expect(followed).toStrictEqual(Option.some(targets));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gives up on a chain longer than five hops",
    () =>
      Effect.gen(function* () {
        const [source = "", ...targets] = yield* seedStories(MERGE_CHAIN_HOPS + 3);

        yield* linkChain(targets);

        expect(yield* resolve(source, targets[0] ?? "")).toStrictEqual(Option.none());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "gives up on a cycle, a chain back to the source and a target that isn't there",
    () =>
      Effect.gen(function* () {
        const [source = "", first = "", second = "", third = ""] = yield* seedStories(4);

        yield* linkChain([first, second, first]);
        yield* pointMergeAt(third, source);

        expect(yield* resolve(source, first)).toStrictEqual(Option.none());
        expect(yield* resolve(source, third)).toStrictEqual(Option.none());
        expect(yield* resolve(source, "story-that-isnt-there")).toStrictEqual(Option.none());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
