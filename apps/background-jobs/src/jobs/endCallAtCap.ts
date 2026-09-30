import { PrismaService } from "@reintersect/database";
import { CALL_CAP_WARNING_MS, markCallEnded } from "@reintersect/effect/calls";
import { LiveKit } from "@reintersect/effect/services";
import { Clock, Effect, Match, Schema } from "effect";
import { CallScheduling } from "#calls/scheduling";
import { createJob } from "#lib/jobs/index";

const CALL_SYSTEM_TOPIC = "call.system";

const CAP_WARNING_MINUTES = CALL_CAP_WARNING_MS / 60_000;

export const EndCallAtCap = createJob({
  id: "end-call-at-cap",
  payload: Schema.Struct({
    callId: Schema.String,
    startedAtMs: Schema.Number,
    phase: Schema.Literal("warn", "end"),
  }),
  run: Effect.fn("EndCallAtCapJob.run")(function* ({ callId, startedAtMs, phase }) {
    const db = yield* PrismaService;
    const liveKit = yield* LiveKit;
    const scheduling = yield* CallScheduling;

    yield* Effect.annotateCurrentSpan({ callId, phase });

    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: { status: true, startedAt: true, roomName: true },
    });
    const stale =
      call === null || call.status !== "live" || call.startedAt?.getTime() !== startedAtMs;

    if (stale) return yield* Effect.logInfo("Skipped a stale call cap", { callId, phase });

    yield* Match.value(phase).pipe(
      Match.when("warn", () =>
        liveKit
          .sendData({
            room: call.roomName,
            topic: CALL_SYSTEM_TOPIC,
            payload: { kind: "capWarning", minutes: CAP_WARNING_MINUTES },
          })
          .pipe(
            Effect.catchTag("LiveKitError", (error) =>
              Effect.logWarning("Could not send the call cap warning", {
                callId,
                code: error.code,
              }),
            ),
            Effect.zipRight(
              scheduling.scheduleCapEnd({
                callId,
                startedAtMs,
                phase: "end",
                delayMs: CALL_CAP_WARNING_MS,
              }),
            ),
          ),
      ),
      Match.when("end", () =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((nowMs) =>
            markCallEnded({ callId, reason: "maxDuration", endedById: null, nowMs }),
          ),
          Effect.asVoid,
        ),
      ),
      Match.exhaustive,
    );
  }),
});
