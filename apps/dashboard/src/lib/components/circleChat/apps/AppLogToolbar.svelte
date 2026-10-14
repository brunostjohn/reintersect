<script module lang="ts">
  const SEARCH_DEBOUNCE_MS = 250;

  const ADD_TOOLTIP_DELAY_MS = 750;

  const TOOLBAR_ICON_CLASS =
    "size-8 shrink-0 p-0 text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:size-9";
</script>

<script lang="ts">
  import type { AppStream } from "$lib/components/teams/apps/types";
  import type { AppLogFilters } from "./appLogFilters";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import BellPlus from "@lucide/svelte/icons/bell-plus";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { useDebounce, watch } from "runed";
  import { untrack } from "svelte";
  import { AgentConversationSearchInput } from "$lib/components/agents/search";
  import { VIEW_SEARCH_CLASS } from "$lib/components/circleChat/primitives/viewControls";
  import AppLogStreamFilter from "./AppLogStreamFilter.svelte";
  import { toggleAppLogStream } from "./appLogFilters";
  import {
    LOG_TOOLBAR_ACTIONS_CLASS,
    LOG_TOOLBAR_CLASS,
    LOG_TOOLBAR_ROW_CLASS,
    LOG_TOOLBAR_SEARCH_CLASS,
  } from "./appLogGrid";
  import { useAppStreamSubscriptions } from "./appStreamSubscriptions.svelte";

  interface Props {
    filters: AppLogFilters;
    streams: ReadonlyArray<AppStream>;
    canAdd: boolean;
    countFor: (streamId: string) => number;
    onchange: (filters: AppLogFilters) => void;
    onadd: () => void;
  }

  const { filters, streams, canAdd, countFor, onchange, onadd }: Props = $props();

  const subscriptions = useAppStreamSubscriptions();

  let query = $state(untrack(() => filters.query));

  const subscribeHint = $derived.by(() => {
    if (subscriptions.subscribed === "all") return m.circles_apps_unsubscribe_all();
    if (subscriptions.subscribed === "none") return m.circles_apps_subscribe_all();

    return m.circles_apps_subscribe_others({
      count: subscriptions.total - subscriptions.subscribedCount,
    });
  });
  const pressed = $derived.by(() => {
    if (subscriptions.subscribed === "some") return "mixed";

    return subscriptions.subscribed === "all" ? "true" : "false";
  });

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

<div class={LOG_TOOLBAR_CLASS} data-app-log-toolbar="">
  <div class={LOG_TOOLBAR_ROW_CLASS}>
    <AppLogStreamFilter
      {streams}
      selected={filters.streams}
      {countFor}
      ontoggle={(streamId) => onchange(toggleAppLogStream(filters, streamId))}
      onclear={() => onchange({ ...filters, streams: [] })}
    />

    <AgentConversationSearchInput
      bind:value={query}
      placeholder={m.circles_apps_search_placeholder()}
      searching={false}
      class={cn(VIEW_SEARCH_CLASS, LOG_TOOLBAR_SEARCH_CLASS)}
    />

    <div class={LOG_TOOLBAR_ACTIONS_CLASS} data-app-log-actions="">
      {#if subscriptions.total > 0}
        <Tooltip.Root delayDuration={300}>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <Button
                {...mergeProps(props, { onclick: subscriptions.toggleAll })}
                variant="ghost"
                class={cn(TOOLBAR_ICON_CLASS, pressed === "true" && "text-foreground")}
                aria-label={m.circles_apps_subscribe_all()}
                aria-pressed={pressed}
                data-app-log-subscribe-all={subscriptions.subscribed}
              >
                {#if subscriptions.subscribed === "all"}
                  <Bell class="size-[15px]" aria-hidden="true" />
                {:else if subscriptions.subscribed === "none"}
                  <BellOff class="size-[15px]" aria-hidden="true" />
                {:else}
                  <BellPlus class="size-[15px]" aria-hidden="true" />
                {/if}
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>{subscribeHint}</Tooltip.Content>
        </Tooltip.Root>
      {/if}

      {#if canAdd}
        <Tooltip.Root delayDuration={ADD_TOOLTIP_DELAY_MS}>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <Button
                {...mergeProps(props, { onclick: onadd })}
                variant="ghost"
                class={TOOLBAR_ICON_CLASS}
                aria-label={m.circles_apps_empty_add()}
                data-app-log-add=""
              >
                <Plus class="size-4" aria-hidden="true" />
              </Button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content>{m.circles_apps_empty_add()}</Tooltip.Content>
        </Tooltip.Root>
      {/if}
    </div>
  </div>
</div>
