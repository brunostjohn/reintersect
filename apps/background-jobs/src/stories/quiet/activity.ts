import type { LockedQuietActivityOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, Order } from "effect";
import { coveredLastActivityAt } from "#stories/write/coveredActivity";

export const lockedQuietActivity = Effect.fn("stories.quiet.lockedActivity")(function* ({
  storyId,
  facts,
}: LockedQuietActivityOptions) {
  const db = yield* PrismaService;

  const row = yield* db.story.findUnique({
    where: { id: storyId },
    select: { lastActivityAt: true },
  });
  const sources = yield* db.storySource.findMany({
    where: { storyId },
    select: {
      gateKey: true,
      state: true,
      lastActivityAt: true,
      createdAt: true,
      stateChangedAt: true,
    },
  });

  const story = Option.getOrElse(Option.fromNullable(row), () => facts.story);
  const coveredAt = coveredLastActivityAt({ coverage: facts.coverage, sources, story });
  const seenGateKeys = HashSet.fromIterable(Array.map(facts.sources, ({ gateKey }) => gateKey));
  const unseenAt = Array.filterMap(sources, ({ state, gateKey, lastActivityAt }) =>
    Option.liftPredicate(
      lastActivityAt,
      () => state === "active" && !HashSet.has(seenGateKeys, gateKey),
    ),
  );

  return {
    coveredAt,
    decidingAt: Array.max(Array.prepend(unseenAt, coveredAt), Order.Date),
  };
});
