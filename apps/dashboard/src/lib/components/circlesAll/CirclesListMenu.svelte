<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CirclesAllSignal } from "./types";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import CircleRowMenu from "./CircleRowMenu.svelte";
  import { provideCircleListMenu } from "./circleListMenu.svelte";

  interface Props {
    onLeaveRequest: (signal: CirclesAllSignal) => void;
    children: Snippet<[Record<string, unknown>]>;
  }

  const { onLeaveRequest, children }: Props = $props();

  const menu = provideCircleListMenu();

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
    {@const signal = menu.row.signal}

    <CircleRowMenu
      {signal}
      keepFocus={menu.keepFocus}
      onLeaveRequest={() => onLeaveRequest(signal)}
    />
  {/if}
</DropdownContextMenu.Root>
