<script lang="ts">
  import type { StoryListView } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { untrack } from "svelte";
  import StoryRowMenu from "$lib/components/stories/list/StoryRowMenu.svelte";
  import TimelineMomentMenu from "./TimelineMomentMenu.svelte";
  import { provideTimelineMenu } from "./timelineMenuContext.svelte";

  interface Props {
    filter: StoryListView;
    blocked?: () => boolean;
    ondismiss: (storyId: string) => void;
    onrestore: (storyId: string) => void;
    onretry: (storyId: string) => void;
    children: Snippet<[Record<string, unknown>]>;
  }

  const { filter, blocked, ondismiss, onrestore, onretry, children }: Props = $props();

  const menu = provideTimelineMenu({ accepts: () => blocked?.() !== true });
  const phone = useIsPhone();

  $effect(() => {
    const { open } = menu;

    untrack(() => menu.follow(open));
  });
</script>

<DropdownContextMenu.Root
  bind:dropdownOpen={menu.dropdownOpen}
  bind:contextMenuOpen={menu.contextMenuOpen}
  exclusive
>
  <DropdownContextMenu.Area shouldOpen={menu.shouldOpen}>
    {#snippet child({ props })}
      {@render children({ ...props, tabindex: undefined })}
    {/snippet}
  </DropdownContextMenu.Area>

  {#if menu.open && menu.row}
    {@const row = menu.row}
    <DropdownContextMenu.Content
      mobileAccessibleLabel={row.kind === "story"
        ? m.stories_row_actions()
        : m.stories_timeline_moment_actions()}
      onCloseAutoFocus={(event) => {
        if (!phone.current) menu.keepFocus(event);
      }}
    >
      {#if row.kind === "story"}
        <StoryRowMenu
          storyId={row.storyId}
          {filter}
          from="timeline"
          compose={row.compose}
          {ondismiss}
          {onrestore}
          {onretry}
        />
      {:else}
        <TimelineMomentMenu moment={row.moment} />
      {/if}
    </DropdownContextMenu.Content>
  {/if}
</DropdownContextMenu.Root>
