import type { NudgeDecision } from "./nudgeGate";
import { spendNudge } from "@reintersect/effect/calls";
import { Effect, Option } from "effect";
import { CallScheduling } from "#calls/scheduling";

export interface SendNudgeOptions {
  readonly callId: string;
  readonly nudge: NudgeDecision;
}

const sendNudge = Effect.fn("calls.live.nudge.send")(
  function* ({ callId, nudge }: SendNudgeOptions) {
    const scheduling = yield* CallScheduling;

    const sent = yield* spendNudge({
      budget: { callId, memberId: nudge.memberId },
      send: scheduling.scheduleNudge({
        callId,
        memberId: nudge.memberId,
        reason: nudge.reason,
        entity: nudge.entity,
        quote: nudge.quote,
        askedByMemberId: null,
        whileAway: nudge.away,
      }),
    });

    return Option.isSome(sent);
  },
  (effect, { callId, nudge }) =>
    effect.pipe(
      Effect.catchTags({
        AddNotificationError: () =>
          Effect.logWarning("Could not schedule a call nudge", {
            callId,
            memberId: nudge.memberId,
          }).pipe(Effect.as(false)),
        RedisError: (error) =>
          Effect.logWarning("Could not claim a call nudge", {
            callId,
            memberId: nudge.memberId,
            error,
          }).pipe(Effect.as(false)),
      }),
    ),
);

export interface SendNudgesOptions {
  readonly callId: string;
  readonly nudges: ReadonlyArray<NudgeDecision>;
}

export const sendNudges = Effect.fn("calls.live.nudge.sendAll")(function* ({
  callId,
  nudges,
}: SendNudgesOptions) {
  return yield* Effect.filter(nudges, (nudge) => sendNudge({ callId, nudge }), {
    concurrency: "unbounded",
  });
});
