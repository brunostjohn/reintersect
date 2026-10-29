import type { StoryWriteSubject } from "#stories/write/analytics";
import type { StorySweepPhaseMove } from "./types.ts";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Effect, Option } from "effect";

export interface CaptureSweepPhaseChangeOptions {
  readonly subject: StoryWriteSubject;
  readonly move: StorySweepPhaseMove;
}

export const captureSweepPhaseChange = Effect.fn("stories.quiet.phaseChanged")(
  function* ({ subject, move }: CaptureSweepPhaseChangeOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics
      .forAgent({
        orgId: subject.organizationId,
        circleId: Option.getOrUndefined(subject.circleId),
      })
      .capture("story_phase_changed", {
        story_id: subject.storyId,
        from_phase: move.from,
        to_phase: move.to,
        cause: "sweep",
        $insert_id: `story_phase_changed:${move.changeId}`,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story phase change", { cause: Cause.pretty(cause) }),
  ),
);
