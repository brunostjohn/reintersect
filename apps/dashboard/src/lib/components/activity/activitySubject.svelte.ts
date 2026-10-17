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
  const refiledCardQuery = useZeroQuery(() => {
    const postId = source().refiledPostId;

    return postId === null ? undefined : queries.circleChat.relatedCard({ postId });
  });

  const moveRequest = $derived(
    moveRequestQuery.current?.id === source().subjectId ? moveRequestQuery.current : undefined,
  );
  const refiledCard = $derived(
    refiledCardQuery.current?.id === source().refiledPostId ? refiledCardQuery.current : undefined,
  );
  const entry = $derived(
    activityEntryNamedBySubject(source(), {
      promiseText: promise.current?.text,
      moveRequest,
      refiledCard,
    }),
  );

  return {
    get current() {
      return entry;
    },
  };
};
