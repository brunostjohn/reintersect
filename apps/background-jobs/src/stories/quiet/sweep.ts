import { createId } from "@paralleldrive/cuid2";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Either, Option } from "effect";
import { isImportedHistoryStory } from "#stories/provenance";
import { loadStoryPassFacts } from "#stories/write/passes";
import { lockedQuietActivity } from "./activity.ts";
import { STORY_OPEN_PHASES, STORY_QUIET_SWEEP_LIMIT } from "./contract.ts";
import { goesQuiet, quietSince, storyQuietCutoff } from "./decide.ts";
import { StoryQuietSweepFailedError } from "./errors.ts";
import { announceSweepPhaseMove, writeSweepPhaseMove } from "./move.ts";

const QUIET_CANDIDATE_SELECT = {
  id: true,
  organizationId: true,
  audienceKind: true,
  audienceTeamId: true,
} satisfies Prisma.StorySelect;

type QuietCandidate = Prisma.StoryGetPayload<{ select: typeof QUIET_CANDIDATE_SELECT }>;

interface QuietStoryOptions {
  readonly story: QuietCandidate;
  readonly nowMs: number;
}

const quietStory = Effect.fn("stories.quiet.story")(
  function* ({ story, nowMs }: QuietStoryOptions) {
    const db = yield* PrismaService;

    const facts = yield* loadStoryPassFacts({
      organizationId: story.organizationId,
      storyId: story.id,
    });
    const status = yield* db.story.findUnique({
      where: { id: story.id },
      select: { phase: true, phaseChangedAt: true },
    });
    const activity = yield* lockedQuietActivity({ storyId: story.id, facts });

    yield* db.story.updateMany({
      where: { id: story.id, lastActivityAt: { lt: activity.coveredAt } },
      data: { lastActivityAt: activity.coveredAt },
    });

    const quiet = Option.filter(Option.fromNullable(status), (current) =>
      goesQuiet({ status: current, coveredActivityAt: activity.decidingAt, nowMs }),
    );
    const history = yield* Effect.if(Option.isSome(quiet), {
      onTrue: () => isImportedHistoryStory(story.id),
      onFalse: () => Effect.succeed(false),
    });
    const move = yield* Effect.transposeMapOption(quiet, (current) =>
      writeSweepPhaseMove({
        storyId: story.id,
        status: current,
        move: {
          changeId: createId(),
          from: current.phase,
          to: "quiet",
          at: history
            ? quietSince({
                phaseChangedAt: current.phaseChangedAt,
                activityAt: activity.decidingAt,
                nowMs,
              })
            : new Date(nowMs),
        },
      }),
    ).pipe(Effect.map(Option.flatten));

    yield* Effect.transposeMapOption(
      Option.filter(move, () => !history),
      (moved) =>
        announceSweepPhaseMove(
          {
            organizationId: story.organizationId,
            storyId: story.id,
            circleId: Option.filter(
              Option.fromNullable(story.audienceTeamId),
              () => story.audienceKind === "circle",
            ),
          },
          moved,
        ),
    );

    return Option.isSome(move);
  },
  Effect.catchTag("StoryPassStoryNotFoundError", () => Effect.succeed(false)),
);

export const sweepQuietStories = Effect.gen(function* () {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const cutoff = storyQuietCutoff(nowMs);
  const candidates = yield* db.story.findMany({
    where: {
      dismissedAt: null,
      archivedAt: null,
      mergedIntoStoryId: null,
      phase: { in: [...STORY_OPEN_PHASES] },
      phaseChangedAt: { lte: cutoff },
      lastActivityAt: { lte: cutoff },
    },
    orderBy: [{ lastActivityAt: "asc" }, { id: "asc" }],
    take: STORY_QUIET_SWEEP_LIMIT,
    select: QUIET_CANDIDATE_SELECT,
  });
  const outcomes = yield* Effect.forEach(candidates, (story) =>
    quietStory({ story, nowMs }).pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logError("Couldn't check a story for Quiet; the sweep moved on", {
          storyId: story.id,
          cause,
        }),
      ),
      Effect.either,
      Effect.map((outcome) => ({ storyId: story.id, outcome })),
    ),
  );
  const failed = Array.filterMap(outcomes, ({ storyId, outcome }) =>
    Option.liftPredicate(storyId, () => Either.isLeft(outcome)),
  );

  yield* Effect.annotateCurrentSpan({
    "stories.quiet.candidates": candidates.length,
    "stories.quiet.quieted": Array.filter(outcomes, ({ outcome }) =>
      Either.getOrElse(outcome, () => false),
    ).length,
    "stories.quiet.failed": failed.length,
  });

  if (Array.isNonEmptyReadonlyArray(failed)) {
    return yield* new StoryQuietSweepFailedError({ storyIds: failed });
  }
}).pipe(Effect.withSpan("stories.quiet.sweep"));
