import type { ActivityEntry } from "./types";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { activityEntryNamedBySubject } from "./activityEntry";
import { useActivityPromise } from "./activityPromise.svelte";

export const useNamedActivityEntry = (source: () => ActivityEntry) => {
  const promise = useActivityPromise(source);
  const moveRequestQuery = useZeroQuery(() =>
    source().subjectKind === "moveRequest"
      ? queries.dmExtras.moveRequest({ id: source().subjectId })
      : undefined,
  );

  const moveRequest = $derived(
    moveRequestQuery.current?.id === source().subjectId ? moveRequestQuery.current : undefined,
  );
  const entry = $derived(
    activityEntryNamedBySubject(source(), { promiseText: promise.current?.text, moveRequest }),
  );

  return {
    get current() {
      return entry;
    },
  };
};
