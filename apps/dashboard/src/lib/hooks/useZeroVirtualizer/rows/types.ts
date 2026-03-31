import type {
  DefaultContext,
  DefaultSchema,
  QueryOrQueryRequest,
} from "@reintersect/database/zero";

export type PermalinkAnchor = Readonly<{
  index: number;
  kind: "permalink";
  id: string;
}>;

export type OtherAnchor<TStartRow> =
  | Readonly<{
      index: number;
      kind: "forward";
      startRow?: TStartRow | undefined;
    }>
  | Readonly<{
      index: number;
      kind: "backward";
      startRow: TStartRow;
    }>;

export type Anchor<TStartRow> = PermalinkAnchor | OtherAnchor<TStartRow>;

export type GetPageQuery<TRow, TStartRow> = (
  limit: number,
  start: TStartRow | null,
  dir: "forward" | "backward",
) => GetQueryReturnType<TRow>;

export type GetSingleQuery<TRow> = (id: string) => GetQueryReturnType<TRow | undefined>;

export type GetQueryReturnType<TReturn> = QueryOrQueryRequest<
  keyof DefaultSchema["tables"] & string,
  // biome-ignore lint/suspicious/noExplicitAny: valid use of ts generic
  any, // input
  // biome-ignore lint/suspicious/noExplicitAny: valid use of ts generic
  any, // output
  DefaultSchema,
  TReturn,
  DefaultContext
>;

export interface UseRowsOptions<TRow, TStartRow> {
  pageSize: number;
  anchor: Anchor<TStartRow>;
  // options?: UseQueryOptions | undefined;
  getPageQuery: GetPageQuery<TRow, TStartRow>;
  getSingleQuery: GetSingleQuery<TRow>;
  toStartRow: (row: TRow) => TStartRow;
}
