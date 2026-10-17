<script lang="ts">
  import type { ConversationsFilters, ConversationsTab } from "./conversationsFilters";
  import { m } from "@reintersect/copy/messages";
  import { Separator } from "@reintersect/ui";
  import {
    CONVERSATIONS_PAGE_SIZE,
    getCircleChatConversationsPageQuery,
    queries,
  } from "@reintersect/zero";
  import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
  import { usePrefetch } from "@reintersect/zero-svelte";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { circleStatusOption } from "$lib/components/circleChat/cardRows";
  import { provideConversationCorrections } from "$lib/components/circleChat/corrections/corrections.svelte";
  import { useCircleNeedsMe } from "$lib/components/circleChat/shell/needsMe.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircle } from "$lib/hooks";
  import { INTENT_PREFETCH_TTL, usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import ConversationsFilterBar from "./ConversationsFilterBar.svelte";
  import ConversationsList from "./ConversationsList.svelte";
  import ConversationsTabs from "./ConversationsTabs.svelte";
  import { chatReadAt } from "./conversationPeople";
  import {
    CONVERSATIONS_TABS,
    conversationsQueryArgs,
    NO_CONVERSATIONS_FILTERS,
    startOfWeek,
  } from "./conversationsFilters";

  interface Props {
    teamId: string;
    teamSlug: string;
    filters: ConversationsFilters;
    selectedId: string | undefined;
    now?: number;
    hrefFor: (postId: string) => string;
    onopen: (postId: string) => void;
    onfilters: (filters: ConversationsFilters) => void;
  }

  const { teamId, teamSlug, filters, selectedId, now, hrefFor, onopen, onfilters }: Props =
    $props();

  const circle = useCircle(() => teamSlug);
  const needsMe = useCircleNeedsMe(() => teamId);
  provideConversationCorrections(() => teamId);

  const statusesQuery = useZeroQuery(() => queries.circleChat.statuses({ teamId }));
  const membershipQuery = useZeroQuery(() => queries.circleChat.membership({ teamId }));

  const since = startOfWeek(untrack(() => now) ?? Date.now());

  const statuses = $derived(Array.map(statusesQuery.current ?? [], circleStatusOption));
  const readAt = $derived(
    membershipQuery.current === undefined
      ? null
      : chatReadAt(teamMemberReadState(membershipQuery.current).chatReadEntryId),
  );
  const knownNonEmpty = $derived(
    filters.tab === "needsMe"
      ? needsMe.count > 0
      : circle.circle !== undefined && teamHead(circle.circle).postCount > 0,
  );

  const tabIntents: Readonly<Record<ConversationsTab, ReturnType<typeof usePrefetchIntent>>> = {
    all: usePrefetchIntent(),
    needsMe: usePrefetchIntent(),
    agentWorking: usePrefetchIntent(),
    doneSince: usePrefetchIntent(),
  };
  const intentTab = $derived(
    CONVERSATIONS_TABS.find((tab) => tab !== filters.tab && tabIntents[tab].active),
  );

  usePrefetch(() => ({
    queries:
      intentTab === undefined
        ? undefined
        : getCircleChatConversationsPageQuery({
            ...conversationsQueryArgs({ teamId, filters: { ...filters, tab: intentTab }, since }),
            dir: "backward",
            limit: CONVERSATIONS_PAGE_SIZE,
            start: null,
          }),
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>

<section
  class="flex h-full min-h-0 flex-col"
  aria-label={m.circle_chat_views_conversations_list_label()}
  data-circle-conversations=""
>
  <div class="shrink-0">
    <div
      class="@container/conversations-head mx-auto w-full max-w-3xl px-3 pb-1 pt-3"
      data-conversations-head=""
    >
      <div
        class="flex flex-col gap-2 @[46rem]/conversations-head:flex-row @[46rem]/conversations-head:items-center"
      >
        <ConversationsTabs
          tab={filters.tab}
          needsMeCount={needsMe.label}
          class="@[46rem]/conversations-head:mx-0 @[46rem]/conversations-head:max-w-none @[46rem]/conversations-head:px-0"
          intentFor={(tab) => tabIntents[tab].attach}
          ontab={(tab) => onfilters({ ...filters, tab })}
        />
        <Separator
          orientation="vertical"
          class="hidden h-4 shrink-0 @[46rem]/conversations-head:block"
        />
        <ConversationsFilterBar
          circleSlug={teamSlug}
          {filters}
          {statuses}
          class="@[46rem]/conversations-head:flex-1"
          onchange={onfilters}
        />
      </div>
    </div>
  </div>

  <div class="relative min-h-0 flex-1">
    <ConversationsList
      {teamId}
      {teamSlug}
      {filters}
      {since}
      {readAt}
      {selectedId}
      {knownNonEmpty}
      {now}
      {hrefFor}
      {onopen}
      onclearfilters={() => onfilters({ ...NO_CONVERSATIONS_FILTERS, tab: filters.tab })}
    />
  </div>
</section>
