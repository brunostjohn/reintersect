<script lang="ts">
  import type { PaginationCursor } from "@reintersect/zero/helpers";
  import type { AppConversation } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import {
    APP_CONVERSATIONS_PAGE_SIZE,
    getAppConversationPageQuery,
    queries,
  } from "@reintersect/zero";
  import { appActivityAt } from "@reintersect/zero/helpers";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import { analytics } from "$lib/analytics";
  import ActivityPill from "$lib/components/ui/ActivityPill.svelte";
  import {
    type GetPageQuery,
    type GetQueryReturnType,
    type GetSingleQuery,
    ZeroVirtualList,
    type ZeroVirtualListController,
  } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";
  import AppConversationPreview from "./AppConversationPreview.svelte";
  import AppConversationPreviewSkeleton from "./AppConversationPreviewSkeleton.svelte";

  type AppConversationStartRow = NonNullable<PaginationCursor>;

  interface Props {
    teamId: string;
    teamSlug: string;
    streamId: string | null;
    streamName: string | null;
    showAll: boolean;
    excludedStreamIds: ReadonlyArray<string>;
    controller?: ZeroVirtualListController<AppConversation>;
  }

  let {
    teamId,
    teamSlug,
    streamId,
    streamName,
    showAll,
    excludedStreamIds,
    controller = $bindable(),
  }: Props = $props();

  const startup = useAppStartup();
  const appShell = useAppShellContext();
  const permalink = usePermalinkHash(() => "conversation");

  const scope = $derived(streamId ?? (showAll ? "all" : "subscribed"));

  const toStartRow = (row: AppConversation): AppConversationStartRow =>
    row.lastAppActivityAt === null
      ? { id: row.id }
      : { id: row.id, lastAppActivityAt: row.lastAppActivityAt };

  const getRowKey = (row: AppConversation) => row.id;

  const shouldHoldLiveRow = (current: AppConversation | undefined, incoming: AppConversation) =>
    appActivityAt(incoming) !== null &&
    (current === undefined || appActivityAt(incoming) !== appActivityAt(current));

  const mergeHeldLiveRow = (current: AppConversation, incoming: AppConversation) => ({
    ...incoming,
    lastAppActivityAt: current.lastAppActivityAt,
  });

  const getPageQuery: GetPageQuery<AppConversation, AppConversationStartRow> = ({
    limit,
    start,
    dir,
  }) => ({
    query: getAppConversationPageQuery({
      teamId,
      appStreamId: streamId ?? undefined,
      excludedStreamIds,
      dir,
      limit,
      start,
    }) as unknown as GetQueryReturnType<AppConversation>,
    options: { ttl: "1m" },
  });

  const getSingleQuery: GetSingleQuery<AppConversation> = ({ id }) => ({
    query: queries.appStreams.conversationByPostId({
      teamId,
      postId: id,
    }) as unknown as GetQueryReturnType<AppConversation | undefined>,
    options: { ttl: "1m" },
  });

  const captureEmptyState = () => {
    $effect(() => {
      if (startup?.pending) return;
      analytics.capture("empty_state_shown", { kind: "app_stream_conversations" });
    });
  };

  const showNewActivity = () => {
    const scroller = appShell.mainContent;
    if (!scroller) {
      controller?.applyPendingStructuralChanges();
      return;
    }

    scroller.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? "auto" : "smooth" });
  };
</script>

<div class="flex flex-col">
  {#if controller?.hasPendingStructuralChanges}
    <div
      class="pointer-events-none sticky top-2 z-10 flex h-0 justify-center"
      in:fly={{ y: -6, duration: prefersReducedMotion.current ? 0 : 150, easing: cubicOut }}
    >
      <ActivityPill
        direction="above"
        label={m.circles_feed_show_new_activity()}
        onclick={showNewActivity}
      >
        {m.common_labels_new_activity()}
      </ActivityPill>
    </div>
  {/if}

  <ZeroVirtualList
    bind:controller
    getScrollElement={() => appShell.mainContent}
    historyKey={`circle-${teamSlug}-apps:${scope}`}
    permalinkID={permalink.id}
    listContextParams={{ teamId, streamId, excludedStreamIds }}
    {getSingleQuery}
    {toStartRow}
    {getPageQuery}
    {getRowKey}
    {shouldHoldLiveRow}
    {mergeHeldLiveRow}
    pageSize={APP_CONVERSATIONS_PAGE_SIZE}
    itemSize={340}
    class="py-1.5"
  >
    {#snippet children(conversation)}
      <AppConversationPreview {conversation} {teamSlug} />
    {/snippet}

    {#snippet listSkeleton()}
      {#each Array(3) as _, index (index)}
        <AppConversationPreviewSkeleton />
      {/each}
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet permalinkNotFound()}
      <p class="p-8 text-center text-sm text-muted-foreground">
        {m.circles_feed_permalink_not_found()}
      </p>
    {/snippet}

    {#snippet empty()}
      <p class="p-8 text-center text-sm text-muted-foreground" {@attach captureEmptyState}>
        {streamName === null
          ? m.circles_apps_list_empty_all()
          : m.circles_apps_list_empty_stream({ streamName })}
      </p>
    {/snippet}

    {#snippet error()}
      <p class="p-8 text-center text-sm text-muted-foreground">
        {m.circles_apps_list_load_failed()}
      </p>
    {/snippet}
  </ZeroVirtualList>
</div>
