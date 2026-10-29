import type { StoryWriteSubject } from "#stories/write/analytics";
import type { StoryQuietStatus, StorySweepPhaseMove } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { STORY_PHASE_RANK } from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { captureSweepPhaseChange } from "./analytics.ts";

export interface WriteSweepPhaseMoveOptions {
  readonly storyId: string;
  readonly status: StoryQuietStatus;
  readonly move: StorySweepPhaseMove;
}

export const writeSweepPhaseMove = Effect.fn("stories.quiet.writeMove")(function* ({
  storyId,
  status,
  move,
}: WriteSweepPhaseMoveOptions) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const moved = yield* db.story.updateMany({
        where: { id: storyId, phase: status.phase, phaseChangedAt: status.phaseChangedAt },
        data: {
          phase: move.to,
          phaseRank: STORY_PHASE_RANK[move.to],
          phaseSource: "machine",
          phaseChangedAt: move.at,
          waitingOnMemberIds: [],
          waitingOnPersonIds: [],
          waitingOnProbablePersonIds: [],
          waitingOnLabel: null,
        },
      });

      if (moved.count === 0) return Option.none<StorySweepPhaseMove>();

      yield* db.storyPhaseChange.create({
        data: {
          id: move.changeId,
          storyId,
          phase: move.to,
          fromPhase: move.from,
          source: "machine",
          memberId: null,
          why: null,
          at: move.at,
        },
      });

      return Option.some(move);
    }),
  );
});

export const announceSweepPhaseMove = Effect.fn("stories.quiet.announceMove")(function* (
  subject: StoryWriteSubject,
  move: StorySweepPhaseMove,
) {
  const scheduling = yield* StoryScheduling;

  const skipped = ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't ask for a story brief after a phase change", {
      storyId: subject.storyId,
      error: _tag,
    });

  yield* captureSweepPhaseChange({ subject, move });
  yield* scheduling
    .requestBrief({ organizationId: subject.organizationId })
    .pipe(Effect.catchTags({ RedisError: skipped, AddJobError: skipped, GetQueueError: skipped }));
});
