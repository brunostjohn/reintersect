<script lang="ts">
  import type { CircleStatusOption } from "$lib/components/circleChat/types";
  import type { ConversationsFilters } from "./conversationsFilters";
  import Eye from "@lucide/svelte/icons/eye";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, IsPhone } from "@reintersect/ui";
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
    unengagedCount?: number;
    class?: string;
    onchange: (filters: ConversationsFilters) => void;
  }

  const {
    circleSlug,
    filters,
    statuses,
    unengagedCount = 0,
    class: className,
    onchange,
  }: Props = $props();

  const isPhone = new IsPhone();

  const UnengagedIcon = $derived(filters.showUnengaged ? EyeOff : Eye);
  const unengagedLabel = $derived(
    filters.showUnengaged
      ? m.circle_chat_views_conversations_unengaged_hide({ count: unengagedCount })
      : m.circle_chat_views_conversations_unengaged_show({ count: unengagedCount }),
  );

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
    {#if unengagedCount > 0}
      <Button
        variant="ghost"
        class={cn(
          "h-8 shrink-0 gap-1.5 rounded-md px-2.5 text-[13px] font-medium [@media(pointer:coarse)]:h-9",
          filters.showUnengaged
            ? "bg-muted text-foreground hover:bg-muted"
            : "text-muted-foreground hover:text-foreground",
        )}
        data-conversations-unengaged={filters.showUnengaged ? "shown" : "hidden"}
        onclick={() => onchange({ ...filters, showUnengaged: !filters.showUnengaged })}
      >
        <UnengagedIcon class="size-3.5" />
        <span class="tabular-nums">{unengagedLabel}</span>
      </Button>
    {/if}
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
