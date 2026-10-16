<script lang="ts">
  import type { BlockUiAttribution } from "@reintersect/tiptap-svelte/integrationBlocks";
  import { BlockUiTree, provideBlockUiFrame } from "@reintersect/tiptap-svelte/integrationBlocks";

  interface Props {
    tree: unknown;
    fallbackText: string;
    attribution?: BlockUiAttribution;
    label?: string;
  }

  const { tree, fallbackText, attribution, label }: Props = $props();

  provideBlockUiFrame(() => ({ attribution }));
</script>

<figure class="m-0 min-w-0" aria-label={label}>
  <BlockUiTree {tree} standalone>
    {#snippet fallback()}
      <p class="text-muted-foreground border-border/70 rounded-xl border px-4 py-3 text-[13px]">
        {fallbackText}
      </p>
    {/snippet}
  </BlockUiTree>
</figure>
