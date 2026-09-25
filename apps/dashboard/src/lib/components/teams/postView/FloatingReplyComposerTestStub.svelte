<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    actions: Snippet;
    editor: Snippet;
    hasTarget?: boolean;
    navigation?: Snippet;
    onClearTarget?: () => void;
    onClearTargetPointerDown?: (event: PointerEvent) => void;
    typing: Snippet;
  }

  let {
    actions,
    editor,
    hasTarget = false,
    navigation,
    onClearTarget,
    onClearTargetPointerDown,
    typing,
  }: Props = $props();
</script>

<div>
  {#if hasTarget}
    <button
      type="button"
      data-testid="test-clear-target"
      onpointerdown={onClearTargetPointerDown}
      onclick={onClearTarget}
    >
      Clear target
    </button>
  {/if}
  {@render navigation?.()}
  {@render typing()}
  {@render editor()}
  {@render actions()}
</div>
