<script lang="ts">
  import type { ReferenceContextRow } from "@reintersect/zero";
  import Brain from "@lucide/svelte/icons/brain";

  interface Props {
    context: ReferenceContextRow | undefined;
    quote?: string;
  }

  const { context, quote }: Props = $props();

  const ready = $derived(context?.status === "ready" && context.line ? context : undefined);
</script>

{#if ready}
  <div class="min-w-0 space-y-2" data-reference-why>
    <p class="text-[13.5px] leading-[1.45] text-foreground">
      <Brain
        class="mr-1.5 inline-block size-3.5 -translate-y-px align-middle text-muted-foreground"
        aria-hidden="true"
      />{ready.line}
    </p>
    {#if quote}
      <blockquote
        class="line-clamp-3 border-l-2 border-foreground/15 pl-3 text-[13px] italic leading-[1.5] text-muted-foreground"
        data-reference-quote
      >
        {quote}
      </blockquote>
    {/if}
  </div>
{/if}
