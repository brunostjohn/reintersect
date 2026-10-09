import type { PublicLinksListState } from "./types";
import { m } from "@reintersect/copy/messages";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Array, Effect } from "effect";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { showToast } from "@/lib/toast";
import { publicLinksListStatus, workspaceRecapItem } from "./publicLinkListItems";

export const WORKSPACE_PUBLIC_RECAPS_QUERY_KEY = ["workspace", "public-recaps"];

export const WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY = ["workspace", "public-links", "count"];

const listWorkspaceRecaps = Effect.fn("publicLinks.workspaceRecaps.list")(function* (
  cursor: string | undefined,
) {
  const client = yield* APIClient;

  return yield* client.WorkspacePublicRecaps.listWorkspacePublicRecaps({
    urlParams: cursor === undefined ? {} : { cursor },
  });
});

const stopWorkspaceRecap = Effect.fn("publicLinks.workspaceRecaps.stop")(function* (
  callId: string,
) {
  const client = yield* APIClient;

  return yield* client.WorkspacePublicRecaps.stopWorkspacePublicRecap({ path: { callId } });
});

const countWorkspaceLinks = Effect.fn("publicLinks.workspaceLinks.count")(function* () {
  const client = yield* APIClient;

  return yield* client.WorkspacePublicRecaps.countWorkspacePublicLinks();
});

export const useWorkspacePublicLinkCount = (enabled: boolean) => {
  const counts = useQuery(
    eq.queryOptions({
      queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY,
      enabled,
      queryFn: countWorkspaceLinks,
    }),
  );

  return counts.isSuccess ? counts.data.links + counts.data.recaps : undefined;
};

export const useWorkspacePublicRecaps = (enabled: boolean) => {
  const queryClient = useQueryClient();
  const recaps = useInfiniteQuery(
    eq.infiniteQueryOptions({
      queryKey: WORKSPACE_PUBLIC_RECAPS_QUERY_KEY,
      enabled,
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam }) => listWorkspaceRecaps(pageParam),
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
  const stopRecap = useMutation(
    eq.mutationOptions({
      mutationFn: stopWorkspaceRecap,
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: WORKSPACE_PUBLIC_RECAPS_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY }),
        ]),
      onError: () => showToast({ kind: "error", title: m.public_links_stop_failed() }),
    }),
  );

  const items = Array.map(
    Array.flatMap(recaps.data?.pages ?? [], (page) => page.recaps),
    workspaceRecapItem,
  );

  const loadMore = () => {
    if (recaps.hasNextPage && !recaps.isFetchingNextPage && !recaps.isError) {
      void recaps.fetchNextPage();
    }
  };

  return {
    list: {
      items,
      status: publicLinksListStatus({
        failed: recaps.isError,
        settled: recaps.isSuccess,
        count: items.length,
      }),
      loadingMore: recaps.isFetchingNextPage,
      loadMore,
    } satisfies PublicLinksListState,
    stop: (callId: string) => stopRecap.mutate(callId),
  };
};
