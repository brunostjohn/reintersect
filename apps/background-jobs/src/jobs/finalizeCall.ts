import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Schema } from "effect";
import { callListenerLease } from "#calls/live/lease";
import { maybeSummarizeCall } from "#calls/maybeSummarize";
import { CallScheduling } from "#calls/scheduling";
import { createJob } from "#lib/jobs/index";

export const FINALIZE_CALL_MAX_ATTEMPT = 20;

const FINALIZE_CALL_RETRY_DELAY = Duration.seconds(30);

const FINALIZE_TIMEOUT_END_REASON = "finalize_timeout";

export const FinalizeCall = createJob({
  id: "finalize-call",
  payload: Schema.Struct({ callId: Schema.String, attempt: Schema.Number }),
  run: Effect.fn("FinalizeCallJob.run")(function* ({ callId, attempt }) {
    const db = yield* PrismaService;
    const scheduling = yield* CallScheduling;

    yield* Effect.annotateCurrentSpan({ callId, attempt });

    const call = yield* db.call.findUniqueOrThrow({
      where: { id: callId },
      select: { processingAttempt: true },
    });
    const lease = yield* callListenerLease(callId);
    const listening = yield* lease.isLocked;

    yield* Effect.annotateCurrentSpan("call.listener_active", listening);

    if (listening && attempt < FINALIZE_CALL_MAX_ATTEMPT) {
      return yield* scheduling.scheduleFinalize({
        callId,
        attempt: attempt + 1,
        processingAttempt: call.processingAttempt,
        delayMs: Duration.toMillis(FINALIZE_CALL_RETRY_DELAY),
      });
    }

    yield* Effect.when(
      lease.forceRelease.pipe(
        Effect.zipRight(
          Effect.logWarning("Released a call listener that outlived the call", { callId }),
        ),
      ),
      () => listening,
    );

    const nowMs = yield* Clock.currentTimeMillis;

    yield* db.callListenSession.updateMany({
      where: { callId, endedAt: null },
      data: { endedAt: new Date(nowMs), endReason: FINALIZE_TIMEOUT_END_REASON },
    });
    yield* maybeSummarizeCall({ callId });
  }),
});
