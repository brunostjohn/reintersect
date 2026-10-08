import type {
  DefaultContext,
  DefaultSchema,
  QueryOrQueryRequest,
} from "@reintersect/database/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { useState } from "react";
import { useZeroConnection } from "@/hooks/useZeroConnection";

export type GetQueryReturnType<TReturn> = QueryOrQueryRequest<
  keyof DefaultSchema["tables"] & string,
  // biome-ignore lint/suspicious/noExplicitAny: valid use of ts generic
  any,
  // biome-ignore lint/suspicious/noExplicitAny: valid use of ts generic
  any,
  DefaultSchema,
  TReturn,
  DefaultContext
>;

interface GrowPaginationOptions<TReturn> {
  basePageSize?: number | undefined;
  pageSize: number;
  query: (limit: number) => GetQueryReturnType<TReturn> | false;
}

export const useGrowPagination = <TReturn>({
  basePageSize,
  pageSize,
  query,
}: GrowPaginationOptions<TReturn>) => {
  const [limit, setLimit] = useState(basePageSize ?? pageSize);
  const [growing, setGrowing] = useState(false);
  const { online, offline } = useZeroConnection();
  const [rows, details] = useQuery(query(limit));

  const rowCount = (rows as readonly unknown[] | undefined)?.length ?? 0;
  const exhausted = details?.type === "complete" && rowCount < limit;

  if (growing && (details?.type === "complete" || offline)) {
    setGrowing(false);
  }

  const requestMore = () => {
    if (growing || exhausted || rowCount < limit) return;
    setLimit(limit + pageSize);
    if (online) setGrowing(true);
  };

  return { details, exhausted, growing, offline, online, requestMore, rows };
};
