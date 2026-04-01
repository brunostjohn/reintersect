import type {
  DefaultContext,
  DefaultWrappedTransaction,
  MutatorDefinition,
  ReadonlyJSONValue,
} from "@reintersect/database/zero";
import type { Failure } from "effect/Exit";
import type { MutatorDefinitionEffect } from "@/zero/effect/client";
import { Effect } from "effect";
import { assert } from "vitest";
import { ZeroPgLiteTestService } from "@/__test__/db";

export const runMutator = Effect.fn("runMutator")(function* <
  TContext = DefaultContext,
  TInput extends ReadonlyJSONValue | undefined = undefined,
  TOutput extends ReadonlyJSONValue | undefined = TInput,
  TWrappedTransaction = DefaultWrappedTransaction,
  Success = void,
  Errors = never,
  Requirements = void,
>(
  mutator: MutatorDefinition<TInput, TOutput, TContext, TWrappedTransaction> & {
    effect: MutatorDefinitionEffect<TOutput, TContext, Success, Errors, Requirements>;
  },
  { args, ctx }: { args: TOutput; ctx: TContext },
) {
  const { db } = yield* ZeroPgLiteTestService;
  // biome-ignore lint/suspicious/noExplicitAny: this is a bit hacky, but its to get effect context
  const context = yield* Effect.context<any>();

  yield* Effect.tryPromise({
    catch: (error) => {
      assert(error instanceof Error, "Error is not an instance of Error");
      assert(error.cause, "Error has no cause");

      const causeMaybe = error.cause as unknown;
      assert(
        typeof causeMaybe === "object" &&
          causeMaybe !== null &&
          "_tag" in causeMaybe &&
          causeMaybe._tag === "Failure",
        "Cause is not a Failure - Implement your error's type here for this to work",
      );

      const cause = causeMaybe as Failure<undefined, Errors>;
      const causeFailure =
        typeof cause.cause === "object" &&
        cause.cause !== null &&
        "_tag" in cause.cause &&
        cause.cause._tag === "Fail";
      if (!causeFailure)
        console.log("CAUSE IS NOT A FAILURE, TEST BROKEN", error, JSON.stringify(cause, null, 2));

      assert(
        typeof cause.cause === "object" &&
          cause.cause !== null &&
          "_tag" in cause.cause &&
          cause.cause._tag === "Fail",
        "Cause is not a Failure",
      );

      return cause.cause.error as Errors;
    },
    try: async () =>
      // @ts-expect-error - this is valid even if it doesn't look like it
      await db.transaction(async (tx) => await mutator.fn({ args, ctx, tx }, context)),
  });
});
