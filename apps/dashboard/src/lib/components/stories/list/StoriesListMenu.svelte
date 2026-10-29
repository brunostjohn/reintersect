<script lang="ts">
  import type { StoryListView } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, useIsPhone } from "@reintersect/ui";
  import { untrack } from "svelte";
  import StoryRowMenu from "./StoryRowMenu.svelte";
  import { provideStoriesListMenu } from "./storiesListMenuContext.svelte";

  interface Props {
    filter: StoryListView;
    ondismiss: (storyId: string) => void;
    onrestore: (storyId: string) => void;
    onretry: (storyId: string) => void;
    children: Snippet<[Record<string, unknown>]>;
  }

  const { filter, ondismiss, onrestore, onretry, children }: Props = $props();

  const menu = provideStoriesListMenu();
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
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.stories_row_actions()}
      onCloseAutoFocus={(event) => {
        if (!phone.current) menu.keepFocus(event);
      }}
    >
      <StoryRowMenu
        storyId={menu.row.storyId}
        {filter}
        from="list"
        compose={menu.row.compose}
        {ondismiss}
        {onrestore}
        {onretry}
      />
    </DropdownContextMenu.Content>
  {/if}
</DropdownContextMenu.Root>
