import type { StoryWriteSubject } from "#stories/write/analytics";
import type { StorySweepPhaseMove } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { isImportedHistoryStory } from "#stories/provenance";
import { loadStoryPassFacts } from "#stories/write/passes";
import { lockedQuietActivity } from "./activity.ts";
import { STORY_WAKE_PHASE } from "./contract.ts";
import { isQuietActivity, wakesUp } from "./decide.ts";
import { announceSweepPhaseMove, writeSweepPhaseMove } from "./move.ts";

export const wakeQuietStory = Effect.fn("stories.quiet.wake")(function* (
  subject: StoryWriteSubject,
) {
  const db = yield* PrismaService;

  const { organizationId, storyId } = subject;
  const current = yield* db.story.findUnique({
    where: { id: storyId },
    select: { phase: true, phaseChangedAt: true },
  });
  const quiet = Option.filter(Option.fromNullable(current), ({ phase }) => phase === "quiet");

  if (Option.isNone(quiet)) return Option.none<StorySweepPhaseMove>();

  const nowMs = yield* Clock.currentTimeMillis;
  const facts = yield* loadStoryPassFacts({ organizationId, storyId });
  const { coveredAt } = yield* lockedQuietActivity({ storyId, facts });
  const history = yield* isImportedHistoryStory(storyId);
  const woken = Option.filter(
    quiet,
    (status) =>
      wakesUp({ status, coveredActivityAt: coveredAt }) &&
      !(history && isQuietActivity(coveredAt, nowMs)),
  );
  const move = yield* Effect.transposeMapOption(woken, (status) =>
    writeSweepPhaseMove({
      storyId,
      status,
      move: {
        changeId: createId(),
        from: status.phase,
        to: STORY_WAKE_PHASE,
        at: history ? new Date(Math.min(coveredAt.getTime(), nowMs)) : new Date(nowMs),
      },
    }),
  ).pipe(Effect.map(Option.flatten));

  yield* Effect.transposeMapOption(
    Option.filter(move, () => !history),
    (moved) => announceSweepPhaseMove(subject, moved),
  );
  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.quiet.woken": Option.isSome(move),
  });

  return move;
});
