import type { Call } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import {
  AnalyticsService,
  type DmCallDurationBucket,
  type DmCallRingOutcome,
} from "#services/analytics/index";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";
import { loadMemberSubject } from "./analytics";
import { lockCallForUpdate } from "./rows";
import { dmPartnerOf } from "./scope";

const SECONDS_PER_MINUTE = 60;

const DURATION_BUCKETS: ReadonlyArray<readonly [number, DmCallDurationBucket]> = [
  [SECONDS_PER_MINUTE, "under_1m"],
  [5 * SECONDS_PER_MINUTE, "1m_to_5m"],
  [15 * SECONDS_PER_MINUTE, "5m_to_15m"],
  [30 * SECONDS_PER_MINUTE, "15m_to_30m"],
  [60 * SECONDS_PER_MINUTE, "30m_to_60m"],
];

export const dmCallDurationBucket = (seconds: number) =>
  pipe(
    DURATION_BUCKETS,
    Array.findFirst(([limit]) => seconds < limit),
    Option.match({
      onNone: (): DmCallDurationBucket => "over_60m",
      onSome: ([, bucket]) => bucket,
    }),
  );

export const dmCallCalleeOf = (call: Pick<Call, "createdById" | "dmMemberAId" | "dmMemberBId">) =>
  dmPartnerOf({ call, memberId: call.createdById });

export interface ClaimDmRingOutcomeOptions {
  readonly callId: string;
  readonly outcome: DmCallRingOutcome;
  readonly nowMs: number;
}

export const claimDmRingOutcome = Effect.fn("calls.claimDmRingOutcome")(function* ({
  callId,
  outcome,
  nowMs,
}: ClaimDmRingOutcomeOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.ring_outcome": outcome });

  const claimed = yield* db.$transaction(
    Effect.gen(function* () {
      const locked = yield* lockCallForUpdate(callId);
      const callee = dmCallCalleeOf(locked);

      if (Option.isNone(callee) || locked.ringOutcome !== null) return Option.none();

      yield* db.call.update({ where: { id: callId }, data: { ringOutcome: outcome } });

      return Option.some({ call: locked, calleeId: callee.value });
    }),
  );

  const rung = Option.filter(claimed, ({ call }) => call.scheduledFor === null);

  yield* Effect.transposeMapOption(rung, ({ call, calleeId }) =>
    loadMemberSubject({ memberId: calleeId, circleId: null }).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.void,
          onSome: (subject) =>
            analytics.forSubject(subject).capture("dm_call_ring_outcome", {
              call_id: callId,
              outcome,
              ring_seconds: Math.max(0, Math.round((nowMs - call.createdAt.getTime()) / 1000)),
            }),
        }),
      ),
    ),
  );

  return Option.isSome(claimed);
});

export interface CaptureDmCallEndedOptions {
  readonly call: Pick<Call, "id" | "createdById" | "durationSeconds">;
  readonly endedById: string | null;
}

export const captureDmCallEnded = Effect.fn("calls.captureDmCallEnded")(
  function* ({ call, endedById }: CaptureDmCallEndedOptions) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const offRecordPeriods = yield* db.callOffRecordPeriod.count({ where: { callId: call.id } });
    const subject = yield* loadMemberSubject({
      memberId: endedById ?? call.createdById,
      circleId: null,
    });

    yield* Option.match(subject, {
      onNone: () => Effect.void,
      onSome: (resolved) =>
        analytics.forSubject(resolved).capture("dm_call_ended", {
          call_id: call.id,
          duration_bucket: dmCallDurationBucket(call.durationSeconds ?? 0),
          off_record: offRecordPeriods > 0,
        }),
    });
  },
  logAndIgnoreFailure({ label: "Capturing a DM call end failed" }),
);
