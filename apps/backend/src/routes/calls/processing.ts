import type { Paid } from "#middleware/index";
import { HttpApiError } from "@effect/platform";
import { CallScheduling, invalidateSharedPublicRecap } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { loadCallForMember } from "@reintersect/effect/calls";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Array, Effect, Option } from "effect";
import { CallProcessingNotRetryableError } from "./errors";

export interface RetryCallProcessingOptions {
  readonly callId: string;
  readonly auth: Pick<Paid, "member" | "org">;
}

export const retryCallProcessing = Effect.fn("calls.retryCallProcessing")(function* ({
  callId,
  auth,
}: RetryCallProcessingOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* CallScheduling;

  const { call } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });

  yield* Effect.transposeMapOption(Option.fromNullable(call.teamId), assertCircleWritableViaPrisma);

  const retried = yield* db.call.updateManyAndReturn({
    where: { id: callId, processingStatus: "failed" },
    data: {
      processingStatus: "transcribing",
      processingFailure: null,
      processingAttempt: { increment: 1 },
    },
    select: { processingAttempt: true },
  });
  const { processingAttempt } = yield* Option.match(Array.head(retried), {
    onNone: () => Effect.fail(new CallProcessingNotRetryableError({ callId })),
    onSome: Effect.succeed,
  });
  const restoreFailed = db.call
    .updateMany({
      where: { id: callId, processingStatus: "transcribing" },
      data: { processingStatus: "failed" },
    })
    .pipe(
      Effect.zipRight(invalidateSharedPublicRecap(callId)),
      Effect.zipRight(Effect.fail(new HttpApiError.ServiceUnavailable())),
    );

  yield* Effect.annotateCurrentSpan({
    "call.id": callId,
    "call.processing_attempt": processingAttempt,
  });
  yield* invalidateSharedPublicRecap(callId);
  yield* scheduling.scheduleFinalize({ callId, attempt: 0, processingAttempt, delayMs: 0 }).pipe(
    Effect.catchTags({
      AddJobError: () => restoreFailed,
      GetQueueError: () => restoreFailed,
    }),
  );

  return {};
});
