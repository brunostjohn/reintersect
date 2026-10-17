<script module lang="ts">
  const RESTING_RUNWAY_PX = 800;

  const EMPTY_NOTE_CLASS =
    "max-w-sm text-[13px] leading-5 text-muted-foreground [text-wrap:balance]";
</script>

<script lang="ts">
  import type { AppStreamLogRow } from "@reintersect/zero";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import { chatMessagePath } from "@reintersect/effect/schema";
  import { Button, cn, IsPhone } from "@reintersect/ui";
  import {
    APP_STREAM_LOG_PAGE_SIZE,
    getAppStreamLogPageQuery,
    mutators,
    queries,
  } from "@reintersect/zero";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { copyConversationLink } from "$lib/components/circleChat/chat/chatRowActions";
  import { CHAT_SCROLLER_CLASS } from "$lib/components/circleChat/chat/chatScroller.svelte";
  import { paneHref } from "$lib/components/circleChat/pane/paneUrls";
  import ActivityPill from "$lib/components/ui/ActivityPill.svelte";
  import {
    useZeroMutation,
    ZeroVirtualList,
    type ZeroVirtualListController,
  } from "$lib/components/zero";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import AppLogMenu from "./AppLogMenu.svelte";
  import AppLogRow from "./AppLogRow.svelte";
  import AppLogSkeleton from "./AppLogSkeleton.svelte";
  import { LOG_COLUMN_CLASS } from "./appLogGrid";
  import { provideAppLogReactions } from "./appLogReactions.svelte";
  import {
    APP_LOG_ROW_PX,
    appLogEvent,
    appLogRowEstimates,
    firstPageLanded,
    hasLogReactions,
    newAboveKey,
  } from "./appLogRows";
  import { provideAppLog } from "./appLogState.svelte";

  interface Props {
    teamId: string;
    teamSlug: string;
    streamIds: ReadonlyArray<string> | undefined;
    search: string | undefined;
    filtered: boolean;
    streamName: string | null;
    watermarks: ReadonlyMap<string, number> | null;
    arrivalsAfter: number | null;
    hiddenRowKeys: ReadonlySet<string>;
    now?: number;
    skeleton: boolean;
    controller?: ZeroVirtualListController<AppStreamLogRow>;
    onclearfilters: () => void;
  }

  let {
    teamId,
    teamSlug,
    streamIds,
    search,
    filtered,
    streamName,
    watermarks,
    arrivalsAfter,
    hiddenRowKeys,
    now,
    skeleton,
    controller = $bindable(),
    onclearfilters,
  }: Props = $props();

  const interaction = useChatInteraction();
  const phone = new IsPhone();

  let scrollElement = $state<HTMLDivElement | null>(null);
  let awayFromLatest = $state(false);
  let retryEpoch = $state(0);

  const arrivals = { after: untrack(() => arrivalsAfter), claimed: new Set<string>() };

  const promote = useZeroMutation(() => ({
    mutator: mutators.post.promote,
    key: (args) => args.postId,
    errorMessage: m.circles_apps_log_move_failed(),
  }));

  provideAppLog({
    move: (postId) => {
      if (promote.isPendingFor(postId)) return;

      const createdAt = Date.now();

      void promote.mutate({
        postId,
        eventId: createUlid(createdAt),
        createdAt,
        subscriberId: createId(),
      });
    },
    open: (postId) => interaction.openConversation(postId, "app_log"),
    openHref: (postId) => paneHref({ url: page.url, teamSlug, postId, canonical: false }),
    chatHref: (anchorEntryId) => chatMessagePath({ teamSlug, messageId: anchorEntryId }),
    copyLink: (postId) => copyConversationLink({ teamSlug, postId }),
    claimArrival: (key, createdAt) => {
      if (arrivals.after === null || createdAt <= arrivals.after) return false;
      if (arrivals.claimed.has(key)) return false;

      arrivals.claimed.add(key);

      return true;
    },
  });

  provideAppLogReactions();

  const loadedRows = $derived(controller?.loadedRows ?? []);
  const newAbove = $derived(newAboveKey({ rows: loadedRows, watermarks }));
  const estimates = $derived(
    appLogRowEstimates({
      rows: loadedRows,
      provenStart: controller?.provenStart ?? false,
      newAbove,
      phone: phone.current,
      reacted: hasLogReactions,
    }),
  );
  const pendingCount = $derived(controller?.pendingStructuralKeys.length ?? 0);
  const filterKey = $derived(`${streamIds?.join(",") ?? ""}|${search ?? ""}`);

  const estimateRowSize = (row: AppStreamLogRow) =>
    untrack(() => estimates.get(row.id)) ?? APP_LOG_ROW_PX;

  const handleScroll = () => {
    if (scrollElement === null) return;

    awayFromLatest = scrollElement.scrollTop > scrollElement.clientHeight;
  };

  const toLatest = () => {
    if (scrollElement === null) {
      controller?.applyPendingStructuralChanges();
      return;
    }

    scrollElement.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? "auto" : "smooth" });
  };

  useAppStartupReady(() => firstPageLanded(controller), "circleChat.appLogList");

  $effect(() =>
    interaction.bindList({
      jumpToMessage: (messageId) => void goto(chatMessagePath({ teamSlug, messageId })),
      editLastOwnMessage: () => false,
      rowOrder: () =>
        Array.map(loadedRows, ({ id, postId }) => ({ key: id, conversationId: postId })),
    }),
  );

  $effect(() => () => interaction.clearFocus());
