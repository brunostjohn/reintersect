<script lang="ts">
  import type { Snippet } from "svelte";
  import type { BoardColumn, BoardGroup, BoardItem } from "./boardColumns";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import BoardCardMenu from "./BoardCardMenu.svelte";
  import { findBoardItem, moveTargets } from "./boardColumns";
  import { provideBoardListMenu } from "./boardMenuState.svelte";

  interface MoveRequest {
    readonly item: BoardItem;
    readonly from: string;
    readonly to: BoardColumn;
  }

  interface Props {
    groups: ReadonlyArray<BoardGroup>;
    writable: boolean;
    onopen: (postId: string) => void;
    onmove: (request: MoveRequest) => void;
    children: Snippet<[Record<string, unknown>]>;
  }

  const { groups, writable, onopen, onmove, children }: Props = $props();

  const menu = provideBoardListMenu();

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
    {@const postId = menu.row.card.postId}
    {@const found = findBoardItem(groups, postId)}

    <BoardCardMenu
      targets={writable && found !== null ? moveTargets(groups, found.item, found.from) : []}
      onopen={() => onopen(postId)}
      onmove={(to) => {
        if (found !== null) onmove({ item: found.item, from: found.from, to });
      }}
    />
  {/if}
</DropdownContextMenu.Root>
