import type {
  DefaultContext,
  DefaultSchema,
  QueryOrQueryRequest,
  TTL,
} from "@reintersect/database/zero";
import type {} from "@reintersect/zero";
import type {
  GetPageQuery as CoreGetPageQuery,
  GetSingleQuery as CoreGetSingleQuery,
  QueryResult as CoreQueryResult,
  VirtualizerBindingOptions as CoreVirtualizerBindingOptions,
} from "@reintersect/zero-virtual/core";

export interface QueryOptions {
  enabled?: boolean | undefined;
  ttl?: TTL | undefined;
}

export type GetQueryReturnType<TReturn> = QueryOrQueryRequest<
  keyof DefaultSchema["tables"] & string,
  // biome-ignore lint/suspicious/noExplicitAny: opaque query input generic
  any,
  // biome-ignore lint/suspicious/noExplicitAny: opaque query output generic
  any,
  DefaultSchema,
  TReturn,
  DefaultContext
>;

export type QueryResult<TReturn> = CoreQueryResult<GetQueryReturnType<TReturn>, QueryOptions>;

export type GetPageQuery<TRow, TStartRow> = CoreGetPageQuery<
  GetQueryReturnType<TRow>,
  QueryOptions,
  TStartRow
>;

export type GetCursorPageQuery<TStartRow> = CoreGetPageQuery<
  // biome-ignore lint/suspicious/noExplicitAny: cursor rows are an opaque key/sort subset of the row type
  GetQueryReturnType<any>,
  QueryOptions,
  TStartRow
>;

export type GetSingleQuery<TRow> = CoreGetSingleQuery<
  GetQueryReturnType<TRow | undefined>,
  QueryOptions
>;

export type VirtualizerBindingOptions<TListContextParams, TRow, TStartRow> =
  CoreVirtualizerBindingOptions<
    TListContextParams,
    TRow,
    TStartRow,
    GetQueryReturnType<TRow>,
    QueryOptions,
    GetQueryReturnType<TRow | undefined>,
    QueryOptions
  > & {
    getCursorPageQuery?: GetCursorPageQuery<TStartRow> | undefined;
  };
