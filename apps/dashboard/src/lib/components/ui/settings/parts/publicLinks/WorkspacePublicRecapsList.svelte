<script lang="ts">
  import type {
    PublicLinkListItem,
    WorkspacePublicRecapPage,
  } from "$lib/components/publicLinks/types";
  import ViewerVirtualList from "@reintersect/connect-svelte/components/ViewerVirtualList";
  import { m } from "@reintersect/copy/messages";
  import { createInfiniteQuery, createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Array, Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { SHARE_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import {
    PUBLIC_LINK_ROW_SIZE,
    WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY,
    WORKSPACE_PUBLIC_RECAPS_QUERY_KEY,
  } from "./constants";
  import PublicLinkRow from "./PublicLinkRow.svelte";
  import PublicLinksListEmpty from "./PublicLinksListEmpty.svelte";
  import PublicLinksListError from "./PublicLinksListError.svelte";
  import PublicLinksListSkeleton from "./PublicLinksListSkeleton.svelte";
  import { workspaceRecapItem } from "./publicLinkListItems";

  const queryClient = useQueryClient();

  const recapsQuery = createInfiniteQuery(() =>
    eq.infiniteQueryOptions({
      queryKey: WORKSPACE_PUBLIC_RECAPS_QUERY_KEY,
      initialPageParam: undefined as string | undefined,
      queryFn: Effect.fnUntraced(function* ({ pageParam }) {
        const client = yield* APIClient;

        return yield* client.WorkspacePublicRecaps.listWorkspacePublicRecaps({
          urlParams: pageParam === undefined ? {} : { cursor: pageParam },
        });
      }),
      getNextPageParam: (page: WorkspacePublicRecapPage) => page.nextCursor ?? undefined,
    }),
  );
  const stopRecap = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (callId: string) {
        const client = yield* APIClient;

        return yield* client.WorkspacePublicRecaps.stopWorkspacePublicRecap({ path: { callId } });
      }),
      onSuccess: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: WORKSPACE_PUBLIC_RECAPS_QUERY_KEY }),
          queryClient.invalidateQueries({ queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY }),
        ]),
      onError: () => {
        toast.error(m.public_links_stop_failed());
      },
    }),
  );

  const rows = $derived(Array.flatMap(recapsQuery.data?.pages ?? [], ({ recaps }) => recaps));
  const run = $derived({ rows, provenStart: true, provenEnd: !recapsQuery.hasNextPage });

  const stop = (item: PublicLinkListItem) => {
    stopRecap.mutate(item.id);
  };
</script>

{#if rows.length > 0}
  <!-- biome-ignore lint/a11y/useSemanticElements: virtual list row wrappers sit between the list and its rows -->
  <div
    class="@container overflow-clip rounded-xl border border-muted-foreground/20"
    role="list"
    aria-label={m.public_links_settings_tab_recaps()}
  >
    <ViewerVirtualList
      {run}
      paging={recapsQuery}
      keyOf={({ callId }) => callId}
      idOf={({ callId }) => `public-recap-${callId}`}
      estimateSize={PUBLIC_LINK_ROW_SIZE}
      target={null}
    >
      {#snippet row(recap, previousRecap)}
        <PublicLinkRow
          item={workspaceRecapItem(recap, SHARE_URL)}
          divided={previousRecap !== undefined}
          surface="settings_workspace"
          showSharer
          onStop={stop}
        />
      {/snippet}

      {#snippet skeleton()}
        <PublicLinksListSkeleton />
      {/snippet}
    </ViewerVirtualList>
  </div>
{:else if recapsQuery.isError}
  <PublicLinksListError />
{:else if recapsQuery.isPending}
  <PublicLinksListSkeleton />
{:else}
  <PublicLinksListEmpty
    title={m.public_links_admin_recaps_empty_title()}
    body={m.public_links_admin_recaps_empty_body()}
  />
{/if}
