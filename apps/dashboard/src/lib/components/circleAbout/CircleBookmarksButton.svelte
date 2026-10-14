<script lang="ts">
  import type { BookmarkRow } from "$lib/components/teams/bookmarks/types";
  import Bookmark from "@lucide/svelte/icons/bookmark";
  import { m } from "@reintersect/copy/messages";
  import { cn, Drawer, IsPhone, Popover } from "@reintersect/ui";
  import { bookmarkLinkCount } from "./aboutBookmarks";
  import CircleBookmarkQuickList from "./CircleBookmarkQuickList.svelte";
  import { CIRCLE_CARD_SURFACE_CLASS } from "./circleCard";

  interface Props {
    teamId: string;
    rows: ReadonlyArray<BookmarkRow>;
    canManage: boolean;
  }

  const { teamId, rows, canManage }: Props = $props();

  const isPhone = new IsPhone();

  let open = $state(false);

  const count = $derived(bookmarkLinkCount(rows));
  const label = $derived(
    count > 0 ? m.circle_about_bookmarks_count({ count }) : m.circles_bookmarks_title(),
  );

  const close = () => {
    open = false;
  };
</script>

{#snippet trigger(props: Record<string, unknown>)}
  <button
    {...props}
    type="button"
    class="flex h-8 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium tabular-nums text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-muted/50 aria-expanded:text-foreground"
    aria-label={label}
    data-circle-bookmarks-button=""
  >
    <Bookmark class="size-4" aria-hidden="true" />
    {#if count > 0}
      <span aria-hidden="true">{count}</span>
    {/if}
  </button>
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    <Drawer.Content class="max-h-[85dvh] overflow-hidden" data-circle-bookmarks-drawer="">
      <Drawer.Header class="px-4 pb-2 pt-4 text-left">
        <Drawer.Title class="text-base font-semibold">{m.circles_bookmarks_title()}</Drawer.Title>
      </Drawer.Header>
      <div class="overflow-y-auto px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <CircleBookmarkQuickList {teamId} {rows} {canManage} onnavigate={close} />
      </div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      class={cn(CIRCLE_CARD_SURFACE_CLASS, "p-1")}
      align="end"
      sideOffset={6}
      aria-label={m.circles_bookmarks_title()}
      data-circle-bookmarks-popover=""
    >
      <p class="flex h-7 items-center px-2 text-xs font-semibold uppercase text-muted-foreground">
        {m.circles_bookmarks_title()}
      </p>
      <div class="max-h-80 overflow-y-auto">
        <CircleBookmarkQuickList {teamId} {rows} {canManage} onnavigate={close} />
      </div>
    </Popover.Content>
  </Popover.Root>
{/if}
