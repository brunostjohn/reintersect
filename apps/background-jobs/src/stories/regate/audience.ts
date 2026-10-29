import type { StoryGate } from "@reintersect/effect/schema";
import type { CoveredStoriesOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option } from "effect";
import { filterCovered } from "#stories/access/covers";
import { audienceOf } from "#stories/assign/candidates";
import { inRefChunks } from "./chunks.ts";

const audienceKeyOf = (audience: StoryAudience) =>
  StoryAudience.$match(audience, { Workspace: () => "workspace", Gated: ({ gate }) => gate });

const pairKey = (left: string, right: string) => `${left}\u0000${right}`;

export const storyTargetKey = (storyId: string, target: StoryGate) => pairKey(storyId, target);

export const coveredStories = Effect.fn("stories.regate.coveredStories")(function* ({
  organizationId,
  storyIds,
  targets,
}: CoveredStoriesOptions) {
  const db = yield* PrismaService;

  if (!(Array.isNonEmptyReadonlyArray(storyIds) && Array.isNonEmptyReadonlyArray(targets))) {
    return HashSet.empty<string>();
  }

  const stories = yield* inRefChunks(storyIds, (ids) =>
    db.story.findMany({
      where: { id: { in: [...ids] }, organizationId },
      select: {
        id: true,
        audienceKind: true,
        audienceTeamId: true,
        audiencePairAId: true,
        audiencePairBId: true,
        audienceAgentConversationId: true,
        audienceMemberId: true,
      },
    }),
  );
  const audiences = Array.filterMap(stories, (story) =>
    Option.map(audienceOf(story), (audience) => ({
      storyId: story.id,
      audience,
      audienceKey: audienceKeyOf(audience),
    })),
  );
  const distinct = Array.dedupeWith(
    audiences,
    (left, right) => left.audienceKey === right.audienceKey,
  );
  const gates = Array.map(Array.dedupe(targets), (target) => Option.some(target));

  const covering = yield* Effect.forEach(distinct, ({ audience, audienceKey }) =>
    Effect.map(filterCovered({ organizationId, audience, gates }), (covered) =>
      Array.map(Array.getSomes(covered), (target) => pairKey(audienceKey, target)),
    ),
  );

  const coveredPairs = HashSet.fromIterable(Array.flatten(covering));

  return HashSet.fromIterable(
    Array.flatMap(audiences, ({ storyId, audienceKey }) =>
      Array.filterMap(targets, (target) =>
        Option.liftPredicate(storyTargetKey(storyId, target), () =>
          HashSet.has(coveredPairs, pairKey(audienceKey, target)),
        ),
      ),
    ),
  );
});
