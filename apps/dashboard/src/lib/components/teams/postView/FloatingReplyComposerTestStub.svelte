<script lang="ts">
  // i18n-ignore-file: unit test host fixture
  import type { Snippet } from "svelte";

  interface Props {
    actions: Snippet;
    editor: Snippet;
    hasTarget?: boolean;
    navigation?: Snippet;
    onClearTarget?: () => void;
    onTargetPressStart?: (event: MouseEvent) => void;
    targetHint?: string;
    typing: Snippet;
  }

  let {
    actions,
    editor,
    hasTarget = false,
    navigation,
    onClearTarget,
    onTargetPressStart,
    targetHint,
    typing,
  }: Props = $props();
</script>

<div>
  <span data-testid="test-status">{targetHint ?? ""}</span>
  {#if hasTarget}
    <button
      type="button"
      data-testid="test-clear-target"
      onpointerdown={onTargetPressStart}
      onmousedown={onTargetPressStart}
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
