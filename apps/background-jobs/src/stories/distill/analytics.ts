import type { DistillPassReport, DistillStory, GuidanceTally } from "./types.ts";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Cause, Effect, Number, Option } from "effect";
import { storyWriterWords } from "./report.ts";

export interface CaptureStoryDistilledOptions {
  readonly story: DistillStory;
  readonly requestedAt: number;
  readonly guidance: GuidanceTally;
  readonly reports: ReadonlyArray<DistillPassReport>;
}

export const captureStoryDistilled = Effect.fn("stories.distill.captured")(
  function* ({ story, requestedAt, guidance, reports }: CaptureStoryDistilledOptions) {
    const analytics = yield* AnalyticsService;

    const changed =
      guidance.steersDistilled > 0 ||
      Array.some(reports, ({ applied }) => Array.isNonEmptyReadonlyArray(applied.applied));

    yield* Effect.when(
      analytics
        .forAgent({ orgId: story.organizationId, circleId: Option.getOrUndefined(story.circleId) })
        .capture("story_distilled", {
          story_id: story.storyId,
          words_before: storyWriterWords(reports, "before"),
          words_after: storyWriterWords(reports, "after"),
          guidance_added: guidance.added,
          guidance_updated: guidance.updated,
          guidance_retired: guidance.retired,
          eras_folded: Number.sumAll(Array.map(reports, ({ erasFolded }) => erasFolded)),
          citations_removed: Number.sumAll(
            Array.map(reports, ({ citationsRemoved }) => citationsRemoved),
          ),
          cost_usd:
            (guidance.costUsd ?? 0) +
            Number.sumAll(Array.map(reports, ({ costUsd }) => costUsd ?? 0)),
          $insert_id: `story_distilled:${story.storyId}:${requestedAt}`,
        }),
      () => changed,
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story distill", { cause: Cause.pretty(cause) }),
  ),
);
