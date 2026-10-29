import type { Prisma } from "@reintersect/database";
import type { StoryAudienceOutgrownOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option } from "effect";
import { coversGate, filterCovered } from "#stories/access/covers";
import { audienceOf } from "#stories/assign/candidates";
import { storyRowGate } from "#stories/write/passes";
import { inRefChunks } from "./chunks.ts";
import { StoryAudienceVerdict } from "./types.ts";

const STORY_OUTGROWN_CONCURRENCY = 4;

const OUTGROWN_STORY_SELECT = {
  id: true,
  whereStands: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  sources: { where: { state: "active" }, select: { gateKey: true } },
} satisfies Prisma.StorySelect;

type OutgrownStoryRow = Prisma.StoryGetPayload<{ select: typeof OUTGROWN_STORY_SELECT }>;

interface AudienceVerdictOptions {
  readonly organizationId: string;
  readonly story: OutgrownStoryRow;
  readonly whereStandsCleared: HashSet.HashSet<string>;
}

const audienceGateOf = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => Option.none(),
    Gated: ({ gate }) => Option.some(gate),
  });

const audienceVerdict = Effect.fn("stories.regate.audienceVerdict")(function* ({
  organizationId,
  story,
  whereStandsCleared,
}: AudienceVerdictOptions) {
  const found = audienceOf(story);
  const gates = Array.dedupe(
    Array.filterMap(story.sources, ({ gateKey }) => storyRowGate(gateKey)),
  );

  if (Option.isNone(found) || !Array.isNonEmptyReadonlyArray(gates)) {
    return Option.none<StoryAudienceVerdict>();
  }

  const from = found.value;
  const covered = yield* filterCovered({
    organizationId,
    audience: from,
    gates: Array.map(gates, Option.fromNullable),
  });

  if (Array.isNonEmptyReadonlyArray(covered)) return Option.none<StoryAudienceVerdict>();

  const rewrite = StoryAudienceVerdict.Rewrite({
    storyId: story.id,
    whereStandsSet: story.whereStands !== null || HashSet.has(whereStandsCleared, story.id),
  });
  const place = Option.filter(
    Option.fromNullable(Array.headNonEmpty(gates)),
    () => gates.length === 1,
  );

  if (Option.isNone(place)) return Option.some(rewrite);

  const narrower = yield* coversGate({
    organizationId,
    audience: StoryAudience.Gated({ gate: place.value }),
    gate: audienceGateOf(from),
  });
  const held = {
    audienceKind: story.audienceKind,
    audienceTeamId: story.audienceTeamId,
    audiencePairAId: story.audiencePairAId,
    audiencePairBId: story.audiencePairBId,
    audienceAgentConversationId: story.audienceAgentConversationId,
    audienceMemberId: story.audienceMemberId,
  };

  return Option.some(
    narrower
      ? StoryAudienceVerdict.Move({ storyId: story.id, from, held, gate: place.value })
      : rewrite,
  );
});

export const storyAudienceOutgrown = Effect.fn("stories.regate.audienceOutgrown")(function* ({
  organizationId,
  storyIds,
  whereStandsCleared,
}: StoryAudienceOutgrownOptions) {
  const db = yield* PrismaService;

  const cleared = HashSet.fromIterable(whereStandsCleared);
  const stories = yield* inRefChunks(storyIds, (ids) =>
    db.story.findMany({
      where: { id: { in: [...ids] }, organizationId, mergedIntoStoryId: null, dismissedAt: null },
      select: OUTGROWN_STORY_SELECT,
    }),
  );
  const verdicts = yield* Effect.forEach(
    stories,
    (story) => audienceVerdict({ organizationId, story, whereStandsCleared: cleared }),
    { concurrency: STORY_OUTGROWN_CONCURRENCY },
  );
  const outgrown = Array.getSomes(verdicts);

  yield* Effect.annotateCurrentSpan({
    "stories.regate.outgrown_checked": stories.length,
    "stories.regate.outgrown_move": Array.filter(outgrown, StoryAudienceVerdict.$is("Move")).length,
    "stories.regate.outgrown_rewrite": Array.filter(outgrown, StoryAudienceVerdict.$is("Rewrite"))
      .length,
  });

  return outgrown;
});
