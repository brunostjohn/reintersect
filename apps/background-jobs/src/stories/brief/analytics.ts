import type { StoryBriefTally, StoryBriefTrigger } from "./types.ts";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Cause, Effect } from "effect";

export interface CaptureStoryBriefWrittenOptions {
  readonly organizationId: string;
  readonly trigger: StoryBriefTrigger;
  readonly runKey: string;
  readonly tally: StoryBriefTally;
}

export const captureStoryBriefWritten = Effect.fn("stories.brief.captureWritten")(
  function* ({ organizationId, trigger, runKey, tally }: CaptureStoryBriefWrittenOptions) {
    const analytics = yield* AnalyticsService;

    yield* Effect.when(
      analytics.forAgent({ orgId: organizationId }).capture("story_brief_written", {
        trigger,
        members: tally.members,
        distinct_keys: Array.dedupe(tally.keys).length,
        sentences: tally.sentences,
        cost_usd: tally.costUsd,
        $insert_id: `story_brief_written:${organizationId}:${runKey}`,
      }),
      () => tally.members > 0,
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story brief", { cause: Cause.pretty(cause) }),
  ),
);
