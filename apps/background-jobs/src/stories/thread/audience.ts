import type { ComposingStory, ThreadJudgeUnit } from "./types.ts";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { settleOutgrownStories } from "#stories/regate/audienceMove";
import { storyAudienceOutgrown } from "#stories/regate/outgrown";
import { roomPrivacy } from "#stories/themes/judgeInput";
import { loadStoryPassFacts, storyRowGate } from "#stories/write/passes";
import { audienceCovers } from "#stories/write/scope";

export const settleThreadAudience = Effect.fn("stories.thread.settleAudience")(function* (
  story: ComposingStory,
) {
  const verdicts = yield* storyAudienceOutgrown({
    organizationId: story.organizationId,
    storyIds: [story.id],
    whereStandsCleared: [],
  });
  const { moved } = yield* settleOutgrownStories({
    organizationId: story.organizationId,
    verdicts,
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": story.id,
    "stories.thread.audience_moved": Array.isNonEmptyReadonlyArray(moved),
  });
});

export interface CoveredThreadUnitsOptions {
  readonly story: ComposingStory;
  readonly units: ReadonlyArray<ThreadJudgeUnit>;
}

export const coveredThreadUnits = Effect.fn("stories.thread.coveredUnits")(function* ({
  story,
  units,
}: CoveredThreadUnitsOptions) {
  const { audience, coverage } = yield* loadStoryPassFacts({
    organizationId: story.organizationId,
    storyId: story.id,
  });

  const covered = Array.filter(units, ({ candidate }) =>
    Option.exists(storyRowGate(candidate.gateKey), (gate) => audienceCovers(coverage, gate)),
  );

  yield* Effect.annotateCurrentSpan({
    "story.id": story.id,
    "stories.thread.picked": units.length,
    "stories.thread.audience_covered": covered.length,
  });

  return {
    units: covered,
    privacy: roomPrivacy(
      StoryAudience.$match(audience, {
        Workspace: () => Option.none(),
        Gated: ({ gate }) => Option.some(gate),
      }),
    ),
  };
});
