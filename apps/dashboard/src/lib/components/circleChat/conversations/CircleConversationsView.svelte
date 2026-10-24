<script lang="ts">
  import type {
    ConversationsFilters,
    ConversationsDisplay as Display,
  } from "./conversationsFilters";
  import { m } from "@reintersect/copy/messages";
  import { IsPhone, Skeleton, SkeletonContext } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { boardStatuses } from "$lib/components/circleChat/board/boardColumns";
  import CircleBoard from "$lib/components/circleChat/board/CircleBoard.svelte";
  import { circleStatusOption } from "$lib/components/circleChat/cardRows";
  import { provideConversationCorrections } from "$lib/components/circleChat/corrections/corrections.svelte";
  import { useCircleNeedsMe } from "$lib/components/circleChat/shell/needsMe.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import ConversationsDisplay from "./ConversationsDisplay.svelte";
  import ConversationsEmpty from "./ConversationsEmpty.svelte";
  import ConversationsFilterBar from "./ConversationsFilterBar.svelte";
  import ConversationsList from "./ConversationsList.svelte";
  import ConversationsTabs from "./ConversationsTabs.svelte";
  import { conversationItems } from "./conversationItems";
  import {
    conversationsEmptyKind,
    conversationsQueryArgs,
    NO_CONVERSATIONS_FILTERS,
    startOfWeek,
    unengagedSplit,
  } from "./conversationsFilters";

  interface Props {
    teamId: string;
    teamSlug: string;
    filters: ConversationsFilters;
    display?: Display;
    selectedId: string | undefined;
    now?: number;
    hrefFor: (postId: string) => string;
    onopen: (postId: string) => void;
    onfilters: (filters: ConversationsFilters) => void;
    ondisplay: (display: Display) => void;
  }

  const {
    teamId,
    teamSlug,
    filters,
    display = "table",
    selectedId,
    now,
    hrefFor,
    onopen,
    onfilters,
    ondisplay,
  }: Props = $props();

  const auth = useAuthContext();
  const isPhone = new IsPhone();
  const needsMe = useCircleNeedsMe(() => teamId);
  provideConversationCorrections(() => teamId);

  const since = startOfWeek(untrack(() => now) ?? Date.now());
  const query = useZeroQuery(() =>
    queries.circleChat.conversationView(conversationsQueryArgs({ teamId, filters, since })),
  );
  const statusesQuery = useZeroQuery(() => queries.circleChat.statuses({ teamId }));
  const statuses = $derived(Array.map(statusesQuery.current ?? [], circleStatusOption));
  const rows = $derived(query.stale ? [] : (query.current ?? []));
  const shownDisplay = $derived(isPhone.current ? "list" : display);
  const split = $derived(unengagedSplit(rows, { display: shownDisplay, filters }));
  const items = $derived(conversationItems(split.rows, { viewerId: auth.memberId, teamSlug, now }));
  const emptyKind = $derived(conversationsEmptyKind(filters));
</script>

<section
  class="@container/conversations flex h-full min-h-0 flex-col"
  aria-label={m.circle_chat_views_conversations_list_label()}
  data-circle-conversations=""
  data-conversations-layout={shownDisplay}
>
  <div class="shrink-0 border-b border-border/60 px-3 py-2" data-conversations-head="">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2 @[52rem]/conversations:flex-nowrap">
      <ConversationsTabs
        tab={filters.tab}
        needsMeCount={needsMe.label}
        class="shrink-0 @[52rem]/conversations:mx-0 @[52rem]/conversations:max-w-none @[52rem]/conversations:px-0"
        ontab={(tab) => onfilters({ ...filters, tab })}
      />
      <div class="flex min-w-0 flex-1 basis-full items-center gap-1 @[52rem]/conversations:basis-0">
        <ConversationsFilterBar
          circleSlug={teamSlug}
          {filters}
          {statuses}
          unengagedCount={split.unengagedCount}
          class="min-w-0 flex-1"
          onchange={onfilters}
        />
        {#if !isPhone.current}
          <ConversationsDisplay display={shownDisplay} onchange={ondisplay} />
        {/if}
      </div>
    </div>
  </div>

  <div class="relative min-h-0 flex-1">
    {#if items.length > 0}
      {#if shownDisplay === "board"}
        <CircleBoard
          {teamId}
          {teamSlug}
          {items}
          statuses={boardStatuses(rows, statusesQuery.current ?? [])}
        />
      {:else}
        <ConversationsList
          display={shownDisplay}
          {teamId}
          {teamSlug}
          {items}
          {selectedId}
          {hrefFor}
          {onopen}
        />
      {/if}
    {:else if query.error}
      <ConversationsEmpty kind="error" onretry={() => query.refetch()} />
    {:else if query.complete && !query.stale && split.unengagedCount > 0}
      <ConversationsEmpty
        kind="unengaged"
        count={split.unengagedCount}
        onshowunengaged={() => onfilters({ ...filters, showUnengaged: true })}
      />
    {:else if query.complete && !query.stale}
      <ConversationsEmpty
        kind={emptyKind}
        onclearfilters={() => onfilters({ ...NO_CONVERSATIONS_FILTERS, tab: filters.tab })}
      />
    {:else}
      <SkeletonContext group="circle-conversations-skeleton" timeToShowMs={300}>
        <div class="flex flex-col px-6" aria-hidden="true">
          {#each [1, 2, 3, 4, 5, 6] as row (row)}
            <div class="flex h-16 items-center gap-8 border-b border-border/40">
              <Skeleton class="h-3.5 w-2/5" />
              <Skeleton class="ml-auto h-3.5 w-20" />
              <Skeleton class="h-3.5 w-14" />
            </div>
          {/each}
        </div>
      </SkeletonContext>
    {/if}
  </div>
</section>
