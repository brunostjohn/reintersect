import type { StoryReadersAmongOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { memberStoryGate, StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { filterCovered } from "#stories/access/covers";

const READER_CHECK_CONCURRENCY = 4;

const audienceGate = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => Option.none<StoryGate>(),
    Gated: ({ gate }) => Option.some(gate),
  });

export const storyReadersAmong = Effect.fn("stories.edits.readersAmong")(function* ({
  story,
  gate,
  memberIds,
}: StoryReadersAmongOptions) {
  const db = yield* PrismaService;

  const candidates = Array.dedupe(memberIds);

  if (!Array.isNonEmptyReadonlyArray(candidates)) return Array.empty<string>();

  const { organizationId } = story.row;
  const active = yield* db.member.findMany({
    where: { id: { in: candidates }, organizationId, deactivated: false },
    select: { id: true },
  });
  const required = Array.getSomes([audienceGate(story.audience), Option.fromNullable(gate)]);

  if (!Array.isNonEmptyReadonlyArray(required)) return Array.map(active, ({ id }) => id);

  const readable = yield* Effect.forEach(
    active,
    ({ id }) =>
      Effect.map(
        filterCovered({
          organizationId,
          audience: StoryAudience.Gated({ gate: memberStoryGate(id) }),
          gates: Array.map(required, (each) => Option.some(each)),
        }),
        (covered) => Option.liftPredicate(id, () => covered.length === required.length),
      ),
    { concurrency: READER_CHECK_CONCURRENCY },
  );

  return Array.getSomes(readable);
});