</script>

<svelte:window onkeydown={interaction.dismissOnEscape} />

<div class="relative h-full w-full min-w-0 overflow-hidden">
  <div
    bind:this={scrollElement}
    data-testid="app-log-scroll"
    class={cn(CHAT_SCROLLER_CLASS, "bottom-0")}
    onscroll={handleScroll}
  >
    {#if pendingCount > 0 || awayFromLatest}
      <div
        class="pointer-events-none sticky top-2 z-10 flex h-0 shrink-0 justify-center"
        data-app-log-latest={pendingCount > 0 ? "new" : "away"}
        in:fly={{ y: -6, duration: prefersReducedMotion.current ? 0 : 150, easing: cubicOut }}
      >
        {#if pendingCount > 0}
          <ActivityPill
            direction="above"
            label={m.circles_apps_log_show_new({ count: pendingCount })}
            onclick={toLatest}
          >
            {m.circles_apps_log_new_count({ count: pendingCount })}
          </ActivityPill>
        {:else}
          <ActivityPill
            direction="above"
            dot={false}
            label={m.circles_apps_log_scroll_to_latest()}
            onclick={toLatest}
          >
            {m.circles_apps_log_latest()}
          </ActivityPill>
        {/if}
      </div>
    {/if}

    <AppLogMenu>
      {#snippet children(menuProps)}
        <div {...menuProps} class={LOG_COLUMN_CLASS}>
          <ZeroVirtualList
            bind:controller
            getScrollElement={() => scrollElement}
            historyKey={`app-log-${teamSlug}:${filterKey}`}
            listContextParams={{ teamId, streamIds, search, retryEpoch }}
            getSingleQuery={({ id }) => ({
              query: queries.appStreams.logEntry({ teamId, key: id }),
              options: { ttl: "1m" },
            })}
            toStartRow={(row) => ({ id: row.id })}
            getPageQuery={({ limit, start, dir, inclusive }) => ({
              query: getAppStreamLogPageQuery({
                teamId,
                streamIds,
                search,
                dir,
                limit,
                start,
                inclusive,
              }),
              options: { ttl: "1m" },
            })}
            getRowKey={(row) => row.id}
            {hiddenRowKeys}
            shouldHoldLiveRow={(current) => current === undefined}
            mergeHeldLiveRow={(_current, incoming) => incoming}
            pageSize={APP_STREAM_LOG_PAGE_SIZE}
            itemSize={APP_LOG_ROW_PX}
            overscan={Math.ceil(RESTING_RUNWAY_PX / APP_LOG_ROW_PX)}
            {estimateRowSize}
          >
            {#snippet children(row, _index, previousRow)}
              {@const event = appLogEvent(row, teamSlug)}

              {#if event}
                <AppLogRow
                  {teamId}
                  {event}
                  previous={previousRow}
                  newAbove={row.id === newAbove}
                  {now}
                />
              {/if}
            {/snippet}

            {#snippet listSkeleton()}
              {#if skeleton}
                <AppLogSkeleton />
              {/if}
            {/snippet}

            {#snippet edgeIndicator()}
              <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
            {/snippet}

            {#snippet empty()}
              {#if hiddenRowKeys.size > 0}
                {#if skeleton}
                  <AppLogSkeleton />
                {/if}
              {:else}
                <div
                  class="flex flex-col items-center gap-2 px-6 py-10 text-center"
                  role="status"
                  data-app-log-empty={filtered ? "filtered" : "all"}
                >
                  {#if !filtered}
                    <p class={EMPTY_NOTE_CLASS}>{m.circles_apps_log_empty_all()}</p>
                  {:else if streamName !== null}
                    <p class={EMPTY_NOTE_CLASS}>
                      {m.circles_apps_log_empty_stream({ streamName })}
                    </p>
                  {:else}
                    <p class="text-sm font-medium text-foreground">
                      {search === undefined
                        ? m.circles_apps_log_empty_filtered()
                        : m.circles_apps_log_empty_query({ query: search })}
                    </p>
                    <p class={EMPTY_NOTE_CLASS}>{m.circles_apps_log_empty_filtered_body()}</p>
                  {/if}

                  {#if filtered}
                    <Button
                      variant="outline"
                      size="sm"
                      class="mt-2 h-8 text-[13px]"
                      onclick={onclearfilters}
                    >
                      {m.circles_apps_log_clear_filters()}
                    </Button>
                  {/if}
                </div>
              {/if}
            {/snippet}

            {#snippet error(_error)}
              <div
                class="flex flex-col items-center gap-2 px-4 py-10 text-center text-[13px] text-muted-foreground"
                role="alert"
                data-app-log-error=""
              >
                <CircleAlert class="size-5" aria-hidden="true" />
                <p>{m.circles_apps_log_load_failed()}</p>
                <Button
                  variant="outline"
                  size="sm"
                  class="mt-2 h-8 gap-1.5 text-[13px]"
                  onclick={() => (retryEpoch += 1)}
                  data-app-log-retry=""
                >
                  <RotateCw />
                  {m.common_actions_try_again()}
                </Button>
              </div>
            {/snippet}
          </ZeroVirtualList>
        </div>
      {/snippet}
    </AppLogMenu>
  </div>
</div>
