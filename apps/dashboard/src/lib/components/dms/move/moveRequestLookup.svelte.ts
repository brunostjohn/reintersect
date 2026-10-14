import type { DmMoveRequestRow } from "./moveRequests";
import { queries } from "@reintersect/zero";
import { getContext, setContext } from "svelte";
import { useZeroQuery } from "$lib/components/zero";
import { moveRequestsById } from "./moveRequests";

const DM_MOVE_REQUESTS_KEY = Symbol("dm-move-requests");

interface DmMoveRequestLookup {
  readonly get: (id: string) => DmMoveRequestRow | undefined;
  readonly settled: boolean;
}

export const provideDmMoveRequests = (partnerId: () => string) => {
  const listQuery = useZeroQuery(() => queries.dmExtras.moveRequests({ personId: partnerId() }));
  const byId = $derived(moveRequestsById(listQuery.current ?? []));

  return setContext<DmMoveRequestLookup>(DM_MOVE_REQUESTS_KEY, {
    get: (id) => byId.get(id),
    get settled() {
      return listQuery.complete || listQuery.error !== undefined;
    },
  });
};

export const useDmMoveRequest = (id: () => string) => {
  const lookup = getContext<DmMoveRequestLookup | undefined>(DM_MOVE_REQUESTS_KEY);

  const listed = $derived(lookup?.get(id()));
  const unlisted = $derived(listed === undefined && (lookup === undefined || lookup.settled));
  const singleQuery = useZeroQuery(() =>
    unlisted ? queries.dmExtras.moveRequest({ id: id() }) : undefined,
  );

  return {
    get current() {
      return listed ?? singleQuery.current ?? undefined;
    },
    get missing() {
      return unlisted && singleQuery.notFound;
    },
  };
};
