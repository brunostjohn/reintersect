<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { ConnectorReference } from "#svelte/nodes/externalReference/useConnectorReference.svelte.ts";
  import type { ReferenceBlockAction } from "./types";
  import InteractiveReferenceBlock from "./InteractiveReferenceBlock.svelte";
  import ReferenceBlockMenu from "./ReferenceBlockMenu.svelte";

  interface Props {
    attrs: ExternalReferenceAttrs;
    editable?: boolean;
    selected?: boolean;
    onAction?: (action: ReferenceBlockAction) => void;
    class?: string;
  }

  const { attrs, editable = false, selected = false, onAction, class: className }: Props = $props();
</script>

{#snippet menu(reference: ConnectorReference, triggerClass: string | undefined)}
  <ReferenceBlockMenu {reference} {onAction} {triggerClass} />
{/snippet}

<InteractiveReferenceBlock {attrs} {editable} {selected} {menu} class={className} />
