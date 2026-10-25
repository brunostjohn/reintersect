import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect } from "effect";
import { maybeSummarizeCall } from "#calls/maybeSummarize";
import { CallScheduling } from "#calls/scheduling";
import { UNLABELED_VOICE_RESOLUTIONS, VOICES_NUDGE_DELAY } from "./constants.ts";

export const scheduleVoicesNudge = Effect.fn("calls.refine.scheduleVoicesNudge")(
  function* (callId: string) {
    const db = yield* PrismaService;
    const scheduling = yield* CallScheduling;

    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: {
        endedAt: true,
        _count: {
          select: {
            participants: {
              where: { kind: "voice", voiceResolution: { in: [...UNLABELED_VOICE_RESOLUTIONS] } },
            },
          },
        },
      },
    });

    if (call === null || call._count.participants === 0) return;

    const nowMs = yield* Clock.currentTimeMillis;
    const endedAtMs = call.endedAt?.getTime() ?? nowMs;

    yield* scheduling.scheduleVoicesNudge({
      callId,
      delayMs: Math.max(0, endedAtMs + Duration.toMillis(VOICES_NUDGE_DELAY) - nowMs),
    });
  },
  (effect, callId) =>
    effect.pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Couldn't schedule the unlabeled voices nudge", {
          callId,
          errorTag: error._tag,
        }),
      ),
    ),
);

export const finishCallSpeakers = Effect.fn("calls.refine.finish")(function* (callId: string) {
  yield* scheduleVoicesNudge(callId);

  return yield* maybeSummarizeCall({ callId });
});
