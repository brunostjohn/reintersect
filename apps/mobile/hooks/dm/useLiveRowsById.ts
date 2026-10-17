import type { GetQueryReturnType } from "@/hooks/useGrowPagination";
import { useZero } from "@reintersect/database/zero/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CHAT_QUERY_TTL } from "@/hooks/chat/useChatWindow";

const ID_SEPARATOR = "\u0000";

export interface LiveRow<TRow> {
  readonly row: TRow | undefined;
  readonly settled: boolean;
}

export interface LiveRowsOptions<TRow> {
  readonly ids: ReadonlyArray<string>;
  readonly query: (id: string) => GetQueryReturnType<TRow | undefined>;
}

export const useLiveRowsById = <TRow>({ ids, query }: LiveRowsOptions<TRow>) => {
  const zero = useZero();
  const latestQuery = useRef(query);
  const [rows, setRows] = useState<ReadonlyMap<string, LiveRow<TRow>>>(() => new Map());
  const idsKey = [...new Set(ids)].sort().join(ID_SEPARATOR);

  useLayoutEffect(() => {
    latestQuery.current = query;
  });

  useEffect(() => {
    if (idsKey === "") return;

    const closers = idsKey.split(ID_SEPARATOR).map((id) => {
      const view = zero.materialize(latestQuery.current(id), {
        ttl: CHAT_QUERY_TTL,
      });
      const unsubscribe = view.addListener((data: unknown, resultType) =>
        setRows(
          (current) =>
            new Map([
              ...current,
              [id, { row: data as TRow | undefined, settled: resultType !== "unknown" }],
            ]),
        ),
      );

      return () => {
        unsubscribe();
        view.destroy();
      };
    });

    return () => {
      for (const close of closers) close();
    };
  }, [idsKey, zero]);

  return rows;
};
