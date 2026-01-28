import type {
  ReadonlyJSONValue,
  PullRow,
  Zero,
  Schema,
  MaterializeOptions,
  DefaultContext,
} from "@rocicorp/zero";
import { useZeroQueryWithContext, type MaybeGetter, type MaybeQueryGetter } from "./query.svelte";
import { useAuthContext } from "../AuthGuard.svelte";

export const useZeroQuery = <
  TSchema extends Schema,
  TTable extends keyof TSchema["tables"] & string,
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TReturn = PullRow<TTable, TSchema>,
  TContext = DefaultContext,
>(
  query: MaybeQueryGetter<TTable, TInput, TOutput, TSchema, TReturn, TContext>,
  options?: MaybeGetter<MaterializeOptions>,
  zeroOverride?: () => Zero<TSchema, undefined, TContext>
) => {
  return useZeroQueryWithContext<TSchema, TTable, TInput, TOutput, TReturn, TContext>(
    query,
    options,
    zeroOverride,
    () => useAuthContext() as TContext
  );
};
