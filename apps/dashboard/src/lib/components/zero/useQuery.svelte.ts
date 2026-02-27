import type {
  DefaultContext,
  MaterializeOptions,
  PullRow,
  ReadonlyJSONValue,
  Schema,
  Zero,
} from "@reintersect/database/zero";
import { useAuthContext } from "../AuthGuard.svelte";
import { type MaybeGetter, type MaybeQueryGetter, useZeroQueryWithContext } from "./query.svelte";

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
  zeroOverride?: () => Zero<TSchema, undefined, TContext>,
) =>
  useZeroQueryWithContext<TSchema, TTable, TInput, TOutput, TReturn, TContext>(
    query,
    options,
    zeroOverride,
    () => useAuthContext() as TContext,
  );
