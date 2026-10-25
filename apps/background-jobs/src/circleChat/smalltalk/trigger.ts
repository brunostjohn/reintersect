import type { SmalltalkResult } from "./run.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { SWEEP_SCHEDULE_CONCURRENCY, utcDay } from "#circleChat/periodicJobs";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";
import { openCircles } from "#circleChat/place/circle";
import { completeQuietWindow, isQuietWindowDue, readQuietWindow } from "#lib/jobs/quietWindow";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { runSmalltalkMemory } from "./run.ts";
import { SMALLTALK_MEMORY_TIMING, smalltalkWindowKey } from "./window.ts";

export const SMALLTALK_SWEEP_LOOKBACK = Duration.hours(26);

export type SmalltalkTrigger = "window" | "sweep" | "more";

interface FollowUpOptions {
  readonly teamId: string;
  readonly result: SmalltalkResult;
  readonly nowMs: number;
}

const followUp = Effect.fn("circleChat.smalltalk.followUp")(function* ({
  teamId,
  result,
  nowMs,
}: FollowUpOptions) {
  const scheduling = yield* CircleChatPeriodicScheduling;

  const next =
    result._tag === "Skipped"
      ? Option.liftPredicate(`busy-${nowMs}`, () => result.reason === "busy")
      : Option.filter(result.throughEntryId, () => result.more);

  yield* Effect.transposeMapOption(next, (key) =>
    scheduling.smalltalkRun({ teamId, trigger: "more", key }),
  );
});

export interface RunSmalltalkTriggerOptions {
  readonly teamId: string;
  readonly trigger: SmalltalkTrigger;
}

export const runSmalltalkTrigger = Effect.fn("circleChat.smalltalk.trigger")(function* ({
  teamId,
  trigger,
}: RunSmalltalkTriggerOptions) {
  const scheduling = yield* CircleChatPeriodicScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const key = smalltalkWindowKey(teamId);
  const window = yield* Effect.if(trigger === "window", {
    onTrue: () => readQuietWindow(key),
    onFalse: () => Effect.succeedNone,
  });

  if (trigger === "window" && !Option.exists(window, (open) => isQuietWindowDue(open, nowMs))) {
    return;
  }

  const result = yield* runSmalltalkMemory(teamId);

  yield* followUp({ teamId, result, nowMs });
  yield* Effect.transposeMapOption(window, (due) =>
    completeQuietWindow({
      key,
      timing: SMALLTALK_MEMORY_TIMING,
      digestedThroughId: due.throughActivityId,
    }).pipe(
      Effect.flatMap((next) =>
        Effect.transposeMapOption(next, (pending) =>
          scheduling.smalltalkWindow({ teamId, window: pending, nowMs }),
        ),
      ),
    ),
  );
});

export const sweepSmalltalkMemory = Effect.gen(function* () {
  const db = yield* PrismaService;
  const scheduling = yield* CircleChatPeriodicScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      postId: null,
      createdAt: { gte: new Date(nowMs - Duration.toMillis(SMALLTALK_SWEEP_LOOKBACK)) },
      team: { kind: "chat" },
    },
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const circles = yield* openCircles(
    Array.filterMap(rows, ({ teamId }) => Option.fromNullable(teamId)),
    { work: "local" },
  );

  yield* Effect.forEach(
    circles,
    ({ teamId }) => scheduling.smalltalkRun({ teamId, trigger: "sweep", key: utcDay(nowMs) }),
    { concurrency: SWEEP_SCHEDULE_CONCURRENCY, discard: true },
  );
});
