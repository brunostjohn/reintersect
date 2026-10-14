<script lang="ts">
  import type { Snippet } from "svelte";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import PersonRowMenu from "./PersonRowMenu.svelte";
  import { providePeopleListMenu } from "./personListMenu.svelte";

  interface Props {
    children: Snippet<[Record<string, unknown>]>;
  }

  const { children }: Props = $props();

  const menu = providePeopleListMenu();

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
    <PersonRowMenu signal={menu.row.signal} keepFocus={menu.keepFocus} />
  {/if}
</DropdownContextMenu.Root>
