import type { StoredToolApproval } from "./store";
import type { ToolApprovalTurn } from "./types";
import { RedisClientService } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Option } from "effect";
import { expireToolApproval, readToolApprovalStatus } from "./store";

const MEMBER_ANSWER_POLL_INTERVAL = Duration.seconds(5);

export type MemberAnswerEndedBy = "timeout" | "turn_stopped";

export interface AwaitMemberAnswerOptions<A, E, R, EE, RE> {
  readonly requestId: string;
  readonly expiresAt: number;
  readonly read: Effect.Effect<Option.Option<A>, E, R>;
  readonly expire: (endedBy: MemberAnswerEndedBy) => Effect.Effect<A, EE, RE>;
}

export const awaitMemberAnswer = Effect.fn("ai.memberAnswer.await")(function* <A, E, R, EE, RE>({
  requestId,
  expiresAt,
  read,
  expire,
}: AwaitMemberAnswerOptions<A, E, R, EE, RE>) {
  const redis = yield* RedisClientService;

  const signal = redis.oneShot(requestId);

  const wake = (remaining: number) =>
    signal.await.pipe(
      Effect.timeoutOption(Duration.min(Duration.millis(remaining), MEMBER_ANSWER_POLL_INTERVAL)),
      Effect.catchAll((cause) =>
        Effect.logWarning("Could not wait for the member's answer signal, so it polls instead", {
          cause,
          requestId,
        }).pipe(Effect.zipRight(Effect.sleep(MEMBER_ANSWER_POLL_INTERVAL))),
      ),
    );

  const settled = Effect.gen(function* () {
    const answer = yield* read;

    if (Option.isSome(answer)) return answer;

    const now = yield* Clock.currentTimeMillis;

    if (now >= expiresAt) return Option.some(yield* expire("timeout"));

    yield* wake(expiresAt - now);

    return Option.none<A>();
  });

  return yield* settled.pipe(
    Effect.repeat({ until: Option.isSome }),
    Effect.map(Option.getOrThrow),
    Effect.onInterrupt(() =>
      expire("turn_stopped").pipe(
        logAndIgnoreFailure({
          label: "Failed to expire a member request after its turn stopped",
          context: { requestId },
        }),
      ),
    ),
  );
});

export interface AwaitToolApprovalOptions {
  readonly turn: ToolApprovalTurn;
  readonly approval: StoredToolApproval;
}

export const awaitToolApprovalDecision = Effect.fn("ai.toolApproval.await")(
  ({ turn, approval }: AwaitToolApprovalOptions) =>
    awaitMemberAnswer({
      requestId: approval.id,
      expiresAt: approval.expiresAt.getTime(),
      read: Effect.map(readToolApprovalStatus(approval.id), (status) =>
        Option.liftPredicate(status, (decided) => decided !== "Pending"),
      ),
      expire: (endedBy) => expireToolApproval({ turn, approval, endedBy }),
    }),
);
