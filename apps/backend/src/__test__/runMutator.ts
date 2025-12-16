import { Effect } from "effect";
import { ZeroPgLiteTestService } from "./db";
import {
  DefaultContext,
  DefaultWrappedTransaction,
  MutatorDefinition,
  ReadonlyJSONValue,
} from "@rocicorp/zero";
import { MutatorDefinitionEffect } from "@/zero/mutations/effect/client";
import { assert } from "vitest";
import { Failure } from "effect/Exit";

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
  { args, ctx }: { args: TOutput; ctx: TContext }
) {
  const { db } = yield* ZeroPgLiteTestService;

  yield* Effect.tryPromise({
    try: async () => await db.transaction(async (tx) => await mutator.fn({ args, ctx, tx })),

    catch: (error) => {
      assert(error instanceof Error, "Error is not an instance of Error");
      assert(error.cause, "Error has no cause");

      const causeMaybe = error.cause as unknown;
      assert(
        typeof causeMaybe === "object" &&
          causeMaybe !== null &&
          "_tag" in causeMaybe &&
          causeMaybe._tag === "Failure",
        "Cause is not a Failure - Implement your error's type here for this to work"
      );

      const cause = causeMaybe as Failure<undefined, Errors>;

      assert(
        typeof cause.cause === "object" &&
          cause.cause !== null &&
          "_tag" in cause.cause &&
          cause.cause._tag === "Fail",
        "Cause is not a Failure"
      );

      return cause.cause.error as Errors;
    },
  });
});
