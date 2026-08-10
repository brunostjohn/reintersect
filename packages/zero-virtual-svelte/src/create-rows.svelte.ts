import type { MaterializeOptions } from "@reintersect/database/zero";
import type { GetPageQuery, GetSingleQuery, QueryResult } from "./zero-types";
import { useZeroQuery } from "@reintersect/zero-svelte";
import {
  assembleRows,
  buildAfterQuery,
  buildMainQuery,
  buildSingleQuery,
  permalinkMissing,
  type RowsQueryInputs,
  type RowsSnapshot,
} from "@rocicorp/zero-virtual/core";

const slotQuery = <TReturn>(built: QueryResult<TReturn> | null) =>
  built === null || built.options?.enabled === false ? undefined : built.query;

const slotOptions = <TReturn>(built: QueryResult<TReturn> | null): MaterializeOptions =>
  built?.options?.ttl !== undefined ? { ttl: built.options.ttl } : {};

export interface CreateRowsOptions<TRow, TStartRow> {
  inputs: () => RowsQueryInputs<TStartRow>;
  getPageQuery: () => GetPageQuery<TRow, TStartRow>;
  getSingleQuery: () => GetSingleQuery<TRow>;
  toStartRow: () => (row: TRow) => TStartRow;
}

export function createRows<TRow, TStartRow>(options: CreateRowsOptions<TRow, TStartRow>) {
  const q1 = $derived.by(() => buildSingleQuery(options.inputs(), options.getSingleQuery()));
  const singleQuery = useZeroQuery(
    () => slotQuery(q1),
    () => slotOptions(q1),
  );
  const singleRow = $derived(singleQuery.current as TRow | undefined);
  const singleComplete = $derived(singleQuery.details?.type === "complete");
  const notFound = $derived(permalinkMissing(options.inputs(), singleRow, singleComplete));
  const singleStart = $derived(singleRow ? options.toStartRow()(singleRow) : null);

  const q2 = $derived.by(() =>
    buildMainQuery(options.inputs(), options.getPageQuery(), singleStart, notFound),
  );
  const mainQuery = useZeroQuery(
    () => slotQuery(q2),
    () => slotOptions(q2),
  );

  const q3 = $derived.by(() =>
    buildAfterQuery(options.inputs(), options.getPageQuery(), singleStart, notFound),
  );
  const afterQuery = useZeroQuery(
    () => slotQuery(q3),
    () => slotOptions(q3),
  );

  const snapshot = $derived.by(() =>
    assembleRows(options.inputs(), {
      singleRow,
      singleComplete,
      mainRows: mainQuery.current as unknown as TRow[] | undefined,
      mainComplete: mainQuery.details?.type === "complete",
      afterRows: afterQuery.current as unknown as TRow[] | undefined,
      afterComplete: afterQuery.details?.type === "complete",
    }),
  );

  return {
    get current(): RowsSnapshot<TRow> {
      return snapshot;
    },
  };
}
