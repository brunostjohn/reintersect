import { Effect, Schedule } from "effect";

const TRANSACTION_CONFLICT_RETRIES = 3;

const TRANSACTION_CONFLICT_SCHEDULE = Schedule.exponential("50 millis").pipe(
  Schedule.jittered,
  Schedule.compose(Schedule.recurs(TRANSACTION_CONFLICT_RETRIES)),
);

export const retryOnTransactionConflict = <A, E extends { readonly _tag: string }, R>(
  effect: Effect.Effect<A, E, R>,
) =>
  Effect.retry(effect, {
    schedule: TRANSACTION_CONFLICT_SCHEDULE,
    while: (error: E) => error._tag === "PrismaTransactionConflictError",
  });
