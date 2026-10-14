import type { ReplayDeferred } from "#circleChat/replay/types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { runDeferredAfterCommit, runZeroInPrismaTransaction } from "#zero/effect/prismaTransaction";

const REPLAY_TRANSACTION_TIMEOUT_MS = 60_000;

export const runReplayMutation = Effect.fn("chatReplay.runMutation")(function* <A, E, R>(
  mutation: Effect.Effect<A, E, R>,
  deferred: ReplayDeferred,
) {
  const db = yield* PrismaService;

  const result = yield* db.$transaction(runZeroInPrismaTransaction(mutation), {
    timeout: REPLAY_TRANSACTION_TIMEOUT_MS,
  });

  yield* runDeferredAfterCommit(result.deferred).pipe(Effect.when(() => deferred === "run"));

  return result.value;
});
