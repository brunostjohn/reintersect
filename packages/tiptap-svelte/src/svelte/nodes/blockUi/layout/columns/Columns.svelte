<script lang="ts">
  import type { Snippet } from "svelte";
  import type { BlockUiColumnCount } from "#svelte/nodes/blockUi/layout/visual.ts";
  import { BLOCK_UI_COLUMNS_CLASS } from "#svelte/nodes/blockUi/layout/visual.ts";

  interface Props {
    count?: BlockUiColumnCount;
    children?: Snippet;
  }

  const { count, children }: Props = $props();
</script>

<div data-type="uiColumns" data-columns={count ?? 1} class="@container/columns min-w-0">
  <div
    class={["grid min-w-0 grid-cols-1 gap-6", count !== undefined && BLOCK_UI_COLUMNS_CLASS[count]]}
  >
    {@render children?.()}
  </div>
</div>
