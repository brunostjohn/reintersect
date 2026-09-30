import { PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";
import { CallNudgeTargetInvalidError } from "#errors/index";
import { RedisClientService } from "#services/redis";
import { CALL_LIVE_NUDGE_TTL, callLiveNudgeKey } from "./liveKeys";
import { requireRow } from "./rows";

export type CallNudgeReason = "topic" | "asked";

export interface CallNudgeBudgetOptions {
  readonly callId: string;
  readonly memberId: string;
}

export const claimNudge = Effect.fn("calls.nudge.claim")(function* (
  options: CallNudgeBudgetOptions,
) {
  const redis = yield* RedisClientService;

  return yield* redis.setIfAbsent(callLiveNudgeKey(options), "1", CALL_LIVE_NUDGE_TTL);
});

export const releaseNudge = Effect.fn("calls.nudge.release")(function* (
  options: CallNudgeBudgetOptions,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(callLiveNudgeKey(options));
});

export interface SpendNudgeOptions<A, E, R> {
  readonly budget: CallNudgeBudgetOptions;
  readonly send: Effect.Effect<A, E, R>;
}

export const spendNudge = <A, E, R>({ budget, send }: SpendNudgeOptions<A, E, R>) =>
  Effect.uninterruptibleMask((restore) =>
    claimNudge(budget).pipe(
      Effect.flatMap((won) =>
        Effect.if(won, {
          onTrue: () =>
            restore(send).pipe(
              Effect.onExit((exit) =>
                Effect.unless(
                  releaseNudge(budget).pipe(
                    Effect.catchTag("RedisError", (error) =>
                      Effect.logWarning("Could not hand back a call nudge", { ...budget, error }),
                    ),
                  ),
                  () => Exit.isSuccess(exit),
                ),
              ),
              Effect.asSome,
            ),
          onFalse: () => Effect.succeedNone,
        }),
      ),
    ),
  );

export const nudgeSpent = Effect.fn("calls.nudge.spent")(function* (
  options: CallNudgeBudgetOptions,
) {
  const redis = yield* RedisClientService;

  return yield* redis.has(callLiveNudgeKey(options));
});

export const isPresentInCall = Effect.fn("calls.nudge.isPresent")(function* ({
  callId,
  memberId,
}: CallNudgeBudgetOptions) {
  const db = yield* PrismaService;

  const participant = yield* db.callParticipant.findFirst({
    where: { callId, memberId, kind: "member", present: true },
    select: { id: true },
  });

  return participant !== null;
});

export interface RequireNudgeTargetOptions extends CallNudgeBudgetOptions {
  readonly organizationId: string;
  readonly teamId: string;
}

export const requireNudgeTarget = Effect.fn("calls.nudge.requireTarget")(function* ({
  callId,
  memberId,
  organizationId,
  teamId,
}: RequireNudgeTargetOptions) {
  const db = yield* PrismaService;

  yield* db.teamMember
    .findFirst({
      where: {
        teamId,
        memberId,
        disabled: false,
        member: { deactivated: false, organizationId },
      },
      select: { memberId: true },
    })
    .pipe(
      requireRow(() => new CallNudgeTargetInvalidError({ callId, memberId, reason: "notMember" })),
    );

  if (yield* isPresentInCall({ callId, memberId })) {
    return yield* new CallNudgeTargetInvalidError({ callId, memberId, reason: "present" });
  }
});
