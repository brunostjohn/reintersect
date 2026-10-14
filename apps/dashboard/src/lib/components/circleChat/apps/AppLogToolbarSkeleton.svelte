<script module lang="ts">
  const ACTION_SLOT_CLASS =
    "flex size-8 shrink-0 items-center justify-center [@media(pointer:coarse)]:size-9";
</script>

<script lang="ts">
  import { cn, Skeleton } from "@reintersect/ui";
  import { VIEW_SEARCH_CLASS } from "$lib/components/circleChat/primitives/viewControls";
  import {
    LOG_TOOLBAR_ACTIONS_CLASS,
    LOG_TOOLBAR_CLASS,
    LOG_TOOLBAR_ROW_CLASS,
    LOG_TOOLBAR_SEARCH_CLASS,
  } from "./appLogGrid";

  interface Props {
    canAdd: boolean;
  }

  const { canAdd }: Props = $props();
</script>

<div class={LOG_TOOLBAR_CLASS} aria-hidden="true" data-app-log-toolbar-skeleton="">
  <div class={LOG_TOOLBAR_ROW_CLASS}>
    <span class="-ms-1.5 flex h-8 shrink-0 items-center px-2.5 [@media(pointer:coarse)]:h-9">
      <Skeleton class="h-3 w-16" />
    </span>

    <span class={cn("flex items-center border", VIEW_SEARCH_CLASS, LOG_TOOLBAR_SEARCH_CLASS)}>
      <Skeleton class="size-3.5 shrink-0 rounded-full" />
      <Skeleton class="h-3 w-20" />
    </span>

    <span class={LOG_TOOLBAR_ACTIONS_CLASS}>
      <span class={ACTION_SLOT_CLASS}>
        <Skeleton class="size-4 rounded-full" />
      </span>
      {#if canAdd}
        <span class={ACTION_SLOT_CLASS}>
          <Skeleton class="size-4 rounded-full" />
        </span>
      {/if}
    </span>
  </div>
</div>
