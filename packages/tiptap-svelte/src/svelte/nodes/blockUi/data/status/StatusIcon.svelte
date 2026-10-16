<script lang="ts">
  import type { StatusState } from "@reintersect/tiptap/isomorphic/blockUi";
  import { STATUS_PRESENTATIONS } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiSpinner from "#svelte/nodes/blockUi/frame/spinner/BlockUiSpinner.svelte";
  import BlockUiGlyph from "#svelte/nodes/blockUi/primitives/BlockUiGlyph.svelte";
  import { TONE_CLASSES } from "#svelte/nodes/blockUi/primitives/tones.ts";

  interface Props {
    state: StatusState;
    class?: string;
  }

  const { state, class: className }: Props = $props();

  const presentation = $derived(STATUS_PRESENTATIONS[state]);
  const iconClass = $derived(cn(TONE_CLASSES[presentation.tone].ink, className));
</script>

{#if state === "running"}
  <BlockUiSpinner class={iconClass} />
{:else}
  <BlockUiGlyph name={presentation.glyph} class={iconClass} />
{/if}
