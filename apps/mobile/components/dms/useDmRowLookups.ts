import type { QueryResultType } from "@reintersect/database/zero";
import type { CallDetail } from "@/components/calls/types";
import type { ChatRow } from "@/components/chat/model/types";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useMemo } from "react";
import { useLiveRowsById } from "@/hooks/dm/useLiveRowsById";

type DmMoveRequestDetail = NonNullable<QueryResultType<typeof queries.dmExtras.moveRequest>>;

const moveRequestIdOf = (row: ChatRow) =>
  row.kind === "system" && (row.event.kind === "moveRequest" || row.event.kind === "moveLink")
    ? Option.some(row.event.moveRequestId)
    : Option.none();

const plannedCallIdOf = (row: ChatRow) =>
  row.kind === "system" && row.event.kind === "call" && row.event.phase === "scheduled"
    ? Option.some(row.event.callId)
    : Option.none();

export interface DmRowLookupsOptions {
  readonly partnerId: string;
  readonly rows: ReadonlyArray<ChatRow>;
  readonly canAnswerMove: boolean;
  readonly resolvingMoves: ReadonlySet<string>;
  readonly startingCall: boolean;
}

export const useDmRowLookups = ({
  partnerId,
  rows,
  canAnswerMove,
  resolvingMoves,
  startingCall,
}: DmRowLookupsOptions) => {
  const [listed, listedDetails] = useQuery(queries.dmExtras.moveRequests({ personId: partnerId }));
  const listedById = useMemo(
    () => new Map(Array.map(listed, (request) => [request.id, request] as const)),
    [listed],
  );
  const moveIds = Array.dedupe(Array.filterMap(rows, moveRequestIdOf));
  const unlistedIds =
    listedDetails.type === "unknown" ? [] : Array.filter(moveIds, (id) => !listedById.has(id));
  const unlisted = useLiveRowsById<DmMoveRequestDetail>({
    ids: unlistedIds,
    query: (id) => queries.dmExtras.moveRequest({ id }),
  });
  const plannedCalls = useLiveRowsById<CallDetail>({
    ids: Array.filterMap(rows, plannedCallIdOf),
    query: (callId) => queries.calls.byId({ callId }),
  });

  return useMemo(
    () => ({
      moveRequest: (moveRequestId: string) => {
        const fallback = unlisted.get(moveRequestId);
        const request = listedById.get(moveRequestId) ?? fallback?.row;

        return { request, missing: request === undefined && fallback?.settled === true };
      },
      canAnswerMove,
      resolvingMove: (moveRequestId: string) => resolvingMoves.has(moveRequestId),
      plannedCall: (callId: string) => plannedCalls.get(callId)?.row,
      startingCall,
    }),
    [listedById, unlisted, plannedCalls, canAnswerMove, resolvingMoves, startingCall],
  );
};
