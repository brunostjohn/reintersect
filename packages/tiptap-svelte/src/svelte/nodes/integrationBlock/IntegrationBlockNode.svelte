<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { decodeIntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import { Either } from "effect";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { containIntegrationBlockEvents, reportRenderError } from "./frame.ts";
  import IntegrationBlockFallback from "./IntegrationBlockFallback.svelte";
  import IntegrationBlockView from "./IntegrationBlockView.svelte";

  interface Props {
    attrs: unknown;
    editing?: boolean;
  }

  const { attrs, editing = false }: Props = $props();

  const interactive = useRichContentInteractive();

  const block = $derived(Either.getOrUndefined(decodeIntegrationBlockAttrs(attrs)));
</script>

{#if block}
  <div
    data-integration-block
    data-block-id={block.blockId}
    data-anchor-skip
    data-rei-copy-ignore
    class="min-w-0"
    {@attach interactive.current ? containIntegrationBlockEvents : undefined}
  >
    {#key block.blockId}
      <svelte:boundary onerror={reportRenderError}>
        <IntegrationBlockView attrs={block} {editing} />

        {#snippet failed()}
          <IntegrationBlockFallback
            title={block.title}
            summary={block.summary}
            notice={m.integration_blocks_load_failed()}
          />
        {/snippet}
      </svelte:boundary>
    {/key}
  </div>
{/if}
