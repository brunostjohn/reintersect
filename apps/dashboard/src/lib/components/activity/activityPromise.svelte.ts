import type { ActivityEntry } from "./types";
import { queries } from "@reintersect/zero";
import { useZero, useZeroQuery } from "$lib/components/zero";
import { isOwnPromiseItem } from "./activityEntry";
import { activityPromiseOf } from "./activityPromise";

type PromiseItem = Pick<ActivityEntry, "subjectKind" | "subjectId" | "reason">;

export const useActivityPromise = (entry: () => PromiseItem | undefined) => {
  const zero = useZero();

  const promiseId = $derived.by(() => {
    const item = entry();

    return item !== undefined && isOwnPromiseItem(item) ? item.subjectId : null;
  });

  const query = useZeroQuery(() =>
    promiseId === null ? undefined : queries.dmExtras.promise({ id: promiseId }),
  );

  const row = $derived(query.current?.id === promiseId ? query.current : undefined);
  const promise = $derived(
    row === undefined ? null : activityPromiseOf(row, zero.context?.memberId ?? ""),
  );
  const settled = $derived(row !== undefined || query.complete || query.error !== undefined);

  return {
    get current() {
      return promise;
    },
    get settled() {
      return settled;
    },
    get failed() {
      return query.error !== undefined;
    },
    retry: () => query.refetch(),
  };
};
