import type {
  DefaultContext,
  DefaultWrappedTransaction,
  ReadonlyJSONValue,
} from "@reintersect/database/zero";
import type { RunServerMutatorOptions, ServerZeroMutator } from "@reintersect/zero/server";
import { ServerZero } from "@reintersect/zero/server";
import { Effect } from "effect";

export const runMutator = Effect.fn("runMutator")(function* <
  Context = DefaultContext,
  Input extends ReadonlyJSONValue | undefined = undefined,
  Output extends ReadonlyJSONValue | undefined = Input,
  WrappedTransaction = DefaultWrappedTransaction,
  Success = void,
  Error = never,
  Requirements = void,
>(
  mutator: ServerZeroMutator<
    Context,
    Input,
    Output,
    WrappedTransaction,
    Success,
    Error,
    Requirements
  >,
  options: RunServerMutatorOptions<Output, Context>,
) {
  const zero = yield* ServerZero;

  return yield* zero.runMutator(mutator, options);
});
