<script lang="ts">
  import type { StatusAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { STATUS_PRESENTATIONS, statusText } from "@reintersect/tiptap/isomorphic/blockUiView";
  import BlockUiChip from "#svelte/nodes/blockUi/primitives/BlockUiChip.svelte";
  import { useGlyphOnly } from "#svelte/nodes/blockUi/primitives/glyphOnly.ts";
  import StatusIcon from "./StatusIcon.svelte";

  interface Props {
    attrs: StatusAttrs;
  }

  const { attrs }: Props = $props();

  const glyphOnly = useGlyphOnly();

  const text = $derived(statusText({ state: attrs.state, label: attrs.label }));
</script>

{#if glyphOnly}
  <span
    class="inline-flex size-5 items-center justify-center"
    data-type="uiStatus"
    data-state={attrs.state}
    data-block-atom
  >
    <StatusIcon state={attrs.state} class="size-4" />
    <span class="sr-only">{text.spoken}</span>
  </span>
{:else}
  <BlockUiChip
    tone={STATUS_PRESENTATIONS[attrs.state].tone}
    label={text.visible}
    glyph={{ kind: "none" }}
    spoken={text.spoken}
    dataType="uiStatus"
  >
    {#snippet leading()}
      <StatusIcon state={attrs.state} class="size-3" />
    {/snippet}
  </BlockUiChip>
{/if}
