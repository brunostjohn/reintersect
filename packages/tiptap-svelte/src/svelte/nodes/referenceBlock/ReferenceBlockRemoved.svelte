<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import { m } from "@reintersect/copy/messages";
  import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";
  import { REFERENCE_PILL_CLASS } from "#svelte/nodes/externalReference/visual.ts";

  interface Props {
    attrs: ExternalReferenceAttrs;
    title: string;
  }

  const { attrs, title }: Props = $props();

  const copy = $derived(referenceProviders[attrs.provider].cardCopy(attrs));
</script>

<div class="space-y-1 px-4 py-3.5" data-reference-block-state="removed">
  <div class="flex min-w-0 items-start gap-2">
    <p
      class="min-w-0 flex-1 truncate text-[15px] font-medium leading-[1.3] text-muted-foreground line-through"
    >
      {title}
    </p>
    <span class={REFERENCE_PILL_CLASS}>{m.editor_references_chip_removed()}</span>
  </div>
  <p class="text-[13px] leading-[1.4] text-muted-foreground">{copy.removed}</p>
</div>
