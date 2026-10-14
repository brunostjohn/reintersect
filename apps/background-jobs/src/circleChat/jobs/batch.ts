import type { CirclePass, PassStep } from "./types.ts";
import { Effect } from "effect";
import { runBatchPass } from "#circleChat/place/batch";
import { releaseWindow, runCirclePass } from "./pass.ts";
import { StructuringScheduling } from "./scheduling.ts";
import {
  BATCH_JOB,
  BATCH_WINDOW,
  batchWindowKey,
  circlePassKey,
  jobRequestKey,
} from "./windows.ts";

export const batchRequestKey = (payload: CirclePass) =>
  jobRequestKey(BATCH_JOB, circlePassKey(payload));

export const runBatchJob = Effect.fn("circleChat.jobs.batch")(function* (payload: CirclePass) {
  const scheduling = yield* StructuringScheduling;

  const requestKey = batchRequestKey(payload);

  yield* runCirclePass({
    payload,
    requestKey,
    window: { key: batchWindowKey(payload.teamId), timing: BATCH_WINDOW },
    enqueue: scheduling.batch,
    step: runBatchPass({ teamId: payload.teamId, requestKey }).pipe(
      Effect.map((result): PassStep => ({ _tag: "Done", more: result.remaining })),
    ),
  });
});

export const releaseBatchWindow = Effect.fn("circleChat.jobs.batch.release")(function* (
  payload: CirclePass,
) {
  yield* releaseWindow({
    key: batchWindowKey(payload.teamId),
    deadlineAt: payload.deadlineAt,
  }).pipe(Effect.when(() => payload.more === 0));
});
