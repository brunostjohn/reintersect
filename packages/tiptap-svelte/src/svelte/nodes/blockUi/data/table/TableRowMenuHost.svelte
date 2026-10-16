<script lang="ts">
  import type { DispatchFeedback } from "#svelte/nodes/blockUi/interactive/feedback/feedback.svelte.ts";
  import type { TableRowMenus } from "./rowMenus.svelte.ts";
  import * as Dropdown from "@reintersect/ui/components/DropdownMenu";
  import BlockUiMenuContent from "#svelte/nodes/blockUi/interactive/menu/BlockUiMenuContent.svelte";

  interface Props {
    menus: TableRowMenus;
    feedback: DispatchFeedback;
  }

  const { menus, feedback }: Props = $props();
</script>

<Dropdown.Root
  bind:open={() => menus.dropdown.open, (next) => (menus.dropdown.open = next)}
  onOpenChangeComplete={menus.dropdown.settled}
>
  {#if menus.target}
    <BlockUiMenuContent
      open={menus.dropdown.mounted}
      anchor={menus.target.anchor}
      items={menus.target.items}
      {feedback}
      copied={menus.copied}
      busy={menus.isBusy(menus.target.key)}
      onRun={menus.begin}
      onCopy={menus.markCopied}
      align="end"
    />
  {/if}
</Dropdown.Root>
