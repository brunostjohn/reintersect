import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect } from "effect";
import { callListenerLease } from "#calls/live/lease";
import { voiceIdentityAvailable } from "#calls/live/meetingVoices";
import { discardRoomBuffer, hasRoomBuffer } from "#calls/refine/buffer";
import { finishCallSpeakers } from "#calls/refine/finish";
import { CallScheduling } from "#calls/scheduling";
import { FinalizeCallDefinition } from "#jobDefinitions/finalizeCall";
import { implementJob } from "#lib/jobs/index";

export const FINALIZE_CALL_MAX_ATTEMPT = 20;

const FINALIZE_CALL_RETRY_DELAY = Duration.seconds(30);

const FINALIZE_TIMEOUT_END_REASON = "finalize_timeout";

export const FinalizeCall = implementJob(FinalizeCallDefinition, {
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

    const buffered = yield* hasRoomBuffer(callId);
    const refine = buffered && (yield* voiceIdentityAvailable);

    yield* Effect.annotateCurrentSpan("call.refine_speakers", refine);

    if (refine) {
      return yield* scheduling.scheduleRefineSpeakers({
        callId,
        processingAttempt: call.processingAttempt,
      });
    }

    yield* discardRoomBuffer(callId).pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Couldn't delete a room buffer the speaker pass skipped", {
          callId,
          errorTag: error._tag,
        }),
      ),
      Effect.when(() => buffered),
    );
    yield* finishCallSpeakers(callId);
  }),
});
