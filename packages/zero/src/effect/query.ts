import {
  type DefaultContext,
  type DefaultSchema,
  defineQuery as defineZeroQuery,
  type PullRow,
  type ReadonlyJSONValue,
  type ZeroSchema,
} from "@reintersect/database/zero";
import { Schema } from "effect";

export const defineQuery = <
  TInput extends ReadonlyJSONValue | undefined,
  TOutput extends ReadonlyJSONValue | undefined,
  TContext = DefaultContext,
  TSchema extends ZeroSchema = DefaultSchema,
  TTable extends keyof TSchema["tables"] & string = keyof TSchema["tables"] & string,
  TReturn = PullRow<TTable, TSchema>,
>(
  validator: Schema.Schema<TOutput, TInput>,
  queryFn: Parameters<
    typeof defineZeroQuery<TInput, TOutput, TContext, TSchema, TTable, TReturn>
  >[1],
) =>
  defineZeroQuery<TInput, TOutput, TContext, TSchema, TTable, TReturn>(
    Schema.standardSchemaV1(validator),
    queryFn,
  );
