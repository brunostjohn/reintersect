<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import { m } from "@reintersect/copy/messages";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import ReferenceBlockTitle from "./ReferenceBlockTitle.svelte";

  interface Props {
    attrs: ExternalReferenceAttrs;
  }

  const { attrs }: Props = $props();

  const registered = $derived(referenceProviders[attrs.provider]);
  const typeLabel = $derived(registered.typeLabel(attrs).toLowerCase());
</script>

<div class="pt-3.5" data-reference-block-state="placeholder">
  <ReferenceBlockTitle title={attrs.title || attrs.identifier} href={attrs.url} />
  <p class="px-4 pb-3 pt-1 text-[13px] leading-[1.4] text-muted-foreground">
    {m.editor_references_block_placeholder({ typeLabel })}
  </p>
</div>
