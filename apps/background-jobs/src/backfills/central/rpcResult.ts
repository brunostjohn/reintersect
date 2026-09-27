import { Cause, Effect, Option, Schema } from "effect";
import {
  BackfillConflict,
  BackfillInvalidRequest,
  BackfillNotFound,
  BackfillVersionMismatch,
} from "./types";

const OperatorError = Schema.Union(
  BackfillConflict,
  BackfillInvalidRequest,
  BackfillNotFound,
  BackfillVersionMismatch,
);

export const backfillRpcResult = <A, E, R>(operation: Effect.Effect<A, E, R>) =>
  operation.pipe(
    Effect.map((data) => ({ success: true as const, data })),
    Effect.catchAllCause((cause) =>
      Effect.gen(function* () {
        const known = Cause.failureOption(cause).pipe(
          Option.flatMap(Schema.decodeUnknownOption(OperatorError)),
        );
        if (Option.isSome(known))
          return {
            success: false as const,
            error: {
              code: known.value._tag,
              message: known.value.message,
              ...("runId" in known.value ? { runId: known.value.runId } : {}),
            },
          };

        const parseError = Cause.failureOption(cause).pipe(
          Option.exists(Schema.is(Schema.TaggedStruct("ParseError", {}))),
        );
        yield* Effect.logError("Backfill RPC failed", {
          validationFailure: parseError,
          defect: Option.isSome(Cause.dieOption(cause)),
        });
        return {
          success: false as const,
          error: {
            code: parseError ? "BackfillInvalidRequest" : "BackfillUnavailable",
            message: parseError
              ? "Invalid request arguments."
              : "Backfill service unavailable. Check the worker trace.",
          },
        };
      }),
    ),
  );
