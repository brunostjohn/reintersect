<script lang="ts">
  import type { CircleStatusOption } from "$lib/components/circleChat/types";
  import type { ConversationsFilters } from "./conversationsFilters";
  import { m } from "@reintersect/copy/messages";
  import { cn, IsPhone } from "@reintersect/ui";
  import { useDebounce, watch } from "runed";
  import { untrack } from "svelte";
  import { AgentConversationSearchInput } from "$lib/components/agents/search";
  import { VIEW_SEARCH_CLASS } from "$lib/components/circleChat/primitives/viewControls";
  import ConversationsFilterDrawer from "./ConversationsFilterDrawer.svelte";
  import ConversationsPersonFilter from "./ConversationsPersonFilter.svelte";
  import ConversationsStatusFilter from "./ConversationsStatusFilter.svelte";

  const SEARCH_DEBOUNCE_MS = 250;

  interface Props {
    circleSlug: string;
    filters: ConversationsFilters;
    statuses: ReadonlyArray<CircleStatusOption>;
    class?: string;
    onchange: (filters: ConversationsFilters) => void;
  }

  const { circleSlug, filters, statuses, class: className, onchange }: Props = $props();

  const isPhone = new IsPhone();

  let query = $state(untrack(() => filters.query));

  const commitQuery = useDebounce(() => {
    if (query !== filters.query) onchange({ ...filters, query });
  }, SEARCH_DEBOUNCE_MS);

  watch(
    () => filters.query,
    (next) => {
      if (next.trim() !== query.trim()) query = next;
    },
    { lazy: true },
  );

  watch(
    () => query,
    () => void commitQuery(),
    { lazy: true },
  );
</script>

<div
  class={cn("flex min-w-0 items-center justify-end gap-1.5", className)}
  data-conversations-filters={isPhone.current ? "drawer" : "menus"}
>
  {#if !isPhone.current}
    <ConversationsStatusFilter
      value={filters.status}
      {statuses}
      onchange={(status) => onchange({ ...filters, status })}
    />
    <ConversationsPersonFilter
      {circleSlug}
      value={filters.person}
      onchange={(person) => onchange({ ...filters, person })}
    />
  {/if}
  <AgentConversationSearchInput
    bind:value={query}
    placeholder={m.circle_chat_views_conversations_search_placeholder()}
    searching={false}
    class={cn(
      VIEW_SEARCH_CLASS,
      "min-w-28 flex-1",
      isPhone.current ? "max-w-none" : "max-w-56",
    )}
  />
  {#if isPhone.current}
    <ConversationsFilterDrawer {circleSlug} {filters} {statuses} {onchange} />
  {/if}
</div>
